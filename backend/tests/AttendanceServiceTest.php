<?php

declare(strict_types=1);

namespace Tests;

use App\Auth\AuthService;
use App\Auth\SessionRepository;
use App\Auth\TokenService;
use App\Http\ApiException;
use App\Http\Request;
use App\Http\V1Application;
use App\Repositories\AttendanceRepository;
use App\Repositories\HolidayRepository;
use App\Repositories\PayrollRepository;
use App\Security\PasswordHasher;
use App\Services\AttendanceService;
use App\Services\PayrollService;
use DateTimeImmutable;
use DateTimeZone;
use PDO;
use PHPUnit\Framework\TestCase;
use Tests\Support\TestV1Database;

final class AttendanceServiceTest extends TestCase
{
    private PDO $pdo;
    private SessionRepository $auditRepo;
    private AttendanceService $service;
    private PayrollService $payroll;
    private int $adminId;
    private int $empAId;
    private int $empBId;
    private int $verifiedSiteId;
    private int $customRadiusSiteId;
    private int $unverifiedSiteId;

    protected function setUp(): void
    {
        $this->pdo = TestV1Database::createSqliteSchema();
        $this->auditRepo = new SessionRepository($this->pdo);
        $attRepo = new AttendanceRepository($this->pdo);
        $payRepo = new PayrollRepository($this->pdo);
        $holRepo = new HolidayRepository($this->pdo);
        $this->payroll = new PayrollService($payRepo, $holRepo, $this->auditRepo, $attRepo);
        $this->service = new AttendanceService($attRepo, $payRepo, $this->payroll, $this->auditRepo);

        $this->pdo->exec("INSERT INTO admin_users (username, password_hash, is_super_admin, is_active) VALUES ('ops_admin', 'hash', 0, 1)");
        $this->adminId = (int)$this->pdo->lastInsertId();

        // Site 1: Verified at Connaught Place Delhi (28.6315, 77.2167), default radius 150m
        $this->pdo->exec("INSERT INTO sites (name, code, latitude, longitude, geofence_radius, location_status, state, status) VALUES ('CP Branch', 'S-DEL-01', 28.631500, 77.216700, 150, 'VERIFIED', 'Delhi', 'ACTIVE')");
        $this->verifiedSiteId = (int)$this->pdo->lastInsertId();

        // Site 2: Verified with custom 400m radius
        $this->pdo->exec("INSERT INTO sites (name, code, latitude, longitude, geofence_radius, location_status, state, status) VALUES ('Noida Sec 18', 'S-UP-02', 28.570000, 77.320000, 400, 'VERIFIED', 'Uttar Pradesh', 'ACTIVE')");
        $this->customRadiusSiteId = (int)$this->pdo->lastInsertId();

        // Site 3: Unverified coordinates
        $this->pdo->exec("INSERT INTO sites (name, code, latitude, longitude, geofence_radius, location_status, state, status) VALUES ('Banmor Branch', 'S-MP-03', 26.498000, 78.105000, 150, 'UNVERIFIED', 'Madhya Pradesh', 'ACTIVE')");
        $this->unverifiedSiteId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO employees (emp_id, name, email, daily_salary, status, is_active, joined_on, holiday_state_code) VALUES ('EMP001', 'Alice Tech', 'alice@example.com', '600.00', 'ACTIVE', 1, '2026-08-01', 'Delhi')");
        $this->empAId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO employees (emp_id, name, email, daily_salary, status, is_active, joined_on, holiday_state_code) VALUES ('EMP002', 'Bob Tech', 'bob@example.com', '550.00', 'ACTIVE', 1, '2026-08-01', 'Delhi')");
        $this->empBId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO employee_salary_history (employee_id, daily_paise, effective_from) VALUES ({$this->empAId}, 60000, '2026-08-01'), ({$this->empBId}, 55000, '2026-08-01')");

        // Alice claims sites 1 and 3; Bob claims site 2 (one active claimant per site)
        $this->pdo->exec("INSERT INTO employee_sites (employee_id, site_id) VALUES ({$this->empAId}, {$this->verifiedSiteId}), ({$this->empAId}, {$this->unverifiedSiteId}), ({$this->empBId}, {$this->customRadiusSiteId})");
    }

    public function testClaimedSiteAndGeofenceAndCustomRadiusEnforcement(): void
    {
        $now = new DateTimeImmutable('2026-08-10 04:00:00', new DateTimeZone('UTC')); // 09:30 IST

        // Employee B has not claimed Site 1
        try {
            $this->service->checkIn($this->empBId, [
                'site_id' => $this->verifiedSiteId,
                'lat' => 28.6315,
                'lng' => 77.2167,
                'accuracy_m' => 12.5,
                'is_mock' => false,
                'captured_at' => '2026-08-10T04:00:00Z',
                'client_uuid' => 'uuid-b-unclaimed-001',
                'device_id' => 'android-bob-1',
            ], $now);
            $this->fail('Expected SITE_NOT_CLAIMED exception');
        } catch (ApiException $e) {
            $this->assertSame('SITE_NOT_CLAIMED', $e->errorCode);
        }

        // Alice ~500m north of Site 1 (150m radius) is rejected
        try {
            $this->service->checkIn($this->empAId, [
                'site_id' => $this->verifiedSiteId,
                'lat' => 28.6360,
                'lng' => 77.2167,
                'accuracy_m' => 10.0,
                'is_mock' => false,
                'captured_at' => '2026-08-10T04:00:00Z',
                'client_uuid' => 'uuid-a-outside-001',
                'device_id' => 'android-alice-1',
            ], $now);
            $this->fail('Expected OUTSIDE_GEOFENCE');
        } catch (ApiException $e) {
            $this->assertSame('OUTSIDE_GEOFENCE', $e->errorCode);
        }

        // Bob ~277m north of Site 2 (custom 400m radius) succeeds
        $res = $this->service->checkIn($this->empBId, [
            'site_id' => $this->customRadiusSiteId,
            'lat' => 28.5725,
            'lng' => 77.3200,
            'accuracy_m' => 15.0,
            'is_mock' => false,
            'captured_at' => '2026-08-10T04:00:00Z',
            'client_uuid' => 'uuid-b-custom-400m',
            'device_id' => 'android-bob-1',
        ], $now);

        $this->assertTrue($res['success']);
        $this->assertSame('OPEN', $res['attendance']['status']);
        $this->assertSame(400, $res['geofence_radius_meters']);
        $this->assertFalse($res['geofence_skipped']);

        // Idempotent retry with same client_uuid returns replay cleanly
        $replay = $this->service->checkIn($this->empBId, [
            'site_id' => $this->customRadiusSiteId,
            'lat' => 28.5725,
            'lng' => 77.3200,
            'accuracy_m' => 15.0,
            'is_mock' => false,
            'captured_at' => '2026-08-10T04:00:00Z',
            'client_uuid' => 'uuid-b-custom-400m',
            'device_id' => 'android-bob-1',
        ], $now);
        $this->assertTrue($replay['idempotent_replay']);
        $this->assertSame($res['attendance']['id'], $replay['attendance']['id']);
    }

    public function testAccuracyThresholdMockFlagAndUnverifiedSiteSkip(): void
    {
        $now = new DateTimeImmutable('2026-08-11 04:00:00', new DateTimeZone('UTC'));

        // Accuracy > 50m fails unless request_approval=true
        try {
            $this->service->checkIn($this->empAId, [
                'site_id' => $this->verifiedSiteId,
                'lat' => 28.6315,
                'lng' => 77.2167,
                'accuracy_m' => 85.0,
                'is_mock' => false,
                'captured_at' => '2026-08-11T04:00:00Z',
                'client_uuid' => 'uuid-low-acc-1',
                'device_id' => 'android-alice-1',
            ], $now);
            $this->fail('Expected LOW_GPS_ACCURACY');
        } catch (ApiException $e) {
            $this->assertSame('LOW_GPS_ACCURACY', $e->errorCode);
        }

        // Request approval + UNVERIFIED site sets geofence_skipped=1 and routes to PENDING_REVIEW
        $flagged = $this->service->checkIn($this->empAId, [
            'site_id' => $this->unverifiedSiteId,
            'lat' => 26.8000,
            'lng' => 78.9000,
            'accuracy_m' => 85.0,
            'is_mock' => false,
            'captured_at' => '2026-08-11T04:00:00Z',
            'client_uuid' => 'uuid-low-acc-unverified',
            'device_id' => 'android-alice-1',
            'request_approval' => true,
        ], $now);

        $this->assertSame('PENDING_REVIEW', $flagged['attendance']['status']);
        $this->assertTrue($flagged['geofence_skipped']);
        $this->assertContains('LOW_GPS_ACCURACY', $flagged['flags']);
        $this->assertContains('UNVERIFIED_SITE_GEOFENCE_SKIPPED', $flagged['flags']);

        // Mock location ALWAYS routes to PENDING_REVIEW even inside geofence and high accuracy
        $mocked = $this->service->checkIn($this->empBId, [
            'site_id' => $this->customRadiusSiteId,
            'lat' => 28.5700,
            'lng' => 77.3200,
            'accuracy_m' => 8.0,
            'is_mock' => true,
            'captured_at' => '2026-08-11T04:00:00Z',
            'client_uuid' => 'uuid-mock-loc-1',
            'device_id' => 'android-bob-1',
        ], $now);

        $this->assertSame('PENDING_REVIEW', $mocked['attendance']['status']);
        $this->assertTrue($mocked['attendance']['is_mock_location']);
        $this->assertContains('MOCK_LOCATION', $mocked['flags']);
    }

    public function testDeviceBindingMismatchApprovalAndReviewAuditLog(): void
    {
        $day1 = new DateTimeImmutable('2026-08-12 04:00:00', new DateTimeZone('UTC'));

        // First check-in binds device 'dev-primary'
        $first = $this->service->checkIn($this->empAId, [
            'site_id' => $this->verifiedSiteId,
            'lat' => 28.6315,
            'lng' => 77.2167,
            'accuracy_m' => 10.0,
            'is_mock' => false,
            'captured_at' => '2026-08-12T04:00:00Z',
            'client_uuid' => 'uuid-dev-bind-1',
            'device_id' => 'dev-primary',
        ], $day1);
        $this->assertSame('OPEN', $first['attendance']['status']);

        $this->service->checkOut($this->empAId, [
            'lat' => 28.6315,
            'lng' => 77.2167,
            'accuracy_m' => 10.0,
            'is_mock' => false,
            'captured_at' => '2026-08-12T12:00:00Z',
            'client_uuid' => 'uuid-dev-bind-out-1',
            'device_id' => 'dev-primary',
        ], new DateTimeImmutable('2026-08-12 12:00:00', new DateTimeZone('UTC')));

        // Next day with a different phone rejects until approval or request_approval
        $day2 = new DateTimeImmutable('2026-08-13 04:00:00', new DateTimeZone('UTC'));
        try {
            $this->service->checkIn($this->empAId, [
                'site_id' => $this->verifiedSiteId,
                'lat' => 28.6315,
                'lng' => 77.2167,
                'accuracy_m' => 10.0,
                'is_mock' => false,
                'captured_at' => '2026-08-13T04:00:00Z',
                'client_uuid' => 'uuid-dev-new-1',
                'device_id' => 'dev-replacement',
            ], $day2);
            $this->fail('Expected DEVICE_MISMATCH');
        } catch (ApiException $e) {
            $this->assertSame('DEVICE_MISMATCH', $e->errorCode);
        }

        // Request approval flags record to PENDING_REVIEW with DEVICE_MISMATCH
        $pending = $this->service->checkIn($this->empAId, [
            'site_id' => $this->verifiedSiteId,
            'lat' => 28.6315,
            'lng' => 77.2167,
            'accuracy_m' => 10.0,
            'is_mock' => false,
            'captured_at' => '2026-08-13T04:00:00Z',
            'client_uuid' => 'uuid-dev-new-2',
            'device_id' => 'dev-replacement',
            'request_approval' => true,
        ], $day2);
        $this->assertSame('PENDING_REVIEW', $pending['attendance']['status']);
        $this->assertContains('DEVICE_MISMATCH', $pending['flags']);

        // Admin approves attendance AND approves device binding with audit trail
        $reviewed = $this->service->reviewRecord(
            (int)$pending['attendance']['id'],
            'PRESENT',
            'Verified phone replacement with manager',
            $this->adminId,
            true
        );
        $this->assertSame('PRESENT', $reviewed['status']);

        $boundStmt = $this->pdo->query("SELECT bound_device_id FROM employees WHERE id = {$this->empAId}");
        $this->assertNotFalse($boundStmt);
        $boundNow = (string)$boundStmt->fetchColumn();
        $this->assertSame('dev-replacement', $boundNow);

        $auditStmt = $this->pdo->query("SELECT COUNT(*) FROM audit_logs WHERE action IN ('ATTENDANCE_REVIEWED', 'EMPLOYEE_DEVICE_APPROVED')");
        $this->assertNotFalse($auditStmt);
        $auditCount = (int)$auditStmt->fetchColumn();
        $this->assertSame(2, $auditCount);
    }

    public function testCrossMidnightShiftAndMidnightCronTransition(): void
    {
        // Check-in 2026-08-14 23:50 IST (= 18:20 UTC), Check-out 2026-08-15 00:10 IST (= 18:40 UTC)
        $checkInUtc = new DateTimeImmutable('2026-08-14 18:20:00', new DateTimeZone('UTC'));
        $checkOutUtc = new DateTimeImmutable('2026-08-14 18:40:00', new DateTimeZone('UTC'));

        $in = $this->service->checkIn($this->empAId, [
            'site_id' => $this->verifiedSiteId,
            'lat' => 28.6315,
            'lng' => 77.2167,
            'accuracy_m' => 12.0,
            'is_mock' => false,
            'captured_at' => '2026-08-14T18:20:00Z',
            'client_uuid' => 'uuid-cross-mid-in',
            'device_id' => 'dev-a',
        ], $checkInUtc);

        $this->assertSame('2026-08-14', $in['attendance']['attendance_date']);

        $out = $this->service->checkOut($this->empAId, [
            'lat' => 28.6315,
            'lng' => 77.2167,
            'accuracy_m' => 12.0,
            'is_mock' => false,
            'captured_at' => '2026-08-14T18:40:00Z',
            'client_uuid' => 'uuid-cross-mid-out',
            'device_id' => 'dev-a',
        ], $checkOutUtc);

        $this->assertSame('PRESENT', $out['attendance']['status']);
        $this->assertSame('2026-08-14', $out['attendance']['attendance_date']);
        $this->assertSame(20, $out['attendance']['working_minutes']);

        // Seed a stale OPEN record and a legacy WORKING record on 2026-08-15 + an active OPEN record on 2026-08-16
        $this->pdo->exec("INSERT INTO attendance (employee_id, site_id, attendance_date, status, check_in_time) VALUES
            ({$this->empBId}, {$this->customRadiusSiteId}, '2026-08-15', 'OPEN', '2026-08-15 04:00:00'),
            ({$this->empAId}, {$this->verifiedSiteId}, '2026-08-15', 'WORKING', '2026-08-15 04:00:00'),
            ({$this->empAId}, {$this->verifiedSiteId}, '2026-08-16', 'OPEN', '2026-08-16 00:02:00')");

        // Cron runs 2026-08-16 00:10 IST (= 2026-08-15 18:40 UTC)
        $cronUtc = new DateTimeImmutable('2026-08-15 18:40:00', new DateTimeZone('UTC'));
        $closedCount = $this->service->closeStaleOpenRecords($cronUtc);

        $this->assertSame(2, $closedCount);
        $aug15Stmt = $this->pdo->query("SELECT status FROM attendance WHERE attendance_date = '2026-08-15'");
        $this->assertNotFalse($aug15Stmt);
        $aug15Statuses = $aug15Stmt->fetchAll(PDO::FETCH_COLUMN);
        $this->assertSame(['PENDING_REVIEW', 'PENDING_REVIEW'], $aug15Statuses);

        $aug16Stmt = $this->pdo->query("SELECT status FROM attendance WHERE attendance_date = '2026-08-16'");
        $this->assertNotFalse($aug16Stmt);
        $aug16Status = $aug16Stmt->fetchColumn();
        $this->assertSame('OPEN', $aug16Status);
    }

    public function testAttendanceV1EndpointsEnforceAuthorizationAndIdor(): void
    {
        $app = new V1Application($this->pdo, null, false);
        $_SESSION = ['user_id' => $this->empBId, 'role' => 'employee', 'csrf_token' => 'csrf-att'];

        // Employee cannot view admin review queue
        $queueReq = new Request('GET', '/admin/attendance/review-queue', [], null, '', ['host' => 'localhost'], '127.0.0.1');
        $queueResp = $app->handle($queueReq, false);
        $this->assertSame(403, $queueResp->statusCode);

        // Employee B cannot check in on Alice's claimed site
        $payload = [
            'site_id' => $this->verifiedSiteId,
            'lat' => 28.6315,
            'lng' => 77.2167,
            'accuracy_m' => 10.0,
            'is_mock' => false,
            'captured_at' => '2026-08-10T04:00:00Z',
            'client_uuid' => 'uuid-idor-site-check',
            'device_id' => 'bob-dev-1',
        ];
        $body = json_encode($payload);
        $inReq = new Request('POST', '/me/attendance/check-in', [], $payload, (string)$body, ['host' => 'localhost', 'x-csrf-token' => 'csrf-att'], '127.0.0.1');
        $inResp = $app->handle($inReq, false);
        $this->assertSame(403, $inResp->statusCode);
    }

    public function testFirstMobileOtpLoginBindsEmployeeDevice(): void
    {
        $auth = new AuthService($this->pdo, new TokenService('phase2-device-bind-secret-32-chars!!'));
        $otpHash = PasswordHasher::hash('123456');
        $expUtc = gmdate('Y-m-d H:i:s', time() + 600);
        $this->pdo->prepare("INSERT INTO email_verifications (user_id, email, otp_hash, expires_at) VALUES (?, ?, ?, ?)")
            ->execute([$this->empAId, 'alice@example.com', $otpHash, $expUtc]);

        $res = $auth->verifyEmployeeOtp('alice@example.com', '123456', 'mobile', 'android-hw-pixel8', '1.0.0', '127.0.0.1', false);
        $this->assertTrue($res['authenticated']);

        $boundFirstStmt = $this->pdo->query("SELECT bound_device_id FROM employees WHERE id = {$this->empAId}");
        $this->assertNotFalse($boundFirstStmt);
        $bound = (string)$boundFirstStmt->fetchColumn();
        $this->assertSame('android-hw-pixel8', $bound);

        // Subsequent mobile login from new device sets pending_device_id without replacing bound_device_id
        $this->pdo->prepare("INSERT INTO email_verifications (user_id, email, otp_hash, expires_at) VALUES (?, ?, ?, ?)")
            ->execute([$this->empAId, 'alice@example.com', PasswordHasher::hash('654321'), $expUtc]);
        $auth->verifyEmployeeOtp('alice@example.com', '654321', 'mobile', 'android-hw-samsung', '1.0.0', '127.0.0.1', false);

        $rowStmt = $this->pdo->query("SELECT bound_device_id, pending_device_id FROM employees WHERE id = {$this->empAId}");
        $this->assertNotFalse($rowStmt);
        $row = $rowStmt->fetch(PDO::FETCH_ASSOC);
        $this->assertIsArray($row);
        $this->assertSame('android-hw-pixel8', $row['bound_device_id']);
        $this->assertSame('android-hw-samsung', $row['pending_device_id']);
    }
}
