<?php

declare(strict_types=1);

namespace App\Repositories;

use PDO;

/**
 * Prepared-statement aggregate queries backing the executive single-screen dashboard overview.
 */
final class DashboardRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function countActiveEmployees(): int
    {
        return $this->queryInt(
            "SELECT COUNT(*) FROM employees WHERE status = 'ACTIVE' AND COALESCE(is_active, 1) = 1"
        );
    }

    public function countPendingExpenses(): int
    {
        return $this->queryInt("SELECT COUNT(*) FROM expenses WHERE status = 'PENDING'");
    }

    public function countUnverifiedSites(): int
    {
        return $this->queryInt(
            "SELECT COUNT(*) FROM sites WHERE status = 'ACTIVE' AND COALESCE(location_status, 'UNVERIFIED') != 'VERIFIED'"
        );
    }

    public function countUnassignedSites(): int
    {
        return $this->queryInt(
            "SELECT COUNT(*)
             FROM sites s
             LEFT JOIN employee_sites es ON es.site_id = s.id AND es.released_at IS NULL
             WHERE s.status = 'ACTIVE' AND es.id IS NULL"
        );
    }

    public function countPendingReviewAttendance(): int
    {
        return $this->queryInt(
            "SELECT COUNT(*) FROM attendance WHERE status = 'PENDING_REVIEW'"
        );
    }

    private function queryInt(string $sql): int
    {
        $stmt = $this->pdo->query($sql);
        if ($stmt === false) {
            return 0;
        }
        return (int)$stmt->fetchColumn();
    }

    /**
     * Today's live attendance stream ordered with checked-in OPEN/WORKING and PENDING_REVIEW first.
     *
     * @return list<array<string, mixed>>
     */
    public function listTodayAttendanceRows(string $todayIst): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT a.id, a.employee_id, e.emp_id, e.name AS employee_name,
                    a.site_id, s.name AS site_name, s.code AS site_code,
                    a.status, a.check_in_time, a.check_out_time, a.working_minutes,
                    a.gps_accuracy_m, a.is_mock_location, a.review_flags
             FROM attendance a
             JOIN employees e ON e.id = a.employee_id
             LEFT JOIN sites s ON s.id = a.site_id
             WHERE a.attendance_date = ?
             ORDER BY
                CASE a.status
                    WHEN 'PENDING_REVIEW' THEN 0
                    WHEN 'OPEN' THEN 1
                    WHEN 'WORKING' THEN 2
                    ELSE 3
                END ASC,
                a.check_in_time DESC,
                a.id DESC"
        );
        $stmt->execute([$todayIst]);

        $rows = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $flagsRaw = trim((string)($row['review_flags'] ?? ''));
            $flags = $flagsRaw !== '' ? array_values(array_filter(array_map('trim', explode(',', $flagsRaw)))) : [];
            $rows[] = [
                'id' => (int)$row['id'],
                'employee_id' => (int)$row['employee_id'],
                'emp_id' => (string)$row['emp_id'],
                'employee_name' => (string)$row['employee_name'],
                'site_id' => $row['site_id'] !== null ? (int)$row['site_id'] : null,
                'site_name' => $row['site_name'] !== null ? (string)$row['site_name'] : null,
                'site_code' => $row['site_code'] !== null ? (string)$row['site_code'] : null,
                'status' => strtoupper((string)$row['status']),
                'check_in_time' => $row['check_in_time'],
                'check_out_time' => $row['check_out_time'],
                'working_minutes' => (int)($row['working_minutes'] ?? 0),
                'gps_accuracy_m' => $row['gps_accuracy_m'] !== null ? (float)$row['gps_accuracy_m'] : null,
                'is_mock_location' => (int)($row['is_mock_location'] ?? 0) === 1,
                'review_flags' => $flags,
            ];
        }
        return $rows;
    }
}
