<?php

declare(strict_types=1);

namespace App\Repositories;

use PDO;

/**
 * Prepared-statement PDO repository for teams, team leads, team pool sites, and member assignments.
 */
final class TeamRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listTeams(string $todayIst): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT t.id, t.name, t.lead_employee_id, lead_emp.name AS lead_employee_name,
                    t.state, t.site_id, t.created_at,
                    (SELECT COUNT(*) FROM employees m WHERE m.team_id = t.id) AS member_count,
                    (SELECT COUNT(*) FROM sites s WHERE s.team_id = t.id) AS site_count,
                    (SELECT COUNT(DISTINCT a.employee_id)
                     FROM attendance a
                     JOIN employees ae ON ae.id = a.employee_id
                     WHERE ae.team_id = t.id AND a.attendance_date = ?
                       AND a.status IN ('PRESENT', 'HALF_DAY', 'OPEN')) AS present_today
             FROM teams t
             LEFT JOIN employees lead_emp ON lead_emp.id = t.lead_employee_id
             ORDER BY t.name ASC, t.id ASC"
        );
        $stmt->execute([$todayIst]);

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = self::formatTeamSummary($row);
        }

        return $items;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findTeamSummary(int $teamId, string $todayIst): ?array
    {
        $stmt = $this->pdo->prepare(
            "SELECT t.id, t.name, t.lead_employee_id, lead_emp.name AS lead_employee_name,
                    t.state, t.site_id, t.created_at,
                    (SELECT COUNT(*) FROM employees m WHERE m.team_id = t.id) AS member_count,
                    (SELECT COUNT(*) FROM sites s WHERE s.team_id = t.id) AS site_count,
                    (SELECT COUNT(DISTINCT a.employee_id)
                     FROM attendance a
                     JOIN employees ae ON ae.id = a.employee_id
                     WHERE ae.team_id = t.id AND a.attendance_date = ?
                       AND a.status IN ('PRESENT', 'HALF_DAY', 'OPEN')) AS present_today
             FROM teams t
             LEFT JOIN employees lead_emp ON lead_emp.id = t.lead_employee_id
             WHERE t.id = ?
             LIMIT 1"
        );
        $stmt->execute([$todayIst, $teamId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ? self::formatTeamSummary($row) : null;
    }

    public function teamNameExists(string $name, ?int $excludeTeamId = null): bool
    {
        if ($excludeTeamId !== null) {
            $stmt = $this->pdo->prepare('SELECT id FROM teams WHERE LOWER(name) = LOWER(?) AND id != ? LIMIT 1');
            $stmt->execute([trim($name), $excludeTeamId]);
        } else {
            $stmt = $this->pdo->prepare('SELECT id FROM teams WHERE LOWER(name) = LOWER(?) LIMIT 1');
            $stmt->execute([trim($name)]);
        }
        return $stmt->fetchColumn() !== false;
    }

    public function employeeExists(int $employeeId): bool
    {
        $stmt = $this->pdo->prepare('SELECT id FROM employees WHERE id = ? LIMIT 1');
        $stmt->execute([$employeeId]);
        return $stmt->fetchColumn() !== false;
    }

    public function insertTeam(string $name, ?int $leadEmployeeId, ?string $state, ?int $siteId): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO teams (name, lead_employee_id, state, site_id) VALUES (?, ?, ?, ?)'
        );
        $stmt->execute([$name, $leadEmployeeId, $state, $siteId]);
        return (int)$this->pdo->lastInsertId();
    }

    public function updateTeam(int $teamId, string $name, ?int $leadEmployeeId, ?string $state, ?int $siteId): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE teams SET name = ?, lead_employee_id = ?, state = ?, site_id = ? WHERE id = ?'
        );
        $stmt->execute([$name, $leadEmployeeId, $state, $siteId, $teamId]);
    }

    public function clearTeamFromEmployeesAndSites(int $teamId): void
    {
        $this->pdo->prepare('UPDATE employees SET team_id = NULL WHERE team_id = ?')->execute([$teamId]);
        $this->pdo->prepare('UPDATE sites SET team_id = NULL WHERE team_id = ?')->execute([$teamId]);
    }

    public function deleteTeam(int $teamId): void
    {
        $this->pdo->prepare('DELETE FROM teams WHERE id = ?')->execute([$teamId]);
    }

    /**
     * @return list<int>
     */
    public function listMemberIds(int $teamId): array
    {
        $stmt = $this->pdo->prepare('SELECT id FROM employees WHERE team_id = ? ORDER BY id ASC');
        $stmt->execute([$teamId]);
        return array_values(array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN)));
    }

    /**
     * @param list<int> $employeeIds
     */
    public function assignMembersToTeam(int $teamId, array $employeeIds): void
    {
        if ($employeeIds === []) {
            return;
        }
        $ph = implode(',', array_fill(0, count($employeeIds), '?'));
        $stmt = $this->pdo->prepare("UPDATE employees SET team_id = ? WHERE id IN ({$ph})");
        $stmt->execute(array_merge([$teamId], $employeeIds));
    }

    /**
     * @param list<int> $employeeIds
     */
    public function removeMembersFromTeam(int $teamId, array $employeeIds): void
    {
        if ($employeeIds === []) {
            return;
        }
        $ph = implode(',', array_fill(0, count($employeeIds), '?'));
        $stmt = $this->pdo->prepare("UPDATE employees SET team_id = NULL WHERE team_id = ? AND id IN ({$ph})");
        $stmt->execute(array_merge([$teamId], $employeeIds));

        $clearLead = $this->pdo->prepare("UPDATE teams SET lead_employee_id = NULL WHERE id = ? AND lead_employee_id IN ({$ph})");
        $clearLead->execute(array_merge([$teamId], $employeeIds));
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listTeamMembers(int $teamId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, emp_id, name, email, phone, designation, state, status, COALESCE(can_self_pick_sites, 1) AS can_self_pick_sites
             FROM employees
             WHERE team_id = ?
             ORDER BY name ASC, id ASC'
        );
        $stmt->execute([$teamId]);

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = [
                'id' => (int)$row['id'],
                'emp_id' => (string)$row['emp_id'],
                'name' => (string)$row['name'],
                'email' => $row['email'],
                'phone' => $row['phone'],
                'designation' => $row['designation'] ?: null,
                'state' => $row['state'] ?: null,
                'status' => (string)$row['status'],
                'can_self_pick_sites' => (int)$row['can_self_pick_sites'] === 1,
            ];
        }

        return $items;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listTeamPoolSites(int $teamId): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT s.id, s.name, s.code, s.address, s.state, s.city, s.operational_status, s.status,
                    s.latitude, s.longitude, s.geofence_radius,
                    COALESCE(s.location_status, 'UNVERIFIED') AS location_status,
                    s.team_id, t.name AS team_name,
                    es.employee_id AS claimed_by_id, e.name AS claimed_by_name, es.created_at AS claimed_at
             FROM sites s
             LEFT JOIN teams t ON t.id = s.team_id
             LEFT JOIN employee_sites es ON es.site_id = s.id AND es.released_at IS NULL
             LEFT JOIN employees e ON e.id = es.employee_id
             WHERE s.team_id = ?
             ORDER BY s.name ASC, s.id ASC"
        );
        $stmt->execute([$teamId]);

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = SiteRepository::formatSiteRow($row, null, null, true);
        }

        return $items;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listTeamAttendanceForDate(int $teamId, string $dateIst): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT a.*, e.emp_id, e.name AS employee_name, s.name AS site_name, s.code AS branch_code
             FROM attendance a
             JOIN employees e ON e.id = a.employee_id
             LEFT JOIN sites s ON s.id = a.site_id
             WHERE e.team_id = ? AND a.attendance_date = ?
             ORDER BY a.check_in_time DESC, a.id DESC'
        );
        $stmt->execute([$teamId, $dateIst]);

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = AttendanceRepository::formatAttendanceRow($row);
        }

        return $items;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private static function formatTeamSummary(array $row): array
    {
        return [
            'id' => (int)$row['id'],
            'name' => (string)$row['name'],
            'lead_employee_id' => $row['lead_employee_id'] !== null ? (int)$row['lead_employee_id'] : null,
            'lead_employee_name' => $row['lead_employee_name'] !== null ? (string)$row['lead_employee_name'] : null,
            'state' => $row['state'] ?: null,
            'site_id' => $row['site_id'] !== null ? (int)$row['site_id'] : null,
            'member_count' => (int)($row['member_count'] ?? 0),
            'site_count' => (int)($row['site_count'] ?? 0),
            'present_today' => (int)($row['present_today'] ?? 0),
            'created_at' => $row['created_at'] ?? null,
        ];
    }
}
