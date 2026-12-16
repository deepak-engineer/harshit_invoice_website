<?php

declare(strict_types=1);

namespace App\Repositories;

use DateTimeImmutable;
use DateTimeZone;
use PDO;

/**
 * Prepared-statement repository for open-shift telemetry (`location_pings`),
 * live overview cache (`employee_last_location`), trail queries, and retention configuration.
 */
final class LocationRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findEmployeeBasic(int $employeeId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, emp_id, name, team_id, state, status, COALESCE(is_active, 1) AS is_active
             FROM employees WHERE id = ? LIMIT 1'
        );
        $stmt->execute([$employeeId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findOpenAttendanceForEmployee(int $employeeId): ?array
    {
        $stmt = $this->pdo->prepare(
            "SELECT id, employee_id, site_id, attendance_date, status, check_in_time, captured_at
             FROM attendance
             WHERE employee_id = ? AND status = 'OPEN'
             ORDER BY id DESC
             LIMIT 1"
        );
        $stmt->execute([$employeeId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @param list<string> $uuids
     * @return array<string, int> Map of existing client_uuid => employee_id
     */
    public function findExistingPingOwnersByUuid(array $uuids): array
    {
        if ($uuids === []) {
            return [];
        }
        $unique = array_values(array_unique($uuids));
        $ph = implode(',', array_fill(0, count($unique), '?'));
        $stmt = $this->pdo->prepare(
            "SELECT client_uuid, employee_id FROM location_pings WHERE client_uuid IN ({$ph})"
        );
        $stmt->execute($unique);

        $map = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $map[(string)$row['client_uuid']] = (int)$row['employee_id'];
        }
        return $map;
    }

    /**
     * @param list<array<string, mixed>> $pings
     */
    public function insertPingsBatch(array $pings): void
    {
        if ($pings === []) {
            return;
        }
        $stmt = $this->pdo->prepare(
            'INSERT INTO location_pings (
                employee_id, attendance_id, client_uuid, lat, lng, accuracy_m, speed, is_mock, captured_at, received_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($pings as $p) {
            $stmt->execute([
                (int)$p['employee_id'],
                (int)$p['attendance_id'],
                (string)$p['client_uuid'],
                round((float)$p['lat'], 8),
                round((float)$p['lng'], 8),
                round((float)$p['accuracy_m'], 2),
                $p['speed'] !== null ? round((float)$p['speed'], 2) : null,
                !empty($p['is_mock']) ? 1 : 0,
                (string)$p['captured_at'],
                (string)$p['received_at'],
            ]);
        }
    }

    /**
     * Upsert employee_last_location monotonically (newer or equal captured_at only) so delayed retries do not rewind state.
     *
     * @param array<string, mixed> $snapshot
     */
    public function upsertLastLocation(array $snapshot): void
    {
        $empId = (int)$snapshot['employee_id'];
        $find = $this->pdo->prepare('SELECT captured_at FROM employee_last_location WHERE employee_id = ? LIMIT 1');
        $find->execute([$empId]);
        $existingCapturedAt = $find->fetchColumn();

        if ($existingCapturedAt === false) {
            $ins = $this->pdo->prepare(
                'INSERT INTO employee_last_location (
                    employee_id, attendance_id, site_id, lat, lng, accuracy_m, speed, is_mock,
                    captured_at, received_at, updated_at
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $ins->execute([
                $empId,
                $snapshot['attendance_id'],
                $snapshot['site_id'],
                round((float)$snapshot['lat'], 8),
                round((float)$snapshot['lng'], 8),
                round((float)$snapshot['accuracy_m'], 2),
                $snapshot['speed'] !== null ? round((float)$snapshot['speed'], 2) : null,
                !empty($snapshot['is_mock']) ? 1 : 0,
                (string)$snapshot['captured_at'],
                (string)$snapshot['received_at'],
                (string)$snapshot['received_at'],
            ]);
            return;
        }

        if ((string)$snapshot['captured_at'] < (string)$existingCapturedAt) {
            return;
        }

        $upd = $this->pdo->prepare(
            'UPDATE employee_last_location
             SET attendance_id = ?, site_id = ?, lat = ?, lng = ?, accuracy_m = ?, speed = ?, is_mock = ?,
                 captured_at = ?, received_at = ?, updated_at = ?
             WHERE employee_id = ?'
        );
        $upd->execute([
            $snapshot['attendance_id'],
            $snapshot['site_id'],
            round((float)$snapshot['lat'], 8),
            round((float)$snapshot['lng'], 8),
            round((float)$snapshot['accuracy_m'], 2),
            $snapshot['speed'] !== null ? round((float)$snapshot['speed'], 2) : null,
            !empty($snapshot['is_mock']) ? 1 : 0,
            (string)$snapshot['captured_at'],
            (string)$snapshot['received_at'],
            (string)$snapshot['received_at'],
            $empId,
        ]);
    }

    /**
     * Read single small employee_last_location table joined cleanly for admin live map overview.
     *
     * @return list<array<string, mixed>>
     */
    public function listLiveLocations(?int $teamId, ?string $state): array
    {
        $where = ['COALESCE(e.is_active, 1) = 1'];
        $params = [];

        if ($teamId !== null) {
            $where[] = 'e.team_id = ?';
            $params[] = $teamId;
        }
        if ($state !== null && trim($state) !== '') {
            $where[] = 'COALESCE(s.state, e.state) = ?';
            $params[] = trim($state);
        }

        $sql = 'SELECT ell.employee_id, ell.attendance_id, ell.site_id AS last_site_id,
                       ell.lat, ell.lng, ell.accuracy_m, ell.speed, ell.is_mock,
                       ell.captured_at, ell.received_at,
                       e.emp_id, e.name AS employee_name, e.team_id, t.name AS team_name, e.state AS emp_state,
                       a.status AS attendance_status, a.site_id AS att_site_id,
                       s.id AS resolved_site_id, s.name AS site_name, s.code AS site_code,
                       s.latitude AS site_lat, s.longitude AS site_lng, s.geofence_radius AS site_geofence_radius,
                       s.state AS site_state
                FROM employee_last_location ell
                JOIN employees e ON e.id = ell.employee_id
                LEFT JOIN teams t ON t.id = e.team_id
                LEFT JOIN attendance a ON a.id = ell.attendance_id
                LEFT JOIN sites s ON s.id = COALESCE(a.site_id, ell.site_id)
                WHERE ' . implode(' AND ', $where) . '
                ORDER BY ell.employee_id ASC';

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        return array_values($stmt->fetchAll(PDO::FETCH_ASSOC));
    }

    /**
     * List chronological shift pings for an employee on a specific Asia/Kolkata business date.
     *
     * @return list<array<string, mixed>>
     */
    public function listTrailPingsForDate(int $employeeId, string $istDate): array
    {
        $istTz = new DateTimeZone('Asia/Kolkata');
        $utcTz = new DateTimeZone('UTC');
        $startUtc = (new DateTimeImmutable($istDate . ' 00:00:00', $istTz))->setTimezone($utcTz)->format('Y-m-d H:i:s');
        $endUtc = (new DateTimeImmutable($istDate . ' 00:00:00', $istTz))->modify('+1 day')->setTimezone($utcTz)->format('Y-m-d H:i:s');

        $stmt = $this->pdo->prepare(
            'SELECT lp.lat, lp.lng, lp.accuracy_m, lp.speed, lp.is_mock, lp.captured_at
             FROM location_pings lp
             LEFT JOIN attendance a ON a.id = lp.attendance_id
             WHERE lp.employee_id = ?
               AND (a.attendance_date = ? OR (a.id IS NULL AND lp.captured_at >= ? AND lp.captured_at < ?))
             ORDER BY lp.captured_at ASC, lp.id ASC'
        );
        $stmt->execute([$employeeId, $istDate, $startUtc, $endUtc]);

        $rows = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $rows[] = [
                'lat' => (float)$row['lat'],
                'lng' => (float)$row['lng'],
                'accuracy_m' => (float)$row['accuracy_m'],
                'speed' => $row['speed'] !== null ? (float)$row['speed'] : null,
                'is_mock' => (int)$row['is_mock'] === 1,
                'captured_at' => (string)$row['captured_at'],
            ];
        }
        return $rows;
    }

    public function getRetentionDays(): int
    {
        $stmt = $this->pdo->prepare(
            "SELECT setting_value FROM app_settings WHERE setting_key = 'location_retention_days' LIMIT 1"
        );
        $stmt->execute();
        $val = $stmt->fetchColumn();
        if ($val === false || $val === null || $val === '') {
            return 60;
        }
        return max(1, (int)$val);
    }

    public function setRetentionDays(int $days, string $utcNow): void
    {
        $key = 'location_retention_days';
        $find = $this->pdo->prepare('SELECT setting_key FROM app_settings WHERE setting_key = ? LIMIT 1');
        $find->execute([$key]);
        if ($find->fetchColumn() !== false) {
            $upd = $this->pdo->prepare('UPDATE app_settings SET setting_value = ?, updated_at = ? WHERE setting_key = ?');
            $upd->execute([(string)$days, $utcNow, $key]);
            return;
        }
        $ins = $this->pdo->prepare('INSERT INTO app_settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)');
        $ins->execute([$key, (string)$days, $utcNow]);
    }

    /**
     * Delete pings older than $cutoffUtc in bounded batches to prevent shared-hosting table lock spikes.
     */
    public function purgePingsBefore(string $cutoffUtc, int $batchLimit = 5000): int
    {
        $deletedTotal = 0;
        do {
            $sel = $this->pdo->prepare(
                'SELECT id FROM location_pings WHERE received_at < ? ORDER BY id ASC LIMIT ?'
            );
            $sel->bindValue(1, $cutoffUtc);
            $sel->bindValue(2, $batchLimit, PDO::PARAM_INT);
            $sel->execute();
            $ids = array_map('intval', $sel->fetchAll(PDO::FETCH_COLUMN));
            if ($ids === []) {
                break;
            }
            $ph = implode(',', array_fill(0, count($ids), '?'));
            $del = $this->pdo->prepare("DELETE FROM location_pings WHERE id IN ({$ph})");
            $del->execute($ids);
            $deletedTotal += $del->rowCount();
        } while (count($ids) === $batchLimit);

        return $deletedTotal;
    }
}
