<?php

declare(strict_types=1);

namespace App\Repositories;

use App\Money\PaiseConverter;
use DateTimeImmutable;
use DateTimeZone;
use PDO;

/**
 * Prepared-statement PDO repository supporting v1 endpoints across MariaDB/MySQL and SQLite.
 */
final class WorkforceRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findEmployeeWithSites(int $employeeId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, emp_id, name, email, phone, state, city, role, designation,
                    COALESCE(can_self_pick_sites, 1) AS can_self_pick_sites, daily_salary, status,
                    COALESCE(is_active, 1) AS is_active, joined_on, exited_on, holiday_state_code,
                    bound_device_id, pending_device_id, site_id, team_id
             FROM employees WHERE id = ?'
        );
        $stmt->execute([$employeeId]);
        $emp = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$emp) {
            return null;
        }

        $maxStmt = $this->pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'max_active_sites_per_employee' LIMIT 1");
        $maxStmt->execute();
        $maxVal = $maxStmt->fetchColumn();
        $maxActiveSites = $maxVal !== false ? max(0, (int)$maxVal) : 0;

        $siteStmt = $this->pdo->prepare(
            'SELECT s.id, s.name, s.code, s.address, s.state, s.city, s.operational_status, s.status,
                    s.latitude, s.longitude, s.geofence_radius, COALESCE(s.location_status, \'UNVERIFIED\') AS location_status,
                    s.team_id, t.name AS team_name, es.created_at AS claimed_at
             FROM sites s
             JOIN employee_sites es ON es.site_id = s.id
             LEFT JOIN teams t ON t.id = s.team_id
             WHERE es.employee_id = ? AND es.released_at IS NULL
             ORDER BY s.name ASC'
        );
        $siteStmt->execute([$employeeId]);
        $sites = [];
        foreach ($siteStmt->fetchAll(PDO::FETCH_ASSOC) as $s) {
            $sites[] = [
                'id' => (int)$s['id'],
                'name' => (string)$s['name'],
                'code' => (string)$s['code'],
                'address' => $s['address'],
                'state' => $s['state'],
                'city' => $s['city'],
                'operational_status' => (string)($s['operational_status'] ?? 'N/A'),
                'status' => (string)($s['status'] ?? 'ACTIVE'),
                'latitude' => $s['latitude'] !== null ? (float)$s['latitude'] : null,
                'longitude' => $s['longitude'] !== null ? (float)$s['longitude'] : null,
                'geofence_radius' => $s['geofence_radius'] !== null ? (int)$s['geofence_radius'] : null,
                'location_status' => (string)($s['location_status'] ?? 'UNVERIFIED'),
                'team_id' => $s['team_id'] !== null ? (int)$s['team_id'] : null,
                'team_name' => $s['team_name'] !== null ? (string)$s['team_name'] : null,
                'claimed_by_id' => (int)$emp['id'],
                'claimed_by_name' => (string)$emp['name'],
                'claimed_at' => $s['claimed_at'] ?? null,
                'is_claimed_by_me' => true,
                'is_locked_for_me' => false,
                'lock_reason' => null,
            ];
        }

        return [
            'id' => (int)$emp['id'],
            'emp_id' => (string)$emp['emp_id'],
            'name' => (string)$emp['name'],
            'email' => $emp['email'],
            'phone' => $emp['phone'],
            'state' => $emp['state'],
            'city' => $emp['city'],
            'role' => (string)($emp['role'] ?? 'TECHNICIAN'),
            'designation' => $emp['designation'] ?: null,
            'can_self_pick_sites' => (int)$emp['can_self_pick_sites'] === 1,
            'max_active_sites' => $maxActiveSites,
            'daily_salary_paise' => PaiseConverter::fromDecimalString((string)$emp['daily_salary']),
            'status' => (string)$emp['status'],
            'is_active' => (int)$emp['is_active'] === 1,
            'joined_on' => $emp['joined_on'] ?: null,
            'exited_on' => $emp['exited_on'] ?: null,
            'holiday_state_code' => $emp['holiday_state_code'] ?: null,
            'bound_device_id' => $emp['bound_device_id'] ?: null,
            'pending_device_id' => $emp['pending_device_id'] ?: null,
            'site_id' => $emp['site_id'] !== null ? (int)$emp['site_id'] : null,
            'team_id' => $emp['team_id'] !== null ? (int)$emp['team_id'] : null,
            'sites' => $sites,
        ];
    }

    /**
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function listAttendanceByEmployee(int $employeeId, int $limit, int $offset): array
    {
        $cnt = $this->pdo->prepare('SELECT COUNT(*) FROM attendance WHERE employee_id = ?');
        $cnt->execute([$employeeId]);
        $total = (int)$cnt->fetchColumn();

        $stmt = $this->pdo->prepare(
            'SELECT a.*, e.emp_id, e.name AS employee_name, s.name AS site_name, s.code AS branch_code
             FROM attendance a
             LEFT JOIN employees e ON e.id = a.employee_id
             LEFT JOIN sites s ON s.id = a.site_id
             WHERE a.employee_id = ?
             ORDER BY a.attendance_date DESC, a.id DESC
             LIMIT ? OFFSET ?'
        );
        $stmt->bindValue(1, $employeeId, PDO::PARAM_INT);
        $stmt->bindValue(2, $limit, PDO::PARAM_INT);
        $stmt->bindValue(3, $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = AttendanceRepository::formatAttendanceRow($row);
        }

        return ['items' => $items, 'total' => $total];
    }

    /**
     * @return array<string, mixed>|null
     */
    public function getSalaryReport(int $employeeId, string $yearMonth): ?array
    {
        $empStmt = $this->pdo->prepare('SELECT id, name, daily_salary FROM employees WHERE id = ?');
        $empStmt->execute([$employeeId]);
        $emp = $empStmt->fetch(PDO::FETCH_ASSOC);
        if (!$emp) {
            return null;
        }

        $startDate = $yearMonth . '-01';
        $dt = new DateTimeImmutable($startDate, new DateTimeZone('Asia/Kolkata'));
        $endDate = $dt->format('Y-m-t');

        $attStmt = $this->pdo->prepare(
            'SELECT id, employee_id, site_id, attendance_date, status, check_in_time, check_out_time, working_minutes, earned_salary
             FROM attendance
             WHERE employee_id = ? AND attendance_date BETWEEN ? AND ?
             ORDER BY attendance_date ASC'
        );
        $attStmt->execute([$employeeId, $startDate, $endDate]);

        $dailyPaise = PaiseConverter::fromDecimalString((string)$emp['daily_salary']);
        $present = 0;
        $half = 0;
        $absent = 0;
        $totalPaise = 0;
        $records = [];

        foreach ($attStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $status = (string)$row['status'];
            if ($status === 'PRESENT' || $status === 'WORKING') {
                $present++;
                $totalPaise += $dailyPaise;
            } elseif ($status === 'HALF_DAY') {
                $half++;
                $totalPaise += 30000; // Matches current Rs 300 rule; Phase 2 moves to PayrollService
            } elseif ($status === 'ABSENT' || $status === 'REJECTED') {
                $absent++;
            }

            $records[] = [
                'id' => (int)$row['id'],
                'employee_id' => (int)$row['employee_id'],
                'site_id' => $row['site_id'] !== null ? (int)$row['site_id'] : null,
                'attendance_date' => (string)$row['attendance_date'],
                'status' => $status,
                'check_in_time' => $row['check_in_time'],
                'check_out_time' => $row['check_out_time'],
                'working_minutes' => (int)($row['working_minutes'] ?? 0),
                'earned_salary_paise' => PaiseConverter::fromDecimalString((string)($row['earned_salary'] ?? '0')),
            ];
        }

        return [
            'employee_id' => (int)$emp['id'],
            'employee_name' => (string)$emp['name'],
            'month' => $yearMonth,
            'present_days' => $present,
            'half_days' => $half,
            'absent_days' => $absent,
            'daily_salary_paise' => $dailyPaise,
            'total_salary_paise' => $totalPaise,
            'records' => $records,
        ];
    }

    /**
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function listExpenses(?int $employeeId, int $limit, int $offset, ?string $status = null): array
    {
        $where = [];
        $params = [];
        if ($employeeId !== null) {
            $where[] = 'ex.emp_id = ?';
            $params[] = $employeeId;
        }
        if ($status !== null && strtoupper($status) !== 'ALL' && trim($status) !== '') {
            $where[] = 'UPPER(ex.status) = ?';
            $params[] = strtoupper(trim($status));
        }

        $whereSql = $where !== [] ? 'WHERE ' . implode(' AND ', $where) : '';
        $cnt = $this->pdo->prepare("SELECT COUNT(*) FROM expenses ex {$whereSql}");
        $cnt->execute($params);
        $total = (int)$cnt->fetchColumn();

        $stmt = $this->pdo->prepare(
            "SELECT ex.id, ex.emp_id, ex.team_id, ex.state, ex.category, ex.amount, ex.description,
                    ex.bill_number, ex.expense_date, ex.status, ex.created_at,
                    e.name AS employee_name, e.emp_id AS emp_code
             FROM expenses ex
             LEFT JOIN employees e ON e.id = ex.emp_id
             {$whereSql}
             ORDER BY ex.created_at DESC, ex.id DESC
             LIMIT ? OFFSET ?"
        );
        $i = 1;
        foreach ($params as $p) {
            $stmt->bindValue($i++, $p);
        }
        $stmt->bindValue($i++, $limit, PDO::PARAM_INT);
        $stmt->bindValue($i++, $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = $this->mapExpense($row);
        }

        return ['items' => $items, 'total' => $total];
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findExpenseById(int $expenseId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT ex.id, ex.emp_id, ex.team_id, ex.state, ex.category, ex.amount, ex.description,
                    ex.bill_number, ex.expense_date, ex.status, ex.created_at,
                    e.name AS employee_name, e.emp_id AS emp_code
             FROM expenses ex
             LEFT JOIN employees e ON e.id = ex.emp_id
             WHERE ex.id = ?'
        );
        $stmt->execute([$expenseId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ? $this->mapExpense($row) : null;
    }

    /**
     * @return array<string, mixed>
     */
    public function createExpense(
        int $employeeId,
        string $category,
        int $amountPaise,
        string $description,
        string $expenseDate,
        ?string $billNumber = null
    ): array {
        $empStmt = $this->pdo->prepare('SELECT team_id, state FROM employees WHERE id = ?');
        $empStmt->execute([$employeeId]);
        $emp = $empStmt->fetch(PDO::FETCH_ASSOC) ?: [];

        $amountDecimal = PaiseConverter::toDecimalString($amountPaise);
        $now = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
        $cleanBill = ($billNumber !== null && trim($billNumber) !== '') ? trim($billNumber) : null;

        $ins = $this->pdo->prepare(
            "INSERT INTO expenses (emp_id, team_id, state, category, amount, description, bill_number, receipt_photo, expense_date, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, 'PENDING', ?)"
        );
        $ins->execute([
            $employeeId,
            $emp['team_id'] ?? null,
            $emp['state'] ?? null,
            $category,
            $amountDecimal,
            $description,
            $cleanBill,
            $expenseDate,
            $now,
        ]);

        return $this->findExpenseById((int)$this->pdo->lastInsertId()) ?? [];
    }

    public function updateExpenseStatus(int $expenseId, string $status): bool
    {
        $stmt = $this->pdo->prepare('UPDATE expenses SET status = ? WHERE id = ?');
        $stmt->execute([$status, $expenseId]);
        return $stmt->rowCount() > 0;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findEmployeeLatestLocation(int $employeeId): ?array
    {
        $empStmt = $this->pdo->prepare('SELECT id FROM employees WHERE id = ?');
        $empStmt->execute([$employeeId]);
        if (!$empStmt->fetchColumn()) {
            return null;
        }

        try {
            $ellStmt = $this->pdo->prepare(
                'SELECT lat, lng, accuracy_m, captured_at
                 FROM employee_last_location
                 WHERE employee_id = ?
                 LIMIT 1'
            );
            $ellStmt->execute([$employeeId]);
            $ellRow = $ellStmt->fetch(PDO::FETCH_ASSOC);
            if ($ellRow) {
                return [
                    'employee_id' => $employeeId,
                    'lat' => (float)$ellRow['lat'],
                    'lng' => (float)$ellRow['lng'],
                    'accuracy_m' => (float)$ellRow['accuracy_m'],
                    'last_known_at' => $ellRow['captured_at'],
                ];
            }
        } catch (\Throwable) {
            // Fall back safely to attendance history if Phase 4 table unavailable
        }

        $attStmt = $this->pdo->prepare(
            'SELECT check_in_lat, check_in_lng, check_in_acc, check_out_lat, check_out_lng, check_out_acc, COALESCE(check_out_time, check_in_time) AS last_ts
             FROM attendance
             WHERE employee_id = ?
             ORDER BY attendance_date DESC, id DESC
             LIMIT 1'
        );
        $attStmt->execute([$employeeId]);
        $row = $attStmt->fetch(PDO::FETCH_ASSOC);

        if (!$row) {
            return [
                'employee_id' => $employeeId,
                'lat' => null,
                'lng' => null,
                'accuracy_m' => null,
                'last_known_at' => null,
            ];
        }

        $lat = $row['check_out_lat'] ?? $row['check_in_lat'];
        $lng = $row['check_out_lng'] ?? $row['check_in_lng'];
        $acc = $row['check_out_acc'] ?? $row['check_in_acc'];

        return [
            'employee_id' => $employeeId,
            'lat' => $lat !== null ? (float)$lat : null,
            'lng' => $lng !== null ? (float)$lng : null,
            'accuracy_m' => $acc !== null ? (float)$acc : null,
            'last_known_at' => $row['last_ts'],
        ];
    }

    /**
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function listSecurityForms(?int $employeeId, int $limit, int $offset): array
    {
        if ($employeeId !== null) {
            $cnt = $this->pdo->prepare('SELECT COUNT(*) FROM security_forms WHERE employee_id = ?');
            $cnt->execute([$employeeId]);
            $total = (int)$cnt->fetchColumn();

            $stmt = $this->pdo->prepare(
                'SELECT id, employee_id, uuid, branch_code, address, state, section_configs, created_at
                 FROM security_forms WHERE employee_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?'
            );
            $stmt->bindValue(1, $employeeId, PDO::PARAM_INT);
            $stmt->bindValue(2, $limit, PDO::PARAM_INT);
            $stmt->bindValue(3, $offset, PDO::PARAM_INT);
            $stmt->execute();
        } else {
            $countStmt = $this->pdo->query('SELECT COUNT(*) FROM security_forms');
            $total = $countStmt !== false ? (int)$countStmt->fetchColumn() : 0;
            $stmt = $this->pdo->prepare(
                'SELECT id, employee_id, uuid, branch_code, address, state, section_configs, created_at
                 FROM security_forms ORDER BY created_at DESC LIMIT ? OFFSET ?'
            );
            $stmt->bindValue(1, $limit, PDO::PARAM_INT);
            $stmt->bindValue(2, $offset, PDO::PARAM_INT);
            $stmt->execute();
        }

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = $this->mapSecurityForm($row);
        }
        return ['items' => $items, 'total' => $total];
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findSecurityFormById(int $formId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, employee_id, uuid, branch_code, address, state, section_configs, created_at
             FROM security_forms WHERE id = ?'
        );
        $stmt->execute([$formId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ? $this->mapSecurityForm($row) : null;
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function createSecurityForm(?int $ownerEmployeeId, string $uuid, array $data): array
    {
        $now = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
        $stmt = $this->pdo->prepare(
            'INSERT INTO security_forms (employee_id, uuid, branch_code, address, state, section_configs, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $ownerEmployeeId,
            $uuid,
            $data['branch_code'],
            $data['address'] ?? null,
            $data['state'] ?? null,
            json_encode($data['section_configs'] ?? new \stdClass()),
            $now,
        ]);
        $formId = (int)$this->pdo->lastInsertId();
        $this->replaceSecurityFormItems($formId, $data);
        return $this->findSecurityFormById($formId) ?? [];
    }

    /**
     * @param array<string, mixed> $data
     */
    public function updateSecurityForm(int $formId, array $data): void
    {
        $this->pdo->prepare(
            'UPDATE security_forms SET branch_code = ?, address = ?, state = ?, section_configs = ? WHERE id = ?'
        )->execute([
            $data['branch_code'],
            $data['address'] ?? null,
            $data['state'] ?? null,
            json_encode($data['section_configs'] ?? new \stdClass()),
            $formId,
        ]);
        $this->replaceSecurityFormItems($formId, $data);
    }

    public function deleteSecurityForm(int $formId): void
    {
        $this->pdo->prepare('DELETE FROM security_forms WHERE id = ?')->execute([$formId]);
    }

    /**
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function listInvoices(int $limit, int $offset): array
    {
        $countStmt = $this->pdo->query('SELECT COUNT(*) FROM invoices');
        $total = $countStmt !== false ? (int)$countStmt->fetchColumn() : 0;
        $stmt = $this->pdo->prepare(
            'SELECT i.id, i.invoice_no, i.invoice_date, c.name AS client_name, i.site_id, i.total_amount, i.status
             FROM invoices i
             LEFT JOIN clients c ON c.id = i.client_id
             ORDER BY i.created_at DESC
             LIMIT ? OFFSET ?'
        );
        $stmt->bindValue(1, $limit, PDO::PARAM_INT);
        $stmt->bindValue(2, $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = [
                'id' => (int)$row['id'],
                'invoice_no' => (string)$row['invoice_no'],
                'invoice_date' => (string)$row['invoice_date'],
                'client_name' => $row['client_name'],
                'site_id' => $row['site_id'],
                'total_amount_paise' => PaiseConverter::fromDecimalString((string)$row['total_amount']),
                'status' => (string)$row['status'],
            ];
        }

        return ['items' => $items, 'total' => $total];
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listAdmins(): array
    {
        $stmt = $this->pdo->query(
            'SELECT id, username, is_super_admin, is_active, COALESCE(must_change_password, 0) AS must_change_password, created_at
             FROM admin_users ORDER BY id ASC'
        );
        $items = [];
        if ($stmt !== false) {
            foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
                $items[] = [
                    'id' => (int)$row['id'],
                    'username' => (string)$row['username'],
                    'is_super_admin' => (int)$row['is_super_admin'] === 1,
                    'is_active' => (int)$row['is_active'] === 1,
                    'must_change_password' => (int)$row['must_change_password'] === 1,
                    'created_at' => $row['created_at'],
                ];
            }
        }
        return $items;
    }

    /**
     * @param array<string, mixed> $data
     */
    private function replaceSecurityFormItems(int $formId, array $data): void
    {
        $this->pdo->prepare('DELETE FROM security_form_items WHERE form_id = ?')->execute([$formId]);
        $ins = $this->pdo->prepare(
            'INSERT INTO security_form_items (form_id, item_type, section_name, equipment_id, quantity) VALUES (?, ?, ?, ?, ?)'
        );

        foreach (($data['sections'] ?? []) as $section => $items) {
            if (!is_array($items)) {
                continue;
            }
            foreach ($items as $item) {
                $qty = (int)($item['quantity'] ?? 0);
                if ($qty > 0) {
                    $ins->execute([$formId, 'SECTION', (string)$section, (int)$item['equipment_id'], $qty]);
                }
            }
        }
        foreach (['requirements' => 'REQUIREMENT', 'installations' => 'INSTALLATION'] as $key => $type) {
            foreach (($data[$key] ?? []) as $item) {
                $qty = (int)($item['quantity'] ?? 0);
                if ($qty > 0) {
                    $ins->execute([$formId, $type, null, (int)$item['equipment_id'], $qty]);
                }
            }
        }
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function mapExpense(array $row): array
    {
        return [
            'id' => (int)$row['id'],
            'emp_id' => (int)$row['emp_id'],
            'team_id' => $row['team_id'] !== null ? (int)$row['team_id'] : null,
            'state' => $row['state'],
            'category' => (string)$row['category'],
            'amount_paise' => PaiseConverter::fromDecimalString((string)$row['amount']),
            'description' => $row['description'],
            'bill_number' => $row['bill_number'] ?? null,
            'employee_name' => $row['employee_name'] ?? null,
            'emp_code' => $row['emp_code'] ?? null,
            'expense_date' => (string)$row['expense_date'],
            'status' => (string)$row['status'],
            'created_at' => $row['created_at'],
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function mapSecurityForm(array $row): array
    {
        $configs = json_decode((string)($row['section_configs'] ?? '{}'), true);
        if (!is_array($configs)) {
            $configs = [];
        }
        return [
            'id' => (int)$row['id'],
            'employee_id' => $row['employee_id'] !== null ? (int)$row['employee_id'] : null,
            'uuid' => $row['uuid'],
            'branch_code' => (string)$row['branch_code'],
            'address' => $row['address'],
            'state' => $row['state'],
            'section_configs' => $configs,
            'created_at' => $row['created_at'],
        ];
    }
}
