<?php

declare(strict_types=1);

namespace App\Repositories;

use App\Money\Money;
use App\Money\PaiseConverter;
use DateTimeImmutable;
use DateTimeZone;
use PDO;

/**
 * Prepared-statement PDO repository for payroll settings, salary history, adjustments,
 * periods, snapshots, and monthly attendance/expense data across MySQL and SQLite.
 */
final class PayrollRepository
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
     * @return array{
     *   half_day_rule: 'FLAT_PAISE'|'FACTOR_BP',
     *   half_day_flat_paise: int,
     *   half_day_factor_bp: int,
     *   weekly_off_paid: bool,
     *   holiday_paid: bool
     * }
     */
    public function getSettings(): array
    {
        $stmt = $this->pdo->query(
            'SELECT half_day_rule, half_day_flat_paise, half_day_factor_bp, weekly_off_paid, holiday_paid
             FROM payroll_settings WHERE id = 1'
        );
        $row = $stmt ? $stmt->fetch(PDO::FETCH_ASSOC) : false;

        if (!$row) {
            return [
                'half_day_rule' => 'FLAT_PAISE',
                'half_day_flat_paise' => 30000,
                'half_day_factor_bp' => 5000,
                'weekly_off_paid' => false,
                'holiday_paid' => true,
            ];
        }

        $rule = strtoupper((string)$row['half_day_rule']) === 'FACTOR_BP' ? 'FACTOR_BP' : 'FLAT_PAISE';

        return [
            'half_day_rule' => $rule,
            'half_day_flat_paise' => (int)$row['half_day_flat_paise'],
            'half_day_factor_bp' => (int)$row['half_day_factor_bp'],
            'weekly_off_paid' => (int)$row['weekly_off_paid'] === 1,
            'holiday_paid' => (int)$row['holiday_paid'] === 1,
        ];
    }

    /**
     * @param array{
     *   half_day_rule: string,
     *   half_day_flat_paise: int,
     *   half_day_factor_bp: int,
     *   weekly_off_paid: bool,
     *   holiday_paid: bool
     * } $settings
     */
    public function upsertSettings(array $settings, int $adminId): void
    {
        $now = self::utcNow();
        $existsStmt = $this->pdo->query('SELECT id FROM payroll_settings WHERE id = 1');
        $exists = $existsStmt && $existsStmt->fetchColumn() !== false;

        if ($exists) {
            $stmt = $this->pdo->prepare(
                'UPDATE payroll_settings
                 SET half_day_rule = ?, half_day_flat_paise = ?, half_day_factor_bp = ?, weekly_off_paid = ?, holiday_paid = ?, updated_by = ?, updated_at = ?
                 WHERE id = 1'
            );
            $stmt->execute([
                $settings['half_day_rule'],
                $settings['half_day_flat_paise'],
                $settings['half_day_factor_bp'],
                $settings['weekly_off_paid'] ? 1 : 0,
                $settings['holiday_paid'] ? 1 : 0,
                $adminId,
                $now,
            ]);
            return;
        }

        $stmt = $this->pdo->prepare(
            'INSERT INTO payroll_settings (id, half_day_rule, half_day_flat_paise, half_day_factor_bp, weekly_off_paid, holiday_paid, updated_by, updated_at)
             VALUES (1, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $settings['half_day_rule'],
            $settings['half_day_flat_paise'],
            $settings['half_day_factor_bp'],
            $settings['weekly_off_paid'] ? 1 : 0,
            $settings['holiday_paid'] ? 1 : 0,
            $adminId,
            $now,
        ]);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findPeriod(string $yearMonth): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT `year_month`, status, locked_at, locked_by, unlocked_at, unlocked_by, updated_at
             FROM payroll_periods WHERE `year_month` = ?'
        );
        $stmt->execute([$yearMonth]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function isPeriodLocked(string $yearMonth): bool
    {
        $period = $this->findPeriod($yearMonth);
        return $period !== null && strtoupper((string)$period['status']) === 'LOCKED';
    }

    public function markPeriodLocked(string $yearMonth, int $adminId, string $utcNow): void
    {
        $existing = $this->findPeriod($yearMonth);
        if ($existing) {
            $stmt = $this->pdo->prepare(
                'UPDATE payroll_periods SET status = ?, locked_at = ?, locked_by = ?, updated_at = ? WHERE `year_month` = ?'
            );
            $stmt->execute(['LOCKED', $utcNow, $adminId, $utcNow, $yearMonth]);
            return;
        }

        $stmt = $this->pdo->prepare(
            'INSERT INTO payroll_periods (`year_month`, status, locked_at, locked_by, updated_at) VALUES (?, ?, ?, ?, ?)'
        );
        $stmt->execute([$yearMonth, 'LOCKED', $utcNow, $adminId, $utcNow]);
    }

    public function markPeriodUnlocked(string $yearMonth, int $adminId, string $utcNow): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE payroll_periods SET status = ?, unlocked_at = ?, unlocked_by = ?, updated_at = ? WHERE `year_month` = ?'
        );
        $stmt->execute(['OPEN', $utcNow, $adminId, $utcNow, $yearMonth]);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findEmployeeRow(int $employeeId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, emp_id, name, email, state, city, holiday_state_code, daily_salary, joined_on, exited_on, status, COALESCE(is_active, 1) AS is_active, created_at
             FROM employees WHERE id = ?'
        );
        $stmt->execute([$employeeId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listEmployeesForPayroll(?string $stateFilter = null): array
    {
        if ($stateFilter !== null && trim($stateFilter) !== '') {
            $stmt = $this->pdo->prepare(
                'SELECT id, emp_id, name, email, state, city, holiday_state_code, daily_salary, joined_on, exited_on, status, COALESCE(is_active, 1) AS is_active, created_at
                 FROM employees
                 WHERE LOWER(COALESCE(holiday_state_code, state, \'\')) = LOWER(?)
                 ORDER BY id ASC'
            );
            $stmt->execute([trim($stateFilter)]);
        } else {
            $stmt = $this->pdo->query(
                'SELECT id, emp_id, name, email, state, city, holiday_state_code, daily_salary, joined_on, exited_on, status, COALESCE(is_active, 1) AS is_active, created_at
                 FROM employees
                 ORDER BY id ASC'
            );
        }

        return $stmt ? array_values($stmt->fetchAll(PDO::FETCH_ASSOC)) : [];
    }

    /**
     * @return list<array{id: int, employee_id: int, daily_paise: int, effective_from: string, reason: string|null, created_by: int|null, created_at: string}>
     */
    public function listSalaryHistoryDesc(int $employeeId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, employee_id, daily_paise, effective_from, created_by, created_at
             FROM employee_salary_history
             WHERE employee_id = ?
             ORDER BY effective_from DESC, id DESC'
        );
        $stmt->execute([$employeeId]);

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = [
                'id' => (int)$row['id'],
                'employee_id' => (int)$row['employee_id'],
                'daily_paise' => (int)$row['daily_paise'],
                'effective_from' => (string)$row['effective_from'],
                'reason' => null,
                'created_by' => $row['created_by'] !== null ? (int)$row['created_by'] : null,
                'created_at' => (string)$row['created_at'],
            ];
        }

        return $items;
    }

    /**
     * Return salary timeline sorted ascending by effective_from for O(days) calculation.
     *
     * @return list<array{effective_from: string, daily_paise: int}>
     */
    public function getSalaryTimelineAsc(int $employeeId, string $endDate): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT effective_from, daily_paise
             FROM employee_salary_history
             WHERE employee_id = ? AND effective_from <= ?
             ORDER BY effective_from ASC, id ASC'
        );
        $stmt->execute([$employeeId, $endDate]);

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = [
                'effective_from' => (string)$row['effective_from'],
                'daily_paise' => (int)$row['daily_paise'],
            ];
        }

        return $items;
    }

    /**
     * @return array{id: int, employee_id: int, daily_paise: int, effective_from: string, created_by: int|null, created_at: string}
     */
    public function upsertSalaryHistory(int $employeeId, int $dailyPaise, string $effectiveFrom, int $actorAdminId): array
    {
        $now = self::utcNow();
        $find = $this->pdo->prepare(
            'SELECT id FROM employee_salary_history WHERE employee_id = ? AND effective_from = ? LIMIT 1'
        );
        $find->execute([$employeeId, $effectiveFrom]);
        $existingId = $find->fetchColumn();

        if ($existingId !== false) {
            $upd = $this->pdo->prepare(
                'UPDATE employee_salary_history SET daily_paise = ?, created_by = ?, created_at = ? WHERE id = ?'
            );
            $upd->execute([$dailyPaise, $actorAdminId, $now, (int)$existingId]);
            $id = (int)$existingId;
        } else {
            $ins = $this->pdo->prepare(
                'INSERT INTO employee_salary_history (employee_id, daily_paise, effective_from, created_by, created_at)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $ins->execute([$employeeId, $dailyPaise, $effectiveFrom, $actorAdminId, $now]);
            $id = (int)$this->pdo->lastInsertId();
        }

        return [
            'id' => $id,
            'employee_id' => $employeeId,
            'daily_paise' => $dailyPaise,
            'effective_from' => $effectiveFrom,
            'created_by' => $actorAdminId,
            'created_at' => $now,
        ];
    }

    public function syncEmployeeDailySalaryFromLatestHistory(int $employeeId, string $asOfDateIst): int
    {
        $stmt = $this->pdo->prepare(
            'SELECT daily_paise FROM employee_salary_history
             WHERE employee_id = ? AND effective_from <= ?
             ORDER BY effective_from DESC, id DESC LIMIT 1'
        );
        $stmt->execute([$employeeId, $asOfDateIst]);
        $latest = $stmt->fetchColumn();
        if ($latest === false) {
            $emp = $this->findEmployeeRow($employeeId);
            return $emp ? PaiseConverter::fromDecimalString((string)$emp['daily_salary']) : 0;
        }

        $dailyPaise = (int)$latest;
        $upd = $this->pdo->prepare('UPDATE employees SET daily_salary = ? WHERE id = ?');
        $upd->execute([Money::ofPaise($dailyPaise)->toDecimalString(), $employeeId]);

        return $dailyPaise;
    }

    /**
     * @return list<array{id: int, employee_id: int, year_month: string, amount_paise: int, reason: string, created_by: int|null, created_by_name: string|null, created_at: string}>
     */
    public function listAdjustments(string $yearMonth, ?int $employeeId = null): array
    {
        if ($employeeId !== null) {
            $stmt = $this->pdo->prepare(
                'SELECT a.id, a.employee_id, a.period, a.amount_paise, a.reason, a.created_by, u.username AS created_by_name, a.created_at
                 FROM payroll_adjustments a
                 LEFT JOIN admin_users u ON u.id = a.created_by
                 WHERE a.period = ? AND a.employee_id = ?
                 ORDER BY a.id ASC'
            );
            $stmt->execute([$yearMonth, $employeeId]);
        } else {
            $stmt = $this->pdo->prepare(
                'SELECT a.id, a.employee_id, a.period, a.amount_paise, a.reason, a.created_by, u.username AS created_by_name, a.created_at
                 FROM payroll_adjustments a
                 LEFT JOIN admin_users u ON u.id = a.created_by
                 WHERE a.period = ?
                 ORDER BY a.id ASC'
            );
            $stmt->execute([$yearMonth]);
        }

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = [
                'id' => (int)$row['id'],
                'employee_id' => (int)$row['employee_id'],
                'year_month' => (string)$row['period'],
                'amount_paise' => (int)$row['amount_paise'],
                'reason' => (string)$row['reason'],
                'created_by' => $row['created_by'] !== null ? (int)$row['created_by'] : null,
                'created_by_name' => $row['created_by_name'] !== null ? (string)$row['created_by_name'] : null,
                'created_at' => (string)$row['created_at'],
            ];
        }

        return $items;
    }

    /**
     * @return array{id: int, employee_id: int, year_month: string, amount_paise: int, reason: string, created_by: int, created_by_name: string|null, created_at: string}
     */
    public function createAdjustment(int $employeeId, string $yearMonth, int $amountPaise, string $reason, int $actorAdminId): array
    {
        $now = self::utcNow();
        $stmt = $this->pdo->prepare(
            'INSERT INTO payroll_adjustments (employee_id, period, amount_paise, reason, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([$employeeId, $yearMonth, $amountPaise, $reason, $actorAdminId, $now]);
        $id = (int)$this->pdo->lastInsertId();

        $uStmt = $this->pdo->prepare('SELECT username FROM admin_users WHERE id = ?');
        $uStmt->execute([$actorAdminId]);
        $username = $uStmt->fetchColumn();

        return [
            'id' => $id,
            'employee_id' => $employeeId,
            'year_month' => $yearMonth,
            'amount_paise' => $amountPaise,
            'reason' => $reason,
            'created_by' => $actorAdminId,
            'created_by_name' => $username !== false ? (string)$username : null,
            'created_at' => $now,
        ];
    }

    public function countPendingReviewInMonth(string $startDate, string $endDate): int
    {
        $stmt = $this->pdo->prepare(
            "SELECT COUNT(*) FROM attendance WHERE attendance_date BETWEEN ? AND ? AND status = 'PENDING_REVIEW'"
        );
        $stmt->execute([$startDate, $endDate]);
        return (int)$stmt->fetchColumn();
    }

    /**
     * Return approved reimbursements summed in exact integer paise per employee (strictly separate from salary).
     *
     * @return array<int, int> employee_id => paise
     */
    public function getApprovedReimbursementsByEmployee(string $startDate, string $endDate, ?int $employeeId = null): array
    {
        if ($employeeId !== null) {
            $stmt = $this->pdo->prepare(
                "SELECT emp_id, amount FROM expenses WHERE emp_id = ? AND status = 'APPROVED' AND expense_date BETWEEN ? AND ?"
            );
            $stmt->execute([$employeeId, $startDate, $endDate]);
        } else {
            $stmt = $this->pdo->prepare(
                "SELECT emp_id, amount FROM expenses WHERE status = 'APPROVED' AND expense_date BETWEEN ? AND ?"
            );
            $stmt->execute([$startDate, $endDate]);
        }

        $totals = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $eid = (int)$row['emp_id'];
            $paise = PaiseConverter::fromDecimalString((string)$row['amount']);
            $totals[$eid] = ($totals[$eid] ?? 0) + $paise;
        }

        return $totals;
    }

    /**
     * Map attendance_date => record row for O(days) salary calculation.
     *
     * @return array<string, array<string, mixed>>
     */
    public function getAttendanceMapForMonth(int $employeeId, string $startDate, string $endDate): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT a.id, a.employee_id, e.emp_id, e.name AS employee_name, a.site_id, s.name AS site_name, s.code AS branch_code,
                    a.attendance_date, a.status, a.check_in_time, a.check_out_time, a.check_in_lat, a.check_in_lng,
                    a.check_in_distance, a.check_out_lat, a.check_out_lng, a.check_out_distance, a.working_minutes, a.earned_salary,
                    a.client_uuid, a.captured_at, a.gps_accuracy_m, a.is_mock_location, a.device_id, a.app_version, a.source,
                    a.geofence_skipped, a.review_flags, a.review_reason, a.reviewed_by, a.reviewed_at
             FROM attendance a
             LEFT JOIN employees e ON e.id = a.employee_id
             LEFT JOIN sites s ON s.id = a.site_id
             WHERE a.employee_id = ? AND a.attendance_date BETWEEN ? AND ?
             ORDER BY a.attendance_date ASC, a.id ASC'
        );
        $stmt->execute([$employeeId, $startDate, $endDate]);

        $map = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $map[(string)$row['attendance_date']] = $row;
        }

        return $map;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function findRunLinesMap(string $yearMonth): array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM payroll_run_lines WHERE `year_month` = ? ORDER BY employee_id ASC');
        $stmt->execute([$yearMonth]);

        $map = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $map[(int)$row['employee_id']] = $row;
        }

        return $map;
    }

    /**
     * @param array<string, mixed> $line
     */
    public function upsertRunLine(string $yearMonth, array $line): void
    {
        $now = self::utcNow();
        $find = $this->pdo->prepare(
            'SELECT id FROM payroll_run_lines WHERE `year_month` = ? AND employee_id = ? LIMIT 1'
        );
        $find->execute([$yearMonth, (int)$line['employee_id']]);
        $existingId = $find->fetchColumn();

        if ($existingId !== false) {
            $upd = $this->pdo->prepare(
                'UPDATE payroll_run_lines SET
                    employee_name = ?, holiday_state_code = ?, present_days = ?, half_days = ?, absent_days = ?,
                    holiday_days = ?, weekly_off_days = ?, pending_review_days = ?,
                    gross_paise = ?, adjustments_paise = ?, net_paise = ?, approved_reimbursements_paise = ?,
                    daily_breakdown_json = ?, rule_version_json = ?, created_at = ?
                 WHERE id = ?'
            );
            $upd->execute([
                $line['employee_name'],
                $line['holiday_state_code'],
                $line['present_days'],
                $line['half_days'],
                $line['absent_days'],
                $line['holiday_days'],
                $line['weekly_off_days'],
                $line['pending_review_days'],
                $line['gross_paise'],
                $line['adjustments_paise'],
                $line['net_paise'],
                $line['approved_reimbursements_paise'],
                $line['daily_breakdown_json'],
                $line['rule_version_json'],
                $now,
                (int)$existingId,
            ]);
            return;
        }

        $ins = $this->pdo->prepare(
            'INSERT INTO payroll_run_lines (
                `year_month`, employee_id, employee_name, holiday_state_code,
                present_days, half_days, absent_days, holiday_days, weekly_off_days, pending_review_days,
                gross_paise, adjustments_paise, net_paise, approved_reimbursements_paise,
                daily_breakdown_json, rule_version_json, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            $yearMonth,
            $line['employee_id'],
            $line['employee_name'],
            $line['holiday_state_code'],
            $line['present_days'],
            $line['half_days'],
            $line['absent_days'],
            $line['holiday_days'],
            $line['weekly_off_days'],
            $line['pending_review_days'],
            $line['gross_paise'],
            $line['adjustments_paise'],
            $line['net_paise'],
            $line['approved_reimbursements_paise'],
            $line['daily_breakdown_json'],
            $line['rule_version_json'],
            $now,
        ]);
    }
}
