<?php

declare(strict_types=1);

namespace Tests;

use App\Auth\AuthService;
use App\Auth\TokenService;
use App\Http\Request;
use App\Http\V1Application;
use PDO;
use PHPUnit\Framework\TestCase;
use Tests\Support\TestV1Database;

/**
 * Authorization & IDOR Test Matrix:
 * Employee A must never read or modify Employee B's attendance, salary, expenses, forms, or locations,
 * nor invoke admin-only / superadmin-only endpoints.
 */
final class IdorPolicyMatrixTest extends TestCase
{
    private const SECRET = 'phase1-idor-matrix-secret-at-least-32-chars!!';

    private PDO $pdo;
    private V1Application $app;
    private string $tokenEmpA;
    private string $tokenEmpB;
    private string $tokenAdmin;
    private string $tokenSuperAdmin;

    private int $empAId = 1;
    private int $empBId = 2;
    private int $expBId;
    private int $formAId;
    private int $formBId;
    private int $formAdminId;

    protected function setUp(): void
    {
        $this->pdo = TestV1Database::createSqliteSchema();
        $tokens = new TokenService(self::SECRET);
        $this->app = new V1Application($this->pdo, new AuthService($this->pdo, $tokens), false);

        // Seed Employee A (id=1), Employee B (id=2)
        $this->pdo->exec("INSERT INTO employees (id, emp_id, name, email, daily_salary, status, is_active) VALUES
            (1, 'E-A', 'Employee A', 'a@crons.test', 700.00, 'ACTIVE', 1),
            (2, 'E-B', 'Employee B', 'b@crons.test', 950.00, 'ACTIVE', 1)");

        // Seed Admin (id=1, standard) and SuperAdmin (id=2)
        $this->pdo->exec("INSERT INTO admin_users (id, username, password_hash, is_super_admin, is_active, must_change_password) VALUES
            (1, 'stdadmin', '!unused!', 0, 1, 0),
            (2, 'supadmin', '!unused!', 1, 1, 0)");

        // Seed device_sessions & admin_sessions bound to Bearer tokens
        $expUtc = gmdate('Y-m-d H:i:s', time() + 86400);
        $this->pdo->prepare("INSERT INTO device_sessions (id, principal_type, principal_id, platform, device_id, token_family_id, refresh_token_hash, refresh_expires_at) VALUES
            (101, 'employee', 1, 'mobile', 'dev-a', 'fam-a', ?, ?),
            (102, 'employee', 2, 'mobile', 'dev-b', 'fam-b', ?, ?),
            (103, 'admin', 1, 'mobile', 'dev-adm', 'fam-adm', ?, ?),
            (104, 'admin', 2, 'mobile', 'dev-sup', 'fam-sup', ?, ?)")
            ->execute([
                hash('sha256', 'rA'), $expUtc,
                hash('sha256', 'rB'), $expUtc,
                hash('sha256', 'rAdm'), $expUtc,
                hash('sha256', 'rSup'), $expUtc,
            ]);
        $this->pdo->prepare("INSERT INTO admin_sessions (admin_id, platform, session_token_hash, expires_at) VALUES
            (1, 'mobile', ?, ?),
            (2, 'mobile', ?, ?)")
            ->execute([hash('sha256', 'rAdm'), $expUtc, hash('sha256', 'rSup'), $expUtc]);

        $this->tokenEmpA = $tokens->issueAccessToken(101, 'employee', 1, false)['token'];
        $this->tokenEmpB = $tokens->issueAccessToken(102, 'employee', 2, false)['token'];
        $this->tokenAdmin = $tokens->issueAccessToken(103, 'admin', 1, false)['token'];
        $this->tokenSuperAdmin = $tokens->issueAccessToken(104, 'admin', 2, true)['token'];

        // Seed attendance + location coords for A and B
        $monthDate = gmdate('Y-m') . '-05';
        $this->pdo->exec("INSERT INTO attendance (employee_id, attendance_date, status, check_in_time, check_in_lat, check_in_lng, check_in_acc, earned_salary) VALUES
            (1, '{$monthDate}', 'PRESENT', '{$monthDate} 09:00:00', 28.6139, 77.2090, 12.0, 700.00),
            (2, '{$monthDate}', 'PRESENT', '{$monthDate} 09:05:00', 19.0760, 72.8777, 15.0, 950.00)");

        // Seed expenses for A and B
        $this->pdo->exec("INSERT INTO expenses (id, emp_id, category, amount, description, expense_date, status) VALUES
            (10, 1, 'Travel', 150.00, 'Auto A', '{$monthDate}', 'PENDING'),
            (20, 2, 'Fuel', 500.00, 'Fuel B', '{$monthDate}', 'PENDING')");
        $this->expBId = 20;

        // Seed security forms owned by A, B, and Admin (null)
        $this->pdo->exec("INSERT INTO security_forms (id, employee_id, uuid, branch_code, state) VALUES
            (31, 1, 'uuid-a', 'BR-A', 'Delhi'),
            (32, 2, 'uuid-b', 'BR-B', 'Maharashtra'),
            (33, NULL, 'uuid-adm', 'BR-ADM', 'Gujarat')");
        $this->formAId = 31;
        $this->formBId = 32;
        $this->formAdminId = 33;

        $this->pdo->exec("INSERT INTO invoices (invoice_no, invoice_date, total_amount, status) VALUES ('2026-2027-ABC', '{$monthDate}', 12000.00, 'PENDING')");
    }

    /**
     * @param array<string, mixed>|null $body
     * @param array<string, mixed> $query
     */
    private function callApi(?string $token, string $method, string $path, ?array $body = null, array $query = []): int
    {
        $headers = $token !== null ? ['authorization' => "Bearer {$token}"] : [];
        $res = $this->app->handle(new Request($method, $path, $query, $body, '', $headers, '127.0.0.1'));
        return $res->statusCode;
    }

    public function testEmployeeACannotAccessEmployeeBResourcesAcrossIdorMatrix(): void
    {
        // Unauthenticated denied everywhere (401)
        $this->assertSame(401, $this->callApi(null, 'GET', '/me'));
        $this->assertSame(401, $this->callApi(null, 'GET', "/employees/{$this->empBId}/salary"));
        $this->assertSame(401, $this->callApi(null, 'GET', '/security-forms'));

        // Profile
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empAId}"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empBId}"));
        $this->assertSame(403, $this->callApi($this->tokenEmpB, 'GET', "/employees/{$this->empAId}"));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', "/employees/{$this->empBId}"));

        // Attendance
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empAId}/attendance"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empBId}/attendance"));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', "/employees/{$this->empBId}/attendance"));

        // Salary
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empAId}/salary"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empBId}/salary"));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', "/employees/{$this->empBId}/salary"));

        // Expenses (view single, list by employee, list all, update status)
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empAId}/expenses"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empBId}/expenses"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/me/expenses/{$this->expBId}"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/expenses'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'PUT', "/expenses/{$this->expBId}/status", ['status' => 'APPROVED']));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', '/expenses'));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'PUT', "/expenses/{$this->expBId}/status", ['status' => 'APPROVED']));

        // Locations, Live Overview, Trail & Location Settings (IDOR + Role Checks)
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empAId}/locations"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empBId}/locations"));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', "/employees/{$this->empBId}/locations"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/admin/locations/live'));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', '/admin/locations/live'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/admin/employees/{$this->empAId}/trail"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/admin/employees/{$this->empBId}/trail"));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', "/admin/employees/{$this->empBId}/trail"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/admin/settings/locations'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'PUT', '/admin/sites/1/verify-location', ['latitude' => 28.6, 'longitude' => 77.2]));
        $this->assertSame(403, $this->callApi($this->tokenAdmin, 'POST', '/me/location/batch', ['points' => []]));
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', '/routing/route', null, ['from' => '28.6139,77.2090', 'to' => '28.6315,77.2167']));
        $this->assertSame(401, $this->callApi(null, 'GET', '/routing/route', null, ['from' => '28.6139,77.2090', 'to' => '28.6315,77.2167']));

        // Security Forms (Employee A reads/edits own form, gets 403 on B's form & Admin's form)
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', "/security-forms/{$this->formAId}"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/security-forms/{$this->formBId}"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'PUT', "/security-forms/{$this->formBId}", ['branch_code' => 'HACKED']));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'DELETE', "/security-forms/{$this->formBId}"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/security-forms/{$this->formAdminId}"));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', "/security-forms/{$this->formBId}"));

        // Invoices (Admin only)
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/invoices'));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', '/invoices'));

        // Super Admin endpoints (Standard Admin & Employee must get 403)
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/admin/admins'));
        $this->assertSame(403, $this->callApi($this->tokenAdmin, 'GET', '/admin/admins'));
        $this->assertSame(403, $this->callApi($this->tokenAdmin, 'PUT', '/admin/employees/2/toggle', ['is_active' => false]));
        $this->assertSame(200, $this->callApi($this->tokenSuperAdmin, 'GET', '/admin/admins'));

        // Verify Employee A's GET /security-forms returns ONLY formA (zero leakage of B or Admin forms)
        $formsList = $this->app->handle(new Request('GET', '/security-forms', [], null, '', [
            'authorization' => "Bearer {$this->tokenEmpA}",
        ], '127.0.0.1'));
        $this->assertSame(200, $formsList->statusCode);
        $ids = array_column($formsList->payload['data'], 'id');
        $this->assertSame([$this->formAId], $ids);

        // Phase 2-5 Extended Endpoints: Dashboard, Payroll, Payslip PDF, Attendance Admin, Sites & Teams
        $ym = gmdate('Y-m');
        $this->assertSame(401, $this->callApi(null, 'GET', '/admin/dashboard/overview'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/admin/dashboard/overview'));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', '/admin/dashboard/overview'));

        // Payroll summary, settings, adjustments, lock/unlock & CSV/XLSX export
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/payroll/summary', null, ['month' => $ym]));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/payroll/settings'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/payroll/export', null, ['month' => $ym, 'format' => 'csv']));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'POST', '/payroll/adjustments', ['employee_id' => 1, 'year_month' => $ym, 'amount_paise' => 5000, 'reason' => 'Self bonus hack']));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'POST', "/employees/{$this->empAId}/salary-history", ['daily_paise' => 999900, 'effective_from' => "{$ym}-01", 'reason' => 'Hack']));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', '/payroll/summary', null, ['month' => $ym]));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', '/payroll/export', null, ['month' => $ym, 'format' => 'csv']));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'POST', "/payroll/periods/{$ym}/lock", ['reason' => 'Emp lock hack']));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'POST', "/payroll/periods/{$ym}/lock", ['reason' => 'Close period before unlock test']));
        $this->assertSame(403, $this->callApi($this->tokenAdmin, 'POST', "/payroll/periods/{$ym}/unlock", ['reason' => 'Std admin must not unlock']));
        $this->assertSame(200, $this->callApi($this->tokenSuperAdmin, 'POST', "/payroll/periods/{$ym}/unlock", ['reason' => 'Super admin unlock policy check']));

        // Payslip PDF & Salary History (Emp A own allowed, Emp B denied for A, Admin allowed)
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empAId}/salary-history"));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empBId}/salary-history"));
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empAId}/payslip.pdf", null, ['month' => $ym]));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', "/employees/{$this->empBId}/payslip.pdf", null, ['month' => $ym]));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', "/employees/{$this->empBId}/payslip.pdf", null, ['month' => $ym]));

        // Attendance Admin Review Queue, Override & Device Approval
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/admin/attendance/list'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/admin/attendance/review-queue'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'PUT', '/admin/attendance/status', ['employee_id' => 1, 'date' => "{$ym}-05", 'status' => 'PRESENT', 'reason' => 'Self mark']));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'POST', "/admin/employees/{$this->empAId}/approve-device", ['reason' => 'Self approve']));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', '/admin/attendance/review-queue'));

        // Sites Admin & Teams Isolation (Employees blocked from Admin endpoints; Admins blocked from /me/sites)
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/admin/sites'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'POST', '/admin/sites/bulk-assign', ['target_type' => 'employee', 'employee_id' => 1, 'mode' => 'ASSIGN_IF_FREE', 'site_ids' => [1]]));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/admin/settings/site-picking'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'GET', '/teams'));
        $this->assertSame(403, $this->callApi($this->tokenEmpA, 'POST', '/teams', ['name' => 'Rogue Team']));
        $this->assertSame(403, $this->callApi($this->tokenAdmin, 'GET', '/me/sites'));
        $this->assertSame(200, $this->callApi($this->tokenEmpA, 'GET', '/me/sites'));
        $this->assertSame(200, $this->callApi($this->tokenAdmin, 'GET', '/teams'));

        // Super Admin Creation & Toggle Guard
        $this->assertSame(403, $this->callApi($this->tokenAdmin, 'POST', '/admin/admins', ['username' => 'rogue_adm']));
        $this->assertSame(403, $this->callApi($this->tokenAdmin, 'PUT', '/admin/admins/1/toggle', ['is_active' => false]));
        $this->assertSame(201, $this->callApi($this->tokenSuperAdmin, 'POST', '/admin/admins', ['username' => 'audited_adm']));
    }
}
