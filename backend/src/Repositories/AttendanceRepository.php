<?php

declare(strict_types=1);

namespace App\Repositories;

use App\Money\Money;
use App\Money\PaiseConverter;
use DateTimeImmutable;
use DateTimeZone;
use PDO;

/**
 * Prepared-statement repository for attendance records, claimed sites, and device binding.
 */
final class AttendanceRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    public static function utcNow(): string
    {
        return (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findEmployeeForAttendance(int $employeeId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, emp_id, name, email, state, city, daily_salary, status,
                    COALESCE(is_active, 1) AS is_active, joined_on, exited_on,
                    bound_device_id, bound_device_at, pending_device_id
             FROM employees WHERE id = ?'
        );
        $stmt->execute([$employeeId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findClaimedSite(int $employeeId, int $siteId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT s.id, s.name, s.code, s.latitude, s.longitude, s.geofence_radius,
                    COALESCE(s.location_status, \'UNVERIFIED\') AS location_status,
                    s.status
             FROM sites s
             JOIN employee_sites es ON es.site_id = s.id
             WHERE es.employee_id = ? AND s.id = ? AND es.released_at IS NULL
             LIMIT 1'
        );
        $stmt->execute([$employeeId, $siteId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findSiteById(int $siteId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, name, code, latitude, longitude, geofence_radius,
                    COALESCE(location_status, \'UNVERIFIED\') AS location_status, status
             FROM sites WHERE id = ? LIMIT 1'
        );
        $stmt->execute([$siteId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findByClientUuid(string $clientUuid): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT a.*, e.emp_id, e.name AS employee_name, s.name AS site_name, s.code AS branch_code
             FROM attendance a
             LEFT JOIN employees e ON e.id = a.employee_id
             LEFT JOIN sites s ON s.id = a.site_id
             WHERE a.client_uuid = ?
             LIMIT 1'
        );
        $stmt->execute([$clientUuid]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findById(int $attendanceId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT a.*, e.emp_id, e.name AS employee_name, s.name AS site_name, s.code AS branch_code
             FROM attendance a
             LEFT JOIN employees e ON e.id = a.employee_id
             LEFT JOIN sites s ON s.id = a.site_id
             WHERE a.id = ?
             LIMIT 1'
        );
        $stmt->execute([$attendanceId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findOpenRecordForEmployee(int $employeeId): ?array
    {
        $stmt = $this->pdo->prepare(
            "SELECT a.*, e.emp_id, e.name AS employee_name, s.name AS site_name, s.code AS branch_code
             FROM attendance a
             LEFT JOIN employees e ON e.id = a.employee_id
             LEFT JOIN sites s ON s.id = a.site_id
             WHERE a.employee_id = ? AND a.status = 'OPEN'
             ORDER BY a.check_in_time DESC, a.id DESC
             LIMIT 1"
        );
        $stmt->execute([$employeeId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findByEmployeeAndDate(int $employeeId, string $attendanceDate): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT a.*, e.emp_id, e.name AS employee_name, s.name AS site_name, s.code AS branch_code
             FROM attendance a
             LEFT JOIN employees e ON e.id = a.employee_id
             LEFT JOIN sites s ON s.id = a.site_id
             WHERE a.employee_id = ? AND a.attendance_date = ?
             LIMIT 1'
        );
        $stmt->execute([$employeeId, $attendanceDate]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function bindDevice(int $employeeId, string $deviceId, string $utcNow): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE employees SET bound_device_id = ?, bound_device_at = ?, pending_device_id = NULL WHERE id = ?'
        );
        $stmt->execute([$deviceId, $utcNow, $employeeId]);
    }

    public function setPendingDevice(int $employeeId, string $deviceId): void
    {
        $stmt = $this->pdo->prepare('UPDATE employees SET pending_device_id = ? WHERE id = ?');
        $stmt->execute([$deviceId, $employeeId]);
    }

    /**
     * @param array<string, mixed> $data
     */
    public function insertCheckIn(array $data): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO attendance (
                employee_id, site_id, attendance_date, status, client_uuid, captured_at,
                gps_accuracy_m, is_mock_location, device_id, app_version, source, geofence_skipped,
                review_flags, check_in_time, check_in_lat, check_in_lng, check_in_distance,
                daily_salary_snapshot, earned_salary
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $data['employee_id'],
            $data['site_id'],
            $data['attendance_date'],
            $data['status'],
            $data['client_uuid'],
            $data['captured_at'],
            $data['gps_accuracy_m'],
            $data['is_mock_location'] ? 1 : 0,
            $data['device_id'],
            $data['app_version'],
            $data['source'],
            $data['geofence_skipped'] ? 1 : 0,
            $data['review_flags'],
            $data['check_in_time'],
            $data['check_in_lat'],
            $data['check_in_lng'],
            $data['check_in_distance'],
            $data['daily_salary_snapshot'],
            $data['earned_salary'],
        ]);

        return (int)$this->pdo->lastInsertId();
    }

    /**
     * @param array<string, mixed> $data
     */
    public function completeCheckOut(int $attendanceId, array $data): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE attendance SET
                status = ?,
                check_out_time = ?,
                check_out_lat = ?,
                check_out_lng = ?,
                check_out_distance = ?,
                working_minutes = ?,
                earned_salary = ?,
                geofence_skipped = ?,
                review_flags = ?,
                is_mock_location = ?
             WHERE id = ?'
        );
        $stmt->execute([
            $data['status'],
            $data['check_out_time'],
            $data['check_out_lat'],
            $data['check_out_lng'],
            $data['check_out_distance'],
            $data['working_minutes'],
            $data['earned_salary'],
            $data['geofence_skipped'] ? 1 : 0,
            $data['review_flags'],
            $data['is_mock_location'] ? 1 : 0,
            $attendanceId,
        ]);
    }

    public function updateReviewStatus(
        int $attendanceId,
        string $status,
        string $earnedDecimal,
        string $reason,
        int $adminId,
        string $utcNow
    ): void {
        $stmt = $this->pdo->prepare(
            'UPDATE attendance SET status = ?, earned_salary = ?, review_reason = ?, reviewed_by = ?, reviewed_at = ?
             WHERE id = ?'
        );
        $stmt->execute([$status, $earnedDecimal, $reason, $adminId, $utcNow, $attendanceId]);
    }

    public function insertAdminAttendanceRecord(
        int $employeeId,
        ?int $siteId,
        string $attendanceDate,
        string $status,
        string $dailySnapshotDecimal,
        string $earnedDecimal,
        string $reason,
        int $adminId,
        string $utcNow
    ): int {
        $stmt = $this->pdo->prepare(
            'INSERT INTO attendance (
                employee_id, site_id, attendance_date, status,
                daily_salary_snapshot, earned_salary, review_reason, reviewed_by, reviewed_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $employeeId,
            $siteId,
            $attendanceDate,
            $status,
            $dailySnapshotDecimal,
            $earnedDecimal,
            $reason,
            $adminId,
            $utcNow,
        ]);
        return (int)$this->pdo->lastInsertId();
    }

    public function deleteRecord(int $attendanceId): void
    {
        $stmt = $this->pdo->prepare('DELETE FROM attendance WHERE id = ?');
        $stmt->execute([$attendanceId]);
    }

    /**
     * Find all stale OPEN or legacy WORKING records strictly prior to todayIst.
     *
     * @return list<array<string, mixed>>
     */
    public function findStaleOpenRecordsBeforeDate(string $todayIst): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT id, employee_id, attendance_date, status, review_flags
             FROM attendance
             WHERE attendance_date < ? AND status IN ('OPEN', 'WORKING')
             ORDER BY attendance_date ASC, id ASC"
        );
        $stmt->execute([$todayIst]);
        return array_values($stmt->fetchAll(PDO::FETCH_ASSOC));
    }

    public function markStaleOpenAsPendingReview(int $attendanceId, string $flagsCsv, string $reason): void
    {
        $stmt = $this->pdo->prepare(
            "UPDATE attendance
             SET status = 'PENDING_REVIEW', earned_salary = '0.00', review_flags = ?, review_reason = ?
             WHERE id = ?"
        );
        $stmt->execute([$flagsCsv, $reason, $attendanceId]);
    }

    /**
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function listAdminAttendance(
        ?string $yearMonth,
        ?string $date,
        ?int $employeeId,
        ?string $status,
        int $limit,
        int $offset
    ): array {
        $where = ['1=1'];
        $params = [];

        if ($date !== null && $date !== '') {
            $where[] = 'a.attendance_date = ?';
            $params[] = $date;
        } elseif ($yearMonth !== null && $yearMonth !== '') {
            $where[] = 'a.attendance_date BETWEEN ? AND ?';
            $start = $yearMonth . '-01';
            $dt = new DateTimeImmutable($start, new DateTimeZone('Asia/Kolkata'));
            $params[] = $start;
            $params[] = $dt->format('Y-m-t');
        }

        if ($employeeId !== null) {
            $where[] = 'a.employee_id = ?';
            $params[] = $employeeId;
        }

        if ($status !== null && $status !== '') {
            $where[] = 'a.status = ?';
            $params[] = $status;
        }

        $whereSql = implode(' AND ', $where);

        $cntStmt = $this->pdo->prepare("SELECT COUNT(*) FROM attendance a WHERE {$whereSql}");
        $cntStmt->execute($params);
        $total = (int)$cntStmt->fetchColumn();

        $sql = "SELECT a.*, e.emp_id, e.name AS employee_name, s.name AS site_name, s.code AS branch_code
                FROM attendance a
                LEFT JOIN employees e ON e.id = a.employee_id
                LEFT JOIN sites s ON s.id = a.site_id
                WHERE {$whereSql}
                ORDER BY a.attendance_date DESC, a.id DESC
                LIMIT ? OFFSET ?";
        $stmt = $this->pdo->prepare($sql);
        $idx = 1;
        foreach ($params as $p) {
            $stmt->bindValue($idx++, $p);
        }
        $stmt->bindValue($idx++, $limit, PDO::PARAM_INT);
        $stmt->bindValue($idx++, $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = self::formatAttendanceRow($row);
        }

        return ['items' => $items, 'total' => $total];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function formatAttendanceRow(array $row): array
    {
        $flagsRaw = (string)($row['review_flags'] ?? '');
        $flags = $flagsRaw !== '' ? array_values(array_filter(explode(',', $flagsRaw))) : [];

        return [
            'id' => (int)$row['id'],
            'employee_id' => (int)$row['employee_id'],
            'emp_id' => $row['emp_id'] ?? null,
            'employee_name' => $row['employee_name'] ?? null,
            'site_id' => $row['site_id'] !== null ? (int)$row['site_id'] : null,
            'site_name' => $row['site_name'] ?? null,
            'branch_code' => $row['branch_code'] ?? null,
            'attendance_date' => (string)$row['attendance_date'],
            'status' => (string)$row['status'],
            'check_in_time' => $row['check_in_time'],
            'check_out_time' => $row['check_out_time'],
            'check_in_lat' => isset($row['check_in_lat']) ? (float)$row['check_in_lat'] : null,
            'check_in_lng' => isset($row['check_in_lng']) ? (float)$row['check_in_lng'] : null,
            'check_in_distance' => isset($row['check_in_distance']) ? (float)$row['check_in_distance'] : null,
            'check_out_lat' => isset($row['check_out_lat']) ? (float)$row['check_out_lat'] : null,
            'check_out_lng' => isset($row['check_out_lng']) ? (float)$row['check_out_lng'] : null,
            'check_out_distance' => isset($row['check_out_distance']) ? (float)$row['check_out_distance'] : null,
            'working_minutes' => (int)($row['working_minutes'] ?? 0),
            'earned_salary_paise' => PaiseConverter::fromDecimalString((string)($row['earned_salary'] ?? '0')),
            'client_uuid' => $row['client_uuid'] ?? null,
            'captured_at' => $row['captured_at'] ?? null,
            'gps_accuracy_m' => isset($row['gps_accuracy_m']) ? (float)$row['gps_accuracy_m'] : null,
            'is_mock_location' => isset($row['is_mock_location']) && (int)$row['is_mock_location'] === 1,
            'device_id' => $row['device_id'] ?? null,
            'app_version' => $row['app_version'] ?? null,
            'source' => $row['source'] ?? null,
            'geofence_skipped' => isset($row['geofence_skipped']) && (int)$row['geofence_skipped'] === 1,
            'review_flags' => $flags,
            'review_reason' => $row['review_reason'] ?? null,
            'reviewed_by' => isset($row['reviewed_by']) ? (int)$row['reviewed_by'] : null,
            'reviewed_at' => $row['reviewed_at'] ?? null,
        ];
    }
}
