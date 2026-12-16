<?php

declare(strict_types=1);

namespace App\Services;

use App\Auth\SessionRepository;
use App\Config\EnvLoader;
use App\Geo\PolylineCodec;
use App\Http\ApiException;
use App\Repositories\LocationRepository;
use DateTimeImmutable;
use DateTimeZone;
use Throwable;

/**
 * Authoritative live location telemetry, shift-window enforcement, live overview ETagging,
 * RDP trail simplification, and configurable retention purging.
 */
final class LocationService
{
    public const MAX_BATCH_SIZE = 50;
    public const MAX_ACCURACY_METERS = 100.0;
    public const STALE_THRESHOLD_SECONDS = 600; // > 10 minutes
    public const TRAIL_RDP_EPSILON_METERS = 10.0;
    private const FUTURE_SKEW_SECONDS = 60;
    private const SHIFT_START_GRACE_SECONDS = 30;

    public function __construct(
        private readonly LocationRepository $locationRepo,
        private readonly SessionRepository $auditRepo
    ) {
    }

    /**
     * Ingest <= 50 GPS points strictly during an OPEN attendance shift.
     * Drops points with accuracy > 100m, skips duplicate client_uuids idempotently,
     * and rejects points outside the active shift window.
     *
     * @param list<array<string, mixed>> $points
     * @return array<string, mixed>
     */
    public function ingestBatch(
        int $employeeId,
        array $points,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $receivedCount = count($points);
        if ($receivedCount < 1 || $receivedCount > self::MAX_BATCH_SIZE) {
            throw new ApiException(
                422,
                'VALIDATION_ERROR',
                'Batch must contain between 1 and ' . self::MAX_BATCH_SIZE . ' points.'
            );
        }

        $emp = $this->locationRepo->findEmployeeBasic($employeeId);
        if (!$emp || strtoupper((string)$emp['status']) !== 'ACTIVE' || (int)$emp['is_active'] !== 1) {
            throw new ApiException(403, 'EMPLOYEE_INACTIVE', 'Employee account is inactive.');
        }

        // Strict privacy rule: track ONLY while an attendance record is OPEN
        $openShift = $this->locationRepo->findOpenAttendanceForEmployee($employeeId);
        if (!$openShift) {
            throw new ApiException(
                409,
                'NO_OPEN_ATTENDANCE',
                'Location tracking is only active while an attendance shift is OPEN.'
            );
        }

        $utcRef = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('UTC'));
        $receivedAtStr = $utcRef->format('Y-m-d H:i:s');

        $checkInTs = $openShift['check_in_time'] !== null
            ? self::parseUtc((string)$openShift['check_in_time'])->getTimestamp()
            : $utcRef->getTimestamp();
        $capturedCheckInTs = !empty($openShift['captured_at'])
            ? self::parseUtc((string)$openShift['captured_at'])->getTimestamp()
            : $checkInTs;

        $shiftStartTs = min($checkInTs, $capturedCheckInTs) - self::SHIFT_START_GRACE_SECONDS;
        $shiftMaxTs = $utcRef->getTimestamp() + self::FUTURE_SKEW_SECONDS;

        $allUuids = array_map(static fn(array $p): string => (string)$p['client_uuid'], $points);
        $existingOwners = $this->locationRepo->findExistingPingOwnersByUuid($allUuids);

        $seenInBatch = [];
        $toInsert = [];
        $duplicateIgnored = 0;
        $droppedAccuracy = 0;
        $latestPointForUpsert = null;

        foreach ($points as $idx => $pt) {
            $uuid = (string)$pt['client_uuid'];
            if (isset($existingOwners[$uuid])) {
                if ($existingOwners[$uuid] !== $employeeId) {
                    throw new ApiException(409, 'DUPLICATE_CLIENT_UUID', 'Point client_uuid belongs to another employee.');
                }
                $duplicateIgnored++;
                continue;
            }
            if (isset($seenInBatch[$uuid])) {
                $duplicateIgnored++;
                continue;
            }
            $seenInBatch[$uuid] = true;

            try {
                $capDt = self::parseUtc((string)$pt['captured_at']);
            } catch (Throwable) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid captured_at timestamp.', [
                    "points.{$idx}.captured_at" => 'Must be valid ISO-8601 date-time.',
                ]);
            }

            $capTs = $capDt->getTimestamp();
            if ($capTs < $shiftStartTs || $capTs > $shiftMaxTs) {
                throw new ApiException(
                    422,
                    'LOCATION_OUTSIDE_SHIFT',
                    'Location timestamp falls outside the active attendance shift window.',
                    ["points.{$idx}.captured_at" => 'Timestamp is outside the active OPEN shift.']
                );
            }

            $acc = (float)$pt['accuracy_m'];
            if ($acc > self::MAX_ACCURACY_METERS) {
                $droppedAccuracy++;
                continue;
            }

            $capStr = $capDt->format('Y-m-d H:i:s');
            $row = [
                'employee_id' => $employeeId,
                'attendance_id' => (int)$openShift['id'],
                'site_id' => $openShift['site_id'] !== null ? (int)$openShift['site_id'] : null,
                'client_uuid' => $uuid,
                'lat' => (float)$pt['lat'],
                'lng' => (float)$pt['lng'],
                'accuracy_m' => $acc,
                'speed' => isset($pt['speed']) && $pt['speed'] !== null ? (float)$pt['speed'] : null,
                'is_mock' => (bool)$pt['is_mock'],
                'captured_at' => $capStr,
                'received_at' => $receivedAtStr,
            ];
            $toInsert[] = $row;

            if ($latestPointForUpsert === null || $capStr >= $latestPointForUpsert['captured_at']) {
                $latestPointForUpsert = $row;
            }
        }

        if ($toInsert !== []) {
            $pdo = $this->locationRepo->pdo();
            $startedTx = !$pdo->inTransaction();
            if ($startedTx) {
                $pdo->beginTransaction();
            }
            try {
                $this->locationRepo->insertPingsBatch($toInsert);
                if ($latestPointForUpsert !== null) {
                    $this->locationRepo->upsertLastLocation($latestPointForUpsert);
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
        }

        return [
            'success' => true,
            'attendance_id' => (int)$openShift['id'],
            'received' => $receivedCount,
            'inserted' => count($toInsert),
            'duplicate_ignored' => $duplicateIgnored,
            'dropped_accuracy' => $droppedAccuracy,
        ];
    }

    /**
     * Read single small `employee_last_location` snapshot table for live admin map overview with ETag support.
     *
     * @return array{not_modified: bool, etag: string, payload: ?array<string, mixed>}
     */
    public function getLiveLocations(
        ?int $teamId,
        ?string $state,
        ?string $statusFilter,
        ?string $ifNoneMatch,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $utcRef = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('UTC'));
        $rows = $this->locationRepo->listLiveLocations($teamId, $state);
        $filterUpper = $statusFilter !== null && $statusFilter !== '' ? strtoupper(trim($statusFilter)) : 'ALL';

        $employees = [];
        $etagMaterial = [];
        $liveCount = 0;
        $staleCount = 0;

        foreach ($rows as $row) {
            $capturedDt = self::parseUtc((string)$row['captured_at']);
            $ageSec = max(0, $utcRef->getTimestamp() - $capturedDt->getTimestamp());
            $isStale = $ageSec > self::STALE_THRESHOLD_SECONDS;
            $liveStatus = $isStale ? 'STALE' : 'LIVE';
            $attStatus = $row['attendance_status'] !== null ? strtoupper((string)$row['attendance_status']) : null;

            if ($filterUpper === 'LIVE' && $isStale) {
                continue;
            }
            if ($filterUpper === 'STALE' && !$isStale) {
                continue;
            }
            if ($filterUpper === 'OPEN' && $attStatus !== 'OPEN') {
                continue;
            }

            if ($isStale) {
                $staleCount++;
            } else {
                $liveCount++;
            }

            $item = [
                'employee_id' => (int)$row['employee_id'],
                'emp_id' => (string)$row['emp_id'],
                'employee_name' => (string)$row['employee_name'],
                'team_id' => $row['team_id'] !== null ? (int)$row['team_id'] : null,
                'team_name' => $row['team_name'] !== null ? (string)$row['team_name'] : null,
                'state' => ($row['site_state'] ?: $row['emp_state']) ?: null,
                'site_id' => $row['resolved_site_id'] !== null ? (int)$row['resolved_site_id'] : null,
                'site_name' => $row['site_name'] !== null ? (string)$row['site_name'] : null,
                'site_code' => $row['site_code'] !== null ? (string)$row['site_code'] : null,
                'site_lat' => $row['site_lat'] !== null ? (float)$row['site_lat'] : null,
                'site_lng' => $row['site_lng'] !== null ? (float)$row['site_lng'] : null,
                'site_geofence_radius' => $row['site_geofence_radius'] !== null ? (int)$row['site_geofence_radius'] : null,
                'attendance_id' => $row['attendance_id'] !== null ? (int)$row['attendance_id'] : null,
                'attendance_status' => $attStatus,
                'lat' => (float)$row['lat'],
                'lng' => (float)$row['lng'],
                'accuracy_m' => (float)$row['accuracy_m'],
                'speed' => $row['speed'] !== null ? (float)$row['speed'] : null,
                'is_mock' => (int)$row['is_mock'] === 1,
                'captured_at' => (string)$row['captured_at'],
                'received_at' => (string)$row['received_at'],
                'is_stale' => $isStale,
                'live_status' => $liveStatus,
                'stale_minutes' => (int)floor($ageSec / 60),
            ];
            $employees[] = $item;

            // ETag deliberately tracks positional/state mutations and LIVE<->STALE transitions without second-by-second churn
            $etagMaterial[] = [
                $item['employee_id'],
                $item['lat'],
                $item['lng'],
                $item['accuracy_m'],
                $item['captured_at'],
                $item['live_status'],
                $item['attendance_status'],
                $item['site_id'],
            ];
        }

        $etag = '"' . substr(hash('sha256', (string)json_encode($etagMaterial)), 0, 24) . '"';
        if ($ifNoneMatch !== null) {
            $normalizedIncoming = preg_replace('/^W\//', '', trim($ifNoneMatch)) ?? '';
            if (hash_equals($etag, $normalizedIncoming) || hash_equals(trim($etag, '"'), trim($normalizedIncoming, '"'))) {
                return [
                    'not_modified' => true,
                    'etag' => $etag,
                    'payload' => null,
                ];
            }
        }

        return [
            'not_modified' => false,
            'etag' => $etag,
            'payload' => [
                'server_time' => $utcRef->format(DATE_ATOM),
                'total' => count($employees),
                'live_count' => $liveCount,
                'stale_count' => $staleCount,
                'employees' => $employees,
            ],
        ];
    }

    /**
     * Return Ramer-Douglas-Peucker simplified GPS trail (epsilon ~ 10m) for an employee/date;
     * ALWAYS logs the admin access into `audit_logs` (without raw coordinates).
     *
     * @return array<string, mixed>
     */
    public function getEmployeeTrail(
        int $employeeId,
        ?string $date,
        int $actorAdminId,
        ?string $clientIp = null,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $emp = $this->locationRepo->findEmployeeBasic($employeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $istDate = ($date !== null && trim($date) !== '')
            ? trim($date)
            : ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
                ->setTimezone(new DateTimeZone('Asia/Kolkata'))
                ->format('Y-m-d');

        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $istDate)) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'date must be YYYY-MM-DD.');
        }

        $rawPoints = $this->locationRepo->listTrailPingsForDate($employeeId, $istDate);
        $simplified = PolylineCodec::simplifyRdp($rawPoints, self::TRAIL_RDP_EPSILON_METERS);
        $encoded = PolylineCodec::encode($simplified);
        $distanceMeters = PolylineCodec::pathDistanceMeters($simplified);

        // Mandatory audit log on every admin trail view (never includes raw coordinates)
        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'LOCATION_TRAIL_VIEWED',
            'EMPLOYEE',
            $employeeId,
            null,
            json_encode([
                'date' => $istDate,
                'raw_point_count' => count($rawPoints),
                'simplified_point_count' => count($simplified),
            ]) ?: null,
            $clientIp
        );

        return [
            'employee_id' => $employeeId,
            'employee_name' => (string)$emp['name'],
            'emp_id' => (string)$emp['emp_id'],
            'date' => $istDate,
            'epsilon_m' => self::TRAIL_RDP_EPSILON_METERS,
            'raw_point_count' => count($rawPoints),
            'simplified_point_count' => count($simplified),
            'total_distance_m' => $distanceMeters,
            'encoded_polyline' => $encoded,
            'points' => $simplified,
        ];
    }

    /**
     * @return array{location_retention_days: int, map_tile_configured: bool}
     */
    public function getSettings(): array
    {
        $tileUrl = EnvLoader::get('MAP_TILE_URL');
        return [
            'location_retention_days' => $this->locationRepo->getRetentionDays(),
            'map_tile_configured' => ($tileUrl !== null && trim($tileUrl) !== ''),
        ];
    }

    /**
     * @return array{location_retention_days: int, map_tile_configured: bool}
     */
    public function updateRetentionDays(int $days, int $actorAdminId): array
    {
        if ($days < 1 || $days > 3650) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'location_retention_days must be between 1 and 3650.');
        }
        $before = $this->locationRepo->getRetentionDays();
        $utcNow = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
        $this->locationRepo->setRetentionDays($days, $utcNow);

        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'LOCATION_RETENTION_UPDATED',
            'APP_SETTINGS',
            0,
            json_encode(['location_retention_days' => $before]) ?: null,
            json_encode(['location_retention_days' => $days]) ?: null
        );

        return $this->getSettings();
    }

    /**
     * Purge historical `location_pings` older than configured retention days (default 60).
     *
     * @return array{retention_days: int, cutoff_utc: string, deleted_pings: int}
     */
    public function purgeExpiredPings(?int $overrideDays = null, int $actorAdminId = 0, ?DateTimeImmutable $nowUtc = null): array
    {
        $utcRef = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('UTC'));
        $days = $overrideDays ?? $this->locationRepo->getRetentionDays();
        $days = max(1, $days);
        $cutoffUtc = $utcRef->modify("-{$days} days")->format('Y-m-d H:i:s');

        $deleted = $this->locationRepo->purgePingsBefore($cutoffUtc);

        if ($deleted > 0) {
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'LOCATION_PINGS_PURGED',
                'LOCATION_PING',
                null,
                null,
                json_encode(['retention_days' => $days, 'cutoff_utc' => $cutoffUtc, 'deleted' => $deleted]) ?: null
            );
        }

        return [
            'retention_days' => $days,
            'cutoff_utc' => $cutoffUtc,
            'deleted_pings' => $deleted,
        ];
    }

    private static function parseUtc(string $raw): DateTimeImmutable
    {
        $trimmed = trim($raw);
        if (preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $trimmed) === 1) {
            return new DateTimeImmutable($trimmed, new DateTimeZone('UTC'));
        }
        return (new DateTimeImmutable($trimmed))->setTimezone(new DateTimeZone('UTC'));
    }
}
