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

final class Phase5DashboardAndExportsTest extends TestCase
{
    private const SECRET = 'phase5-dashboard-exports-secret-at-least-32!';

    private PDO $pdo;
    private V1Application $app;
    private string $adminToken;
    private string $empAToken;
    private string $empBToken;
    private int $empAId;
    private int $empBId;

    protected function setUp(): void
    {
        $this->pdo = TestV1Database::createSqliteSchema();
        $tokens = new TokenService(self::SECRET);
        $this->app = new V1Application($this->pdo, new AuthService($this->pdo, $tokens), false);

        $this->pdo->exec("INSERT INTO admin_users (id, username, password_hash, is_super_admin, is_active, must_change_password) VALUES (1, 'adm_p5', 'h', 1, 1, 0)");
        $this->pdo->exec("INSERT INTO employees (id, emp_id, name, email, daily_salary, status, is_active, joined_on, state, holiday_state_code) VALUES
            (1, 'E-501', 'Karan Mehta', 'karan@crons.test', '800.00', 'ACTIVE', 1, '2026-10-01', 'Delhi', 'Delhi'),
            (2, 'E-502', 'Meera Nair', 'meera@crons.test', '700.00', 'ACTIVE', 1, '2026-10-01', 'Kerala', 'Kerala')");
        $this->empAId = 1;
        $this->empBId = 2;

        $this->pdo->exec("INSERT INTO employee_salary_history (employee_id, daily_paise, effective_from) VALUES (1, 80000, '2026-10-01'), (2, 70000, '2026-10-01')");

        $expUtc = gmdate('Y-m-d H:i:s', time() + 86400);
        $this->pdo->prepare("INSERT INTO device_sessions (id, principal_type, principal_id, platform, device_id, token_family_id, refresh_token_hash, refresh_expires_at) VALUES
            (301, 'admin', 1, 'mobile', 'dev-a', 'fam-a', ?, ?),
            (302, 'employee', 1, 'mobile', 'dev-e1', 'fam-e1', ?, ?),
            (303, 'employee', 2, 'mobile', 'dev-e2', 'fam-e2', ?, ?)")
            ->execute([hash('sha256', 'ra'), $expUtc, hash('sha256', 're1'), $expUtc, hash('sha256', 're2'), $expUtc]);
        $this->pdo->prepare("INSERT INTO admin_sessions (admin_id, platform, session_token_hash, expires_at) VALUES (1, 'mobile', ?, ?)")
            ->execute([hash('sha256', 'ra'), $expUtc]);

        $this->adminToken = $tokens->issueAccessToken(301, 'admin', 1, true)['token'];
        $this->empAToken = $tokens->issueAccessToken(302, 'employee', 1, false)['token'];
        $this->empBToken = $tokens->issueAccessToken(303, 'employee', 2, false)['token'];

        $todayIst = (new \DateTimeImmutable('now', new \DateTimeZone('Asia/Kolkata')))->format('Y-m-d');
        $this->pdo->exec("INSERT INTO sites (id, name, code, state, status, location_status) VALUES
            (1, 'Unverified Branch', 'UV-1', 'Delhi', 'ACTIVE', 'UNVERIFIED'),
            (2, 'Verified Assigned', 'VA-1', 'Delhi', 'ACTIVE', 'VERIFIED')");
        $this->pdo->exec("INSERT INTO employee_sites (employee_id, site_id) VALUES (1, 2)");
        $this->pdo->exec("INSERT INTO attendance (employee_id, site_id, attendance_date, status, check_in_time) VALUES
            (1, 2, '{$todayIst}', 'OPEN', '2026-12-16 04:00:00'),
            (2, 1, '{$todayIst}', 'PENDING_REVIEW', '2026-12-16 04:15:00')");
        $this->pdo->exec("INSERT INTO expenses (emp_id, category, amount, description, bill_number, expense_date, status) VALUES
            (1, 'Fuel', 350.00, 'Scooter fuel', 'BILL-8891', '{$todayIst}', 'PENDING')");
    }

    public function testDashboardOverviewExportsPayslipPdfAndExpenseBillNumber(): void
    {
        // Employee denied dashboard overview (403)
        $empDeny = $this->app->handle(new Request('GET', '/admin/dashboard/overview', [], null, '', ['authorization' => "Bearer {$this->empAToken}"], '127.0.0.1'));
        $this->assertSame(403, $empDeny->statusCode);

        // Admin receives full server-computed dashboard metrics
        $dash = $this->app->handle(new Request('GET', '/admin/dashboard/overview', [], null, '', ['authorization' => "Bearer {$this->adminToken}"], '127.0.0.1'));
        $this->assertSame(200, $dash->statusCode);
        $this->assertSame(2, $dash->payload['active_employees']);
        $this->assertSame(1, $dash->payload['present_today']);
        $this->assertSame(1, $dash->payload['checked_in_now']);
        $this->assertSame(1, $dash->payload['needs_attention']['pending_review_attendance']);
        $this->assertSame(1, $dash->payload['needs_attention']['pending_expenses']);
        $this->assertSame(1, $dash->payload['needs_attention']['unverified_sites']);
        $this->assertSame(1, $dash->payload['needs_attention']['unassigned_sites']);
        $this->assertCount(2, $dash->payload['live_attendance']);

        $month = (new \DateTimeImmutable('now', new \DateTimeZone('Asia/Kolkata')))->format('Y-m');

        // CSV Export
        $csvRes = $this->app->handle(new Request('GET', '/payroll/export', ['month' => $month, 'format' => 'csv'], null, '', ['authorization' => "Bearer {$this->adminToken}"], '127.0.0.1'));
        $this->assertSame(200, $csvRes->statusCode);
        $this->assertTrue($csvRes->isRaw);
        $this->assertStringContainsString('Karan Mehta', (string)$csvRes->payload);

        // XLSX Export (valid Zip PK header from PhpSpreadsheet)
        $xlsxRes = $this->app->handle(new Request('GET', '/payroll/export', ['month' => $month, 'format' => 'xlsx'], null, '', ['authorization' => "Bearer {$this->adminToken}"], '127.0.0.1'));
        $this->assertSame(200, $xlsxRes->statusCode);
        $this->assertTrue($xlsxRes->isRaw);
        $this->assertStringStartsWith('PK', (string)$xlsxRes->payload);

        // Payslip PDF via Dompdf (Employee A self allowed, Employee B blocked 403, valid %PDF- header)
        $pdfSelf = $this->app->handle(new Request('GET', "/employees/{$this->empAId}/payslip.pdf", ['month' => $month], null, '', ['authorization' => "Bearer {$this->empAToken}"], '127.0.0.1'));
        $this->assertSame(200, $pdfSelf->statusCode);
        $this->assertTrue($pdfSelf->isRaw);
        $this->assertStringStartsWith('%PDF-', (string)$pdfSelf->payload);

        $pdfIdor = $this->app->handle(new Request('GET', "/employees/{$this->empAId}/payslip.pdf", ['month' => $month], null, '', ['authorization' => "Bearer {$this->empBToken}"], '127.0.0.1'));
        $this->assertSame(403, $pdfIdor->statusCode);

        // Employee creates expense with optional bill_number and NO image
        $expRes = $this->app->handle(new Request('POST', '/me/expenses', [], [
            'category' => 'Travel',
            'amount_paise' => 12500,
            'description' => 'Bus ticket',
            'bill_number' => 'BUS-42',
            'expense_date' => '2026-12-16',
        ], '', ['authorization' => "Bearer {$this->empAToken}"], '127.0.0.1'));
        $this->assertSame(201, $expRes->statusCode);
        $this->assertSame('BUS-42', $expRes->payload['bill_number']);

        // Admin filters PENDING expenses cleanly
        $pendingExp = $this->app->handle(new Request('GET', '/expenses', ['status' => 'PENDING'], null, '', ['authorization' => "Bearer {$this->adminToken}"], '127.0.0.1'));
        $this->assertSame(200, $pendingExp->statusCode);
        $this->assertSame(2, $pendingExp->payload['meta']['total']);
    }
}
