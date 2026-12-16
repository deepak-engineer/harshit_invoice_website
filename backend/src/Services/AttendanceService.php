<?php

declare(strict_types=1);

namespace App\Services;

use App\Auth\SessionRepository;
use App\Http\ApiException;
use App\Money\Money;
use App\Money\PaiseConverter;
use App\Repositories\AttendanceRepository;
use App\Repositories\LocationRepository;
use App\Repositories\PayrollRepository;
use DateTimeImmutable;
use DateTimeZone;
use Throwable;

/**
 * Authoritative Attendance domain service:
 * photo-free check-in/out, geofence enforcement, GPS accuracy thresholds, mock flagging,
 * device binding, cross-midnight working minutes, midnight cron transitions, and audit-logged reviews.
 */
final class AttendanceService
{
    private LocationRepository $locationRepo;

    public function __construct(
        private readonly AttendanceRepository $attendanceRepo,
        private readonly PayrollRepository $payrollRepo,
        private readonly PayrollService $payrollService,
        private readonly SessionRepository $auditRepo,
        ?LocationRepository $locationRepo = null
    ) {
        $this->locationRepo = $locationRepo ?? new LocationRepository($attendanceRepo->pdo());
    }

    /**
     * Record photo-free attendance check-in with server-computed IST business date & geofence check.
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function checkIn(
        int $employeeId,
        array $input,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $clientUuid = (string)$input['client_uuid'];
        $existingByUuid = $this->attendanceRepo->findByClientUuid($clientUuid);
        if ($existingByUuid !== null) {
            if ((int)$existingByUuid['employee_id'] !== $employeeId) {
                throw new ApiException(409, 'DUPLICATE_CLIENT_UUID', 'Client UUID belongs to another employee.');
            }
            $formatted = AttendanceRepository::formatAttendanceRow($existingByUuid);
            return [
                'success' => true,
                'message' => 'Idempotent check-in replay.',
                'idempotent_replay' => true,
                'attendance' => $formatted,
                'distance_meters' => (int)($formatted['check_in_distance'] ?? 0),
                'geofence_radius_meters' => GeofenceService::DEFAULT_RADIUS_METERS,
                'geofence_skipped' => (bool)$formatted['geofence_skipped'],
                'flags' => $formatted['review_flags'],
            ];
        }

        $emp = $this->attendanceRepo->findEmployeeForAttendance($employeeId);
        if (!$emp || strtoupper((string)$emp['status']) !== 'ACTIVE' || (int)$emp['is_active'] !== 1) {
            throw new ApiException(403, 'EMPLOYEE_INACTIVE', 'Employee account is inactive.');
        }

        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $istDt = $utcRef->setTimezone(new DateTimeZone('Asia/Kolkata'));
        $attendanceDate = $istDt->format('Y-m-d');
        $utcNowStr = $utcRef->format('Y-m-d H:i:s');

        if (!empty($emp['exited_on']) && $attendanceDate > (string)$emp['exited_on']) {
            throw new ApiException(403, 'EMPLOYEE_EXITED', 'Employee exit date has passed.');
        }

        $this->payrollService->assertMonthUnlocked(substr($attendanceDate, 0, 7));

        $siteId = (int)$input['site_id'];
        $site = $this->attendanceRepo->findClaimedSite($employeeId, $siteId);
        if (!$site) {
            throw new ApiException(403, 'SITE_NOT_CLAIMED', 'You must claim this site before checking in.');
        }

        if ($this->attendanceRepo->findOpenRecordForEmployee($employeeId) !== null) {
            throw new ApiException(409, 'OPEN_ATTENDANCE_EXISTS', 'An open check-in already exists. Check out first.');
        }

        if ($this->attendanceRepo->findByEmployeeAndDate($employeeId, $attendanceDate) !== null) {
            throw new ApiException(409, 'ATTENDANCE_ALREADY_RECORDED', "Attendance for {$attendanceDate} already exists.");
        }

        $deviceId = trim((string)$input['device_id']);
        $requestApproval = (bool)($input['request_approval'] ?? false);
        $lat = (float)$input['lat'];
        $lng = (float)$input['lng'];
        $accuracyM = (float)$input['accuracy_m'];
        $isMock = (bool)$input['is_mock'];
        $capturedAtUtc = self::normalizeCapturedAt((string)$input['captured_at'], $utcRef);
        $source = isset($input['source']) && $input['source'] === 'android' ? 'android' : 'web';
        $appVersion = isset($input['app_version']) ? (string)$input['app_version'] : null;

        $eval = GeofenceService::evaluate($site, $lat, $lng, $accuracyM, $isMock);
        $flags = $eval['flags'];

        // Outside verified site geofence is strictly rejected
        if (!$eval['within_geofence']) {
            throw new ApiException(
                422,
                'OUTSIDE_GEOFENCE',
                "You are {$eval['distance_meters']}m from site (allowed radius {$eval['geofence_radius_meters']}m)."
            );
        }

        // GPS accuracy > 50m requires explicit approval escalation
        $routeToReview = false;
        if (!$eval['accuracy_ok']) {
            if (!$requestApproval) {
                throw new ApiException(
                    422,
                    'LOW_GPS_ACCURACY',
                    'GPS accuracy is poorer than 50m. Retry for a better signal or request approval.'
                );
            }
            $routeToReview = true;
        }

        // Mock location ALWAYS flags and routes to PENDING_REVIEW
        if ($isMock) {
            $routeToReview = true;
        }

        // Device binding enforcement
        $boundDeviceId = $emp['bound_device_id'] !== null && $emp['bound_device_id'] !== ''
            ? (string)$emp['bound_device_id']
            : null;
        $bindDeviceNow = false;
        if ($boundDeviceId === null) {
            $bindDeviceNow = true;
        } elseif (!hash_equals($boundDeviceId, $deviceId)) {
            $this->attendanceRepo->setPendingDevice($employeeId, $deviceId);
            if (!in_array('DEVICE_MISMATCH', $flags, true)) {
                $flags[] = 'DEVICE_MISMATCH';
            }
            if (!$requestApproval) {
                throw new ApiException(
                    422,
                    'DEVICE_MISMATCH',
                    'This device does not match your bound device. Request admin approval to switch devices.'
                );
            }
            $routeToReview = true;
        }

        $status = $routeToReview ? 'PENDING_REVIEW' : 'OPEN';
        $flagsCsv = $flags !== [] ? implode(',', array_values(array_unique($flags))) : null;

        // Effective salary snapshot for informational column (authoritative calc stays in PayrollService)
        $timeline = $this->payrollRepo->getSalaryTimelineAsc($employeeId, $attendanceDate);
        $dailyPaise = $timeline !== []
            ? (int)$timeline[count($timeline) - 1]['daily_paise']
            : PaiseConverter::fromDecimalString((string)$emp['daily_salary']);
        $snapshotDecimal = Money::ofPaise($dailyPaise)->toDecimalString();

        $pdo = $this->attendanceRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            if ($bindDeviceNow) {
                $this->attendanceRepo->bindDevice($employeeId, $deviceId, $utcNowStr);
            }

            $id = $this->attendanceRepo->insertCheckIn([
                'employee_id' => $employeeId,
                'site_id' => $siteId,
                'attendance_date' => $attendanceDate,
                'status' => $status,
                'client_uuid' => $clientUuid,
                'captured_at' => $capturedAtUtc,
                'gps_accuracy_m' => round($accuracyM, 2),
                'is_mock_location' => $isMock,
                'device_id' => $deviceId,
                'app_version' => $appVersion,
                'source' => $source,
                'geofence_skipped' => $eval['geofence_skipped'],
                'review_flags' => $flagsCsv,
                'check_in_time' => $utcNowStr,
                'check_in_lat' => $lat,
                'check_in_lng' => $lng,
                'check_in_distance' => (float)$eval['distance_meters'],
                'daily_salary_snapshot' => $snapshotDecimal,
                'earned_salary' => '0.00',
            ]);

            if ($status === 'OPEN' && $accuracyM <= LocationService::MAX_ACCURACY_METERS) {
                $this->locationRepo->upsertLastLocation([
                    'employee_id' => $employeeId,
                    'attendance_id' => $id,
                    'site_id' => $siteId,
                    'lat' => $lat,
                    'lng' => $lng,
                    'accuracy_m' => $accuracyM,
                    'speed' => null,
                    'is_mock' => $isMock,
                    'captured_at' => $capturedAtUtc,
                    'received_at' => $utcNowStr,
                ]);
            }

            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $row = $this->attendanceRepo->findById($id);
        $formatted = $row ? AttendanceRepository::formatAttendanceRow($row) : [];

        return [
            'success' => true,
            'message' => $routeToReview
                ? 'Check-in recorded and routed to admin review.'
                : 'Check-in recorded.',
            'idempotent_replay' => false,
            'attendance' => $formatted,
            'distance_meters' => $eval['distance_meters'],
            'geofence_radius_meters' => $eval['geofence_radius_meters'],
            'geofence_skipped' => $eval['geofence_skipped'],
            'flags' => $formatted['review_flags'] ?? $flags,
        ];
    }

    /**
     * Close employee's active OPEN attendance record, computing working_minutes from server timestamps.
     * Supports cross-midnight shifts cleanly.
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function checkOut(
        int $employeeId,
        array $input,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $emp = $this->attendanceRepo->findEmployeeForAttendance($employeeId);
        if (!$emp || strtoupper((string)$emp['status']) !== 'ACTIVE' || (int)$emp['is_active'] !== 1) {
            throw new ApiException(403, 'EMPLOYEE_INACTIVE', 'Employee account is inactive.');
        }

        $openRow = $this->attendanceRepo->findOpenRecordForEmployee($employeeId);
        if (!$openRow) {
            throw new ApiException(404, 'NO_OPEN_ATTENDANCE', 'No active open check-in record found.');
        }

        $attendanceDate = (string)$openRow['attendance_date'];
        $this->payrollService->assertMonthUnlocked(substr($attendanceDate, 0, 7));

        $siteId = $openRow['site_id'] !== null ? (int)$openRow['site_id'] : 0;
        $site = $siteId > 0 ? $this->attendanceRepo->findSiteById($siteId) : null;
        if (!$site) {
            $site = [
                'latitude' => null,
                'longitude' => null,
                'geofence_radius' => GeofenceService::DEFAULT_RADIUS_METERS,
                'location_status' => 'UNVERIFIED',
            ];
        }

        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $utcNowStr = $utcRef->format('Y-m-d H:i:s');
        $deviceId = trim((string)$input['device_id']);
        $requestApproval = (bool)($input['request_approval'] ?? false);
        $lat = (float)$input['lat'];
        $lng = (float)$input['lng'];
        $accuracyM = (float)$input['accuracy_m'];
        $isMock = (bool)$input['is_mock'];

        $eval = GeofenceService::evaluate($site, $lat, $lng, $accuracyM, $isMock);
        $existingFlagsRaw = (string)($openRow['review_flags'] ?? '');
        $existingFlags = $existingFlagsRaw !== '' ? array_values(array_filter(explode(',', $existingFlagsRaw))) : [];
        $flags = array_values(array_unique(array_merge($existingFlags, $eval['flags'])));

        if (!$eval['within_geofence']) {
            throw new ApiException(
                422,
                'OUTSIDE_GEOFENCE',
                "Check-out position is {$eval['distance_meters']}m from site (allowed {$eval['geofence_radius_meters']}m)."
            );
        }

        $routeToReview = false;
        if (!$eval['accuracy_ok']) {
            if (!$requestApproval) {
                throw new ApiException(
                    422,
                    'LOW_GPS_ACCURACY',
                    'GPS accuracy is poorer than 50m. Retry or request approval.'
                );
            }
            $routeToReview = true;
        }

        if ($isMock) {
            $routeToReview = true;
        }

        $boundDeviceId = $emp['bound_device_id'] !== null && $emp['bound_device_id'] !== ''
            ? (string)$emp['bound_device_id']
            : null;
        if ($boundDeviceId !== null && !hash_equals($boundDeviceId, $deviceId)) {
            $this->attendanceRepo->setPendingDevice($employeeId, $deviceId);
            if (!in_array('DEVICE_MISMATCH', $flags, true)) {
                $flags[] = 'DEVICE_MISMATCH';
            }
            if (!$requestApproval) {
                throw new ApiException(
                    422,
                    'DEVICE_MISMATCH',
                    'This device does not match your bound device. Request admin approval.'
                );
            }
            $routeToReview = true;
        }

        $checkInDt = new DateTimeImmutable((string)$openRow['check_in_time'], new DateTimeZone('UTC'));
        $workingMinutes = max(0, intdiv($utcRef->getTimestamp() - $checkInDt->getTimestamp(), 60));

        $finalStatus = $routeToReview ? 'PENDING_REVIEW' : 'PRESENT';
        $timeline = $this->payrollRepo->getSalaryTimelineAsc($employeeId, $attendanceDate);
        $dailyPaise = $timeline !== []
            ? (int)$timeline[count($timeline) - 1]['daily_paise']
            : PaiseConverter::fromDecimalString((string)$emp['daily_salary']);
        $earnedDecimal = $finalStatus === 'PRESENT'
            ? Money::ofPaise($dailyPaise)->toDecimalString()
            : '0.00';

        $combinedGeofenceSkipped = ((int)($openRow['geofence_skipped'] ?? 0) === 1) || $eval['geofence_skipped'];
        $combinedMock = ((int)($openRow['is_mock_location'] ?? 0) === 1) || $isMock;

        $this->attendanceRepo->completeCheckOut((int)$openRow['id'], [
            'status' => $finalStatus,
            'check_out_time' => $utcNowStr,
            'check_out_lat' => $lat,
            'check_out_lng' => $lng,
            'check_out_distance' => (float)$eval['distance_meters'],
            'working_minutes' => $workingMinutes,
            'earned_salary' => $earnedDecimal,
            'geofence_skipped' => $combinedGeofenceSkipped,
            'review_flags' => $flags !== [] ? implode(',', $flags) : null,
            'is_mock_location' => $combinedMock,
        ]);

        $updated = $this->attendanceRepo->findById((int)$openRow['id']);
        $formatted = $updated ? AttendanceRepository::formatAttendanceRow($updated) : [];

        return [
            'success' => true,
            'message' => $routeToReview
                ? 'Check-out recorded and flagged for admin review.'
                : 'Check-out completed.',
            'idempotent_replay' => false,
            'attendance' => $formatted,
            'distance_meters' => $eval['distance_meters'],
            'geofence_radius_meters' => $eval['geofence_radius_meters'],
            'geofence_skipped' => $combinedGeofenceSkipped,
            'flags' => $formatted['review_flags'] ?? $flags,
        ];
    }

    /**
     * Nightly 00:10 IST cron task: move still-OPEN (or legacy WORKING) records from prior IST dates to PENDING_REVIEW.
     */
    public function closeStaleOpenRecords(?DateTimeImmutable $nowUtc = null): int
    {
        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $todayIst = $utcRef->setTimezone(new DateTimeZone('Asia/Kolkata'))->format('Y-m-d');
        $staleRows = $this->attendanceRepo->findStaleOpenRecordsBeforeDate($todayIst);

        $updated = 0;
        foreach ($staleRows as $row) {
            $attId = (int)$row['id'];
            $attDate = (string)$row['attendance_date'];
            if ($this->payrollRepo->isPeriodLocked(substr($attDate, 0, 7))) {
                continue;
            }

            $existingFlagsRaw = (string)($row['review_flags'] ?? '');
            $flags = $existingFlagsRaw !== '' ? array_values(array_filter(explode(',', $existingFlagsRaw))) : [];
            if (!in_array('MISSED_CHECKOUT', $flags, true)) {
                $flags[] = 'MISSED_CHECKOUT';
            }

            $this->attendanceRepo->markStaleOpenAsPendingReview(
                $attId,
                implode(',', $flags),
                'Auto-flagged by 00:10 IST cron: missing check-out.'
            );

            $this->auditRepo->recordAuditLog(
                0,
                'CRON_MISSED_CHECKOUT_FLAGGED',
                'ATTENDANCE',
                $attId,
                json_encode(['status' => $row['status']]) ?: null,
                json_encode(['status' => 'PENDING_REVIEW', 'flags' => $flags]) ?: null
            );

            $updated++;
        }

        return $updated;
    }

    /**
     * Admin review queue resolution with mandatory reason and full audit logging.
     *
     * @return array<string, mixed>
     */
    public function reviewRecord(
        int $attendanceId,
        string $status,
        string $reason,
        int $actorAdminId,
        bool $approveDevice = false,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $existing = $this->attendanceRepo->findById($attendanceId);
        if (!$existing) {
            throw new ApiException(404, 'ATTENDANCE_NOT_FOUND', 'Attendance record not found.');
        }

        $attDate = (string)$existing['attendance_date'];
        $this->payrollService->assertMonthUnlocked(substr($attDate, 0, 7));

        $empId = (int)$existing['employee_id'];
        $emp = $this->attendanceRepo->findEmployeeForAttendance($empId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $utcNowStr = $utcRef->format('Y-m-d H:i:s');
        $earnedDecimal = $this->computeRecordEarnedDecimal($emp, $attDate, $status);

        $pdo = $this->attendanceRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $this->attendanceRepo->updateReviewStatus(
                $attendanceId,
                $status,
                $earnedDecimal,
                $reason,
                $actorAdminId,
                $utcNowStr
            );

            if ($approveDevice && !empty($existing['device_id'])) {
                $this->attendanceRepo->bindDevice($empId, (string)$existing['device_id'], $utcNowStr);
                $this->auditRepo->recordAuditLog(
                    $actorAdminId,
                    'EMPLOYEE_DEVICE_APPROVED',
                    'EMPLOYEE',
                    $empId,
                    json_encode(['bound_device_id' => $emp['bound_device_id']]) ?: null,
                    json_encode(['bound_device_id' => $existing['device_id'], 'reason' => $reason]) ?: null
                );
            }

            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'ATTENDANCE_REVIEWED',
                'ATTENDANCE',
                $attendanceId,
                json_encode(['status' => $existing['status'], 'earned_salary' => $existing['earned_salary']]) ?: null,
                json_encode(['status' => $status, 'earned_salary' => $earnedDecimal, 'reason' => $reason]) ?: null
            );

            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $updated = $this->attendanceRepo->findById($attendanceId);
        return AttendanceRepository::formatAttendanceRow($updated ?: $existing);
    }

    /**
     * Admin create/override attendance status for a specific employee and date with mandatory reason.
     *
     * @return array<string, mixed>
     */
    public function overrideStatus(
        int $employeeId,
        string $date,
        ?int $siteId,
        string $status,
        string $reason,
        int $actorAdminId,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $this->payrollService->assertMonthUnlocked(substr($date, 0, 7));

        $emp = $this->attendanceRepo->findEmployeeForAttendance($employeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $utcNowStr = $utcRef->format('Y-m-d H:i:s');
        $earnedDecimal = $this->computeRecordEarnedDecimal($emp, $date, $status);

        $timeline = $this->payrollRepo->getSalaryTimelineAsc($employeeId, $date);
        $dailyPaise = $timeline !== []
            ? (int)$timeline[count($timeline) - 1]['daily_paise']
            : PaiseConverter::fromDecimalString((string)$emp['daily_salary']);
        $dailyDecimal = Money::ofPaise($dailyPaise)->toDecimalString();

        $existing = $this->attendanceRepo->findByEmployeeAndDate($employeeId, $date);

        $pdo = $this->attendanceRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            if ($existing) {
                $attId = (int)$existing['id'];
                $this->attendanceRepo->updateReviewStatus(
                    $attId,
                    $status,
                    $earnedDecimal,
                    $reason,
                    $actorAdminId,
                    $utcNowStr
                );
                $this->auditRepo->recordAuditLog(
                    $actorAdminId,
                    'ATTENDANCE_STATUS_OVERRIDDEN',
                    'ATTENDANCE',
                    $attId,
                    json_encode(['status' => $existing['status'], 'earned_salary' => $existing['earned_salary']]) ?: null,
                    json_encode(['status' => $status, 'earned_salary' => $earnedDecimal, 'reason' => $reason]) ?: null
                );
            } else {
                $attId = $this->attendanceRepo->insertAdminAttendanceRecord(
                    $employeeId,
                    $siteId,
                    $date,
                    $status,
                    $dailyDecimal,
                    $earnedDecimal,
                    $reason,
                    $actorAdminId,
                    $utcNowStr
                );
                $this->auditRepo->recordAuditLog(
                    $actorAdminId,
                    'ATTENDANCE_CREATED_BY_ADMIN',
                    'ATTENDANCE',
                    $attId,
                    null,
                    json_encode(['employee_id' => $employeeId, 'date' => $date, 'status' => $status, 'reason' => $reason]) ?: null
                );
            }

            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $saved = $this->attendanceRepo->findById($attId);
        return AttendanceRepository::formatAttendanceRow($saved ?: []);
    }

    public function deleteRecord(int $attendanceId, int $actorAdminId): void
    {
        $existing = $this->attendanceRepo->findById($attendanceId);
        if (!$existing) {
            throw new ApiException(404, 'ATTENDANCE_NOT_FOUND', 'Attendance record not found.');
        }

        $this->payrollService->assertMonthUnlocked(substr((string)$existing['attendance_date'], 0, 7));

        $pdo = $this->attendanceRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $this->attendanceRepo->deleteRecord($attendanceId);
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'ATTENDANCE_DELETED',
                'ATTENDANCE',
                $attendanceId,
                json_encode([
                    'employee_id' => $existing['employee_id'],
                    'attendance_date' => $existing['attendance_date'],
                    'status' => $existing['status'],
                ]) ?: null,
                null
            );
            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public function approveDevice(
        int $employeeId,
        ?string $explicitDeviceId,
        string $reason,
        int $actorAdminId,
        ?DateTimeImmutable $nowUtc = null
    ): string {
        $emp = $this->attendanceRepo->findEmployeeForAttendance($employeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $targetDevice = ($explicitDeviceId !== null && trim($explicitDeviceId) !== '')
            ? trim($explicitDeviceId)
            : (string)($emp['pending_device_id'] ?? '');
        if ($targetDevice === '') {
            throw new ApiException(422, 'NO_PENDING_DEVICE', 'No device_id provided and employee has no pending device request.');
        }

        $utcNowStr = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
        $this->attendanceRepo->bindDevice($employeeId, $targetDevice, $utcNowStr);
        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'EMPLOYEE_DEVICE_APPROVED',
            'EMPLOYEE',
            $employeeId,
            json_encode(['bound_device_id' => $emp['bound_device_id'], 'pending_device_id' => $emp['pending_device_id']]) ?: null,
            json_encode(['bound_device_id' => $targetDevice, 'reason' => $reason]) ?: null
        );

        return $targetDevice;
    }

    /**
     * @param array<string, mixed> $emp
     */
    private function computeRecordEarnedDecimal(array $emp, string $date, string $status): string
    {
        $timeline = $this->payrollRepo->getSalaryTimelineAsc((int)$emp['id'], $date);
        $dailyPaise = $timeline !== []
            ? (int)$timeline[count($timeline) - 1]['daily_paise']
            : PaiseConverter::fromDecimalString((string)$emp['daily_salary']);

        if ($status === 'PRESENT') {
            return Money::ofPaise($dailyPaise)->toDecimalString();
        }
        if ($status === 'HALF_DAY') {
            $settings = $this->payrollRepo->getSettings();
            if ($settings['half_day_rule'] === 'FACTOR_BP') {
                return Money::ofPaise($dailyPaise)
                    ->multiplyBasisPoints((int)$settings['half_day_factor_bp'])
                    ->toDecimalString();
            }
            return Money::ofPaise((int)$settings['half_day_flat_paise'])->toDecimalString();
        }
        return '0.00';
    }

    private static function normalizeCapturedAt(string $raw, DateTimeImmutable $fallbackUtc): string
    {
        try {
            $dt = new DateTimeImmutable($raw);
            return $dt->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        } catch (Throwable) {
            return $fallbackUtc->format('Y-m-d H:i:s');
        }
    }
}
