<?php

declare(strict_types=1);

namespace Tests;

use App\Auth\SessionRepository;
use App\Http\ApiException;
use App\Http\Request;
use App\Http\V1Application;
use App\Repositories\AttendanceRepository;
use App\Repositories\HolidayRepository;
use App\Repositories\PayrollRepository;
use App\Services\AttendanceService;
use App\Services\HolidayService;
use App\Services\PayrollService;
use DateTimeImmutable;
use DateTimeZone;
use PDO;
use PHPUnit\Framework\TestCase;
use Tests\Support\TestV1Database;

final class PayrollServiceTest extends TestCase
{
    private PDO $pdo;
    private PayrollRepository $payRepo;
    private HolidayRepository $holRepo;
    private SessionRepository $auditRepo;
    private AttendanceRepository $attRepo;
    private PayrollService $payroll;
    private AttendanceService $attendance;
    private HolidayService $holidays;
    private int $superAdminId;
    private int $regularAdminId;
    private int $empId;

    protected function setUp(): void
    {
        $this->pdo = TestV1Database::createSqliteSchema();
        $this->payRepo = new PayrollRepository($this->pdo);
        $this->holRepo = new HolidayRepository($this->pdo);
        $this->auditRepo = new SessionRepository($this->pdo);
        $this->attRepo = new AttendanceRepository($this->pdo);
        $this->payroll = new PayrollService($this->payRepo, $this->holRepo, $this->auditRepo, $this->attRepo);
        $this->attendance = new AttendanceService($this->attRepo, $this->payRepo, $this->payroll, $this->auditRepo);
        $this->holidays = new HolidayService($this->holRepo, $this->auditRepo);

        $this->pdo->exec("INSERT INTO admin_users (username, password_hash, is_super_admin, is_active) VALUES ('super_admin', 'hash', 1, 1)");
        $this->superAdminId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO admin_users (username, password_hash, is_super_admin, is_active) VALUES ('ops_admin', 'hash', 0, 1)");
        $this->regularAdminId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO sites (name, code, latitude, longitude, geofence_radius, location_status, state, status) VALUES ('Delhi Branch', 'DEL-01', 28.6315, 77.2167, 150, 'VERIFIED', 'Delhi', 'ACTIVE')");
        $siteId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO employees (emp_id, name, email, daily_salary, status, is_active, joined_on, holiday_state_code) VALUES ('EMP100', 'Golden Worker', 'golden@example.com', '500.00', 'ACTIVE', 1, '2026-01-01', 'Delhi')");
        $this->empId = (int)$this->pdo->lastInsertId();
        $this->pdo->exec("INSERT INTO employee_sites (employee_id, site_id) VALUES ({$this->empId}, {$siteId})");
        $this->pdo->exec("INSERT INTO employee_salary_history (employee_id, daily_paise, effective_from) VALUES ({$this->empId}, 50000, '2026-01-01')");
    }

    public function testMidMonthJoinMidMonthExitAndNoAttendanceAndHolidayOnSunday(): void
    {
        // Employee 2 joins Aug 16 and exits Aug 20, Delhi state.
        // Aug 15 (Independence Day) is before join; Aug 16 is a Sunday!
        $this->pdo->exec("INSERT INTO holidays (state_code, holiday_date, name) VALUES
            ('Delhi', '2026-08-15', 'Independence Day'),
            ('Delhi', '2026-08-16', 'Sunday Overlap Holiday'),
            ('Delhi', '2026-08-19', 'Weekday Holiday')");

        $this->pdo->exec("INSERT INTO employees (emp_id, name, email, daily_salary, status, is_active, joined_on, exited_on, holiday_state_code) VALUES ('EMP101', 'Short Tenure', 'short@example.com', '600.00', 'ACTIVE', 1, '2026-08-16', '2026-08-20', 'Delhi')");
        $shortId = (int)$this->pdo->lastInsertId();
        $this->pdo->exec("INSERT INTO employee_salary_history (employee_id, daily_paise, effective_from) VALUES ({$shortId}, 60000, '2026-08-16')");

        // Period evaluated after month-end (Sept 2026) with ZERO attendance rows
        $nowSept = new DateTimeImmutable('2026-09-02 06:00:00', new DateTimeZone('UTC'));
        $report = $this->payroll->calculateEmployeeMonth($shortId, '2026-08', $nowSept);

        // Days evaluated: Aug 16 (Sun + holiday overlap -> WEEKLY_OFF unpaid), Aug 17 (ABSENT), Aug 18 (ABSENT), Aug 19 (Weekday HOLIDAY -> paid 60000), Aug 20 (ABSENT)
        $this->assertCount(5, $report['days']);
        $this->assertSame('WEEKLY_OFF', $report['days'][0]['reason_code']); // Sunday wins over overlapping holiday -> not double-paid
        $this->assertSame(0, $report['days'][0]['earned_paise']);
        $this->assertSame('ABSENT', $report['days'][1]['reason_code']);
        $this->assertSame('HOLIDAY', $report['days'][3]['reason_code']);
        $this->assertSame(60000, $report['days'][3]['earned_paise']);
        $this->assertSame(1, $report['holiday_days']);
        $this->assertSame(1, $report['weekly_off_days']);
        $this->assertSame(3, $report['absent_days']);
        $this->assertSame(60000, $report['gross_salary_paise']);
        $this->assertSame(60000, $report['net_salary_paise']);
    }

    public function testSalaryChangeMidMonthHalfDayFactorBpOnePaisaRoundingAndSeparateReimbursements(): void
    {
        // Raise from 50001 paise on Aug 01 to 70000 paise on Aug 15
        $this->pdo->exec("DELETE FROM employee_salary_history WHERE employee_id = {$this->empId}");
        $this->pdo->exec("INSERT INTO employee_salary_history (employee_id, daily_paise, effective_from) VALUES
            ({$this->empId}, 50001, '2026-08-01'),
            ({$this->empId}, 70000, '2026-08-15')");

        // Switch half_day_rule to FACTOR_BP = 5000 (50.00%) so 50001 * 50% = 25000.5 -> 25001 paise
        $this->payroll->updateSettings([
            'half_day_rule' => 'FACTOR_BP',
            'half_day_flat_paise' => 30000,
            'half_day_factor_bp' => 5000,
            'weekly_off_paid' => false,
            'holiday_paid' => true,
            'reason' => 'Test factor rounding',
        ], $this->regularAdminId);

        // Aug 10 HALF_DAY (rate=50001 -> 25001), Aug 11 PRESENT (50001), Aug 14 WORKING (legacy unclosed -> 0), Aug 15 PRESENT (new rate=70000), Aug 17 PENDING_REVIEW (missed checkout -> 0)
        $this->pdo->exec("INSERT INTO attendance (employee_id, attendance_date, status) VALUES
            ({$this->empId}, '2026-08-10', 'HALF_DAY'),
            ({$this->empId}, '2026-08-11', 'PRESENT'),
            ({$this->empId}, '2026-08-14', 'WORKING'),
            ({$this->empId}, '2026-08-15', 'PRESENT'),
            ({$this->empId}, '2026-08-17', 'PENDING_REVIEW')");

        // Signed adjustment (+150.00 = 15000 paise) + approved expense reimbursement (999.00 = 99900 paise)
        $this->payroll->addAdjustment($this->empId, '2026-08', 15000, 'Field travel bonus', $this->regularAdminId);
        $this->pdo->exec("INSERT INTO expenses (emp_id, category, amount, description, expense_date, status) VALUES
            ({$this->empId}, 'Travel', '999.00', 'Train ticket', '2026-08-12', 'APPROVED'),
            ({$this->empId}, 'Food & Meals', '250.00', 'Pending lunch', '2026-08-13', 'PENDING')");

        $nowSept = new DateTimeImmutable('2026-09-05 06:00:00', new DateTimeZone('UTC'));
        $report = $this->payroll->calculateEmployeeMonth($this->empId, '2026-08', $nowSept);

        // Gross: Aug 10 (25001) + Aug 11 (50001) + Aug 15 (70000) = 145002 paise; WORKING on Aug 14 pays 0!
        $this->assertSame(145002, $report['gross_salary_paise']);
        $this->assertSame(15000, $report['adjustments_paise']);
        $this->assertSame(160002, $report['net_salary_paise']);
        // Approved reimbursements strictly separate!
        $this->assertSame(99900, $report['approved_reimbursements_paise']);

        // Verify reason codes explicitly
        $daysByDate = [];
        foreach ($report['days'] as $d) {
            $daysByDate[$d['date']] = $d;
        }
        $this->assertSame('HALF_DAY', $daysByDate['2026-08-10']['reason_code']);
        $this->assertSame(25001, $daysByDate['2026-08-10']['earned_paise']);
        $this->assertSame('WORKING_UNPAID', $daysByDate['2026-08-14']['reason_code']);
        $this->assertSame(0, $daysByDate['2026-08-14']['earned_paise']);
        $this->assertSame('PENDING_REVIEW', $daysByDate['2026-08-17']['reason_code']);
        $this->assertSame(0, $daysByDate['2026-08-17']['earned_paise']);
    }

    public function testLeapYearFebruary29VsCommonYearFebruary28(): void
    {
        $this->pdo->exec("UPDATE employees SET joined_on = '2024-01-01' WHERE id = {$this->empId}");
        $this->pdo->exec("INSERT INTO employee_salary_history (employee_id, daily_paise, effective_from) VALUES ({$this->empId}, 50000, '2024-01-01')");
        $this->pdo->exec("INSERT INTO attendance (employee_id, attendance_date, status) VALUES ({$this->empId}, '2024-02-29', 'PRESENT')");

        $after2024 = new DateTimeImmutable('2024-03-02 06:00:00', new DateTimeZone('UTC'));
        $leapReport = $this->payroll->calculateEmployeeMonth($this->empId, '2024-02', $after2024);
        $this->assertCount(29, $leapReport['days']);
        $this->assertSame('2024-02-29', $leapReport['days'][28]['date']);
        $this->assertSame(50000, $leapReport['days'][28]['earned_paise']);

        $after2026Feb = new DateTimeImmutable('2026-03-02 06:00:00', new DateTimeZone('UTC'));
        $commonReport = $this->payroll->calculateEmployeeMonth($this->empId, '2026-02', $after2026Feb);
        $this->assertCount(28, $commonReport['days']);
    }

    public function testLockBlockedOnPendingReviewLockSnapshotImmutabilityAndSuperAdminUnlock(): void
    {
        // Seed a PENDING_REVIEW record + PRESENT record + check-in/out cross-midnight record
        $this->pdo->exec("INSERT INTO attendance (employee_id, attendance_date, status) VALUES
            ({$this->empId}, '2026-08-03', 'PRESENT'),
            ({$this->empId}, '2026-08-04', 'HALF_DAY'),
            ({$this->empId}, '2026-08-05', 'PENDING_REVIEW')");

        $septNow = new DateTimeImmutable('2026-09-02 06:00:00', new DateTimeZone('UTC'));

        // Lock fails while PENDING_REVIEW exists
        try {
            $this->payroll->lockPeriod('2026-08', $this->regularAdminId, 'Lock attempt', $septNow);
            $this->fail('Expected PENDING_REVIEWS_EXIST');
        } catch (ApiException $e) {
            $this->assertSame('PENDING_REVIEWS_EXIST', $e->errorCode);
        }

        // Resolve pending review via admin review -> PRESENT (adds Rs 500 = 50000 paise)
        $pendingStmt = $this->pdo->query("SELECT id FROM attendance WHERE attendance_date = '2026-08-05'");
        $this->assertNotFalse($pendingStmt);
        $pendingId = (int)$pendingStmt->fetchColumn();
        $this->attendance->reviewRecord($pendingId, 'PRESENT', 'Verified late check-in', $this->regularAdminId);

        // Lock month succeeds! Default flat half-day = 30000 paise -> 50000 + 30000 + 50000 = 130000 paise
        $lockedSummary = $this->payroll->lockPeriod('2026-08', $this->regularAdminId, 'Month verified', $septNow);
        $this->assertTrue($lockedSummary['is_locked']);
        $this->assertSame(130000, $lockedSummary['totals']['net_salary_paise']);

        // Mutations in locked period MUST throw 409 PAYROLL_PERIOD_LOCKED:
        // 1) Attendance override
        try {
            $this->attendance->overrideStatus($this->empId, '2026-08-06', null, 'PRESENT', 'Backdated', $this->regularAdminId);
            $this->fail('Expected lock rejection on overrideStatus');
        } catch (ApiException $e) {
            $this->assertSame('PAYROLL_PERIOD_LOCKED', $e->errorCode);
        }

        // 2) Attendance delete
        try {
            $this->attendance->deleteRecord($pendingId, $this->regularAdminId);
            $this->fail('Expected lock rejection on deleteRecord');
        } catch (ApiException $e) {
            $this->assertSame('PAYROLL_PERIOD_LOCKED', $e->errorCode);
        }

        // 3) Salary history effective inside locked month
        try {
            $this->payroll->addSalaryHistoryEntry($this->empId, 90000, '2026-08-01', 'Backdated raise', $this->regularAdminId);
            $this->fail('Expected lock rejection on salary history');
        } catch (ApiException $e) {
            $this->assertSame('PAYROLL_PERIOD_LOCKED', $e->errorCode);
        }

        // 4) Adjustment inside locked month
        try {
            $this->payroll->addAdjustment($this->empId, '2026-08', 5000, 'Late bonus', $this->regularAdminId);
            $this->fail('Expected lock rejection on adjustment');
        } catch (ApiException $e) {
            $this->assertSame('PAYROLL_PERIOD_LOCKED', $e->errorCode);
        }

        // Even if payroll_settings later change (e.g. half-day switched to FACTOR_BP), locked 2026-08 snapshot remains 130000!
        $this->payroll->updateSettings([
            'half_day_rule' => 'FACTOR_BP',
            'half_day_flat_paise' => 30000,
            'half_day_factor_bp' => 5000,
            'weekly_off_paid' => false,
            'holiday_paid' => true,
            'reason' => 'Post-lock rule tweak',
        ], $this->regularAdminId);

        $frozenReport = $this->payroll->calculateEmployeeMonth($this->empId, '2026-08', $septNow);
        $this->assertSame('LOCKED', $frozenReport['period_status']);
        $this->assertSame(130000, $frozenReport['net_salary_paise']);
        $this->assertSame('FLAT_PAISE', $frozenReport['rule_version']['half_day_rule']);

        // Standard admin CANNOT unlock via API (403 FORBIDDEN), Super Admin CAN (200)
        $app = new V1Application($this->pdo, null, false);
        $this->auditRepo->upsertAdminPlatformSession($this->regularAdminId, 'web', hash('sha256', 'tok-reg'), null, null, '2030-01-01 00:00:00');
        $_SESSION = ['user_id' => $this->regularAdminId, 'role' => 'admin', 'is_super_admin' => 0, 'session_token' => 'tok-reg', 'csrf_token' => 'csrf-pay'];

        $unlockPayload = ['reason' => 'Attempt by non-super-admin'];
        $unlockBody = json_encode($unlockPayload);
        $regUnlock = $app->handle(new Request('POST', '/payroll/periods/2026-08/unlock', [], $unlockPayload, (string)$unlockBody, ['host' => 'localhost', 'x-csrf-token' => 'csrf-pay'], '127.0.0.1'), false);
        $this->assertSame(403, $regUnlock->statusCode);

        // Super admin unlocks cleanly with audit log
        $this->auditRepo->upsertAdminPlatformSession($this->superAdminId, 'web', hash('sha256', 'tok-sup'), null, null, '2030-01-01 00:00:00');
        $_SESSION = ['user_id' => $this->superAdminId, 'role' => 'admin', 'is_super_admin' => 1, 'session_token' => 'tok-sup', 'csrf_token' => 'csrf-pay'];
        $supUnlock = $app->handle(new Request('POST', '/payroll/periods/2026-08/unlock', [], $unlockPayload, (string)$unlockBody, ['host' => 'localhost', 'x-csrf-token' => 'csrf-pay'], '127.0.0.1'), false);
        $this->assertSame(200, $supUnlock->statusCode);
        $this->assertFalse($this->payRepo->isPeriodLocked('2026-08'));
    }

    public function testHolidayAlertFromDecemberFirstAndCsvImport(): void
    {
        $nov30 = new DateTimeImmutable('2026-11-30 10:00:00', new DateTimeZone('UTC'));
        $dec01 = new DateTimeImmutable('2026-12-01 04:00:00', new DateTimeZone('UTC'));

        $this->assertFalse($this->holidays->buildMissingNextYearAlert($nov30)['show_alert']);
        $decAlert = $this->holidays->buildMissingNextYearAlert($dec01);
        $this->assertTrue($decAlert['show_alert']);
        $this->assertSame(2027, $decAlert['target_year']);

        $csv = "state_code,holiday_date,name\nDelhi,2027-01-26,Republic Day\nMaharashtra,2027-05-01,Maharashtra Day\n";
        $importRes = $this->holidays->importCsv($csv, 2027, $this->regularAdminId);
        $this->assertSame(2, $importRes['imported']);
        $this->assertSame(0, $importRes['skipped']);

        // Alert clears once 2027 holidays exist
        $this->assertFalse($this->holidays->buildMissingNextYearAlert($dec01)['show_alert']);
    }
}
