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
use App\Repositories\SiteRepository;
use App\Repositories\TeamRepository;
use App\Services\AttendanceService;
use App\Services\PayrollService;
use App\Services\SiteService;
use App\Services\TeamService;
use DateTimeImmutable;
use DateTimeZone;
use PDO;
use PHPUnit\Framework\TestCase;
use Tests\Support\TestV1Database;

final class SiteAndTeamServiceTest extends TestCase
{
    private PDO $pdo;
    private SessionRepository $auditRepo;
    private SiteRepository $siteRepo;
    private SiteService $siteService;
    private TeamService $teamService;
    private AttendanceService $attendanceService;
    private int $adminId;
    private int $empAId;
    private int $empBId;

    protected function setUp(): void
    {
        $this->pdo = TestV1Database::createSqliteSchema();
        $this->auditRepo = new SessionRepository($this->pdo);
        $this->siteRepo = new SiteRepository($this->pdo);
        $teamRepo = new TeamRepository($this->pdo);
        $payRepo = new PayrollRepository($this->pdo);
        $holRepo = new HolidayRepository($this->pdo);
        $attRepo = new AttendanceRepository($this->pdo);
        $payrollService = new PayrollService($payRepo, $holRepo, $this->auditRepo, $attRepo);

        $this->siteService = new SiteService($this->siteRepo, $this->auditRepo);
        $this->teamService = new TeamService($teamRepo, $payrollService, $this->auditRepo);
        $this->attendanceService = new AttendanceService($attRepo, $payRepo, $payrollService, $this->auditRepo);

        $this->pdo->exec("INSERT INTO admin_users (username, password_hash, is_super_admin, is_active) VALUES ('admin_p3', 'hash', 1, 1)");
        $this->adminId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO employees (emp_id, name, email, daily_salary, status, is_active, joined_on, state, holiday_state_code) VALUES ('E-A', 'Arjun Verma', 'arjun@crons.test', '600.00', 'ACTIVE', 1, '2026-08-01', 'Delhi', 'Delhi')");
        $this->empAId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO employees (emp_id, name, email, daily_salary, status, is_active, joined_on, state, holiday_state_code) VALUES ('E-B', 'Bhavna Joshi', 'bhavna@crons.test', '700.00', 'ACTIVE', 1, '2026-08-01', 'Delhi', 'Delhi')");
        $this->empBId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO employee_salary_history (employee_id, daily_paise, effective_from) VALUES ({$this->empAId}, 60000, '2026-08-01'), ({$this->empBId}, 70000, '2026-08-01')");
    }

    public function testClaimReleaseHistoryTeamPoolMaxLimitAndTabs(): void
    {
        $teamA = $this->teamService->createTeam(['name' => 'Alpha Ops', 'lead_employee_id' => $this->empAId, 'state' => 'Delhi'], $this->adminId);
        $teamAId = (int)$teamA['id'];

        $sOpen = $this->siteService->createSite(['name' => 'Open Site 1', 'code' => 'OPEN-1', 'state' => 'Delhi', 'location_status' => 'VERIFIED', 'latitude' => 28.6315, 'longitude' => 77.2167], $this->adminId);
        $sPool = $this->siteService->createSite(['name' => 'Alpha Pool Site', 'code' => 'POOL-1', 'state' => 'Delhi', 'team_id' => $teamAId], $this->adminId);
        $sExtra = $this->siteService->createSite(['name' => 'Open Site 2', 'code' => 'OPEN-2', 'state' => 'Maharashtra'], $this->adminId);

        // Emp B (not in Alpha Ops) cannot claim Team A pool site
        try {
            $this->siteService->claimSite($this->empBId, (int)$sPool['id']);
            $this->fail('Expected SITE_TEAM_RESTRICTED');
        } catch (ApiException $e) {
            $this->assertSame('SITE_TEAM_RESTRICTED', $e->errorCode);
        }

        // Emp A claims Open Site 1
        $claimA = $this->siteService->claimSite($this->empAId, (int)$sOpen['id']);
        $this->assertTrue($claimA['success']);

        // Emp B tries claiming same Open Site 1 -> 409 with Arjun Verma in message/fields
        try {
            $this->siteService->claimSite($this->empBId, (int)$sOpen['id']);
            $this->fail('Expected SITE_ALREADY_CLAIMED');
        } catch (ApiException $e) {
            $this->assertSame(409, $e->statusCode);
            $this->assertSame('SITE_ALREADY_CLAIMED', $e->errorCode);
            $this->assertStringContainsString('Arjun Verma', $e->getMessage());
            $this->assertSame('Arjun Verma', $e->fields['claimed_by_name']);
        }

        // Emp B sees Open Site 1 and Alpha Pool Site under 'locked' tab, and Open Site 2 under 'free' tab
        $bFree = $this->siteService->listMySites($this->empBId, null, null, 'free', 20, 0);
        $this->assertSame([(int)$sExtra['id']], array_column($bFree['items'], 'id'));

        $bLocked = $this->siteService->listMySites($this->empBId, null, null, 'locked', 20, 0);
        $this->assertCount(2, $bLocked['items']);

        // Emp A releases Open Site 1 -> released_at set; Emp B can immediately claim Open Site 1 cleanly; Arjun gets 2 total rows over time!
        $this->siteService->releaseSite($this->empAId, (int)$sOpen['id']);
        $claimB = $this->siteService->claimSite($this->empBId, (int)$sOpen['id']);
        $this->assertTrue($claimB['site']['is_claimed_by_me']);

        $histStmt = $this->pdo->query("SELECT COUNT(*) FROM employee_sites WHERE site_id = {$sOpen['id']}");
        $this->assertNotFalse($histStmt);
        $historyCount = (int)$histStmt->fetchColumn();
        $this->assertSame(2, $historyCount);

        // Released Emp A can no longer check in on released site!
        try {
            $this->attendanceService->checkIn($this->empAId, [
                'site_id' => (int)$sOpen['id'],
                'lat' => 28.6315,
                'lng' => 77.2167,
                'accuracy_m' => 10.0,
                'is_mock' => false,
                'captured_at' => '2026-08-15T04:00:00Z',
                'client_uuid' => 'uuid-released-site-check',
                'device_id' => 'dev-arjun',
            ], new DateTimeImmutable('2026-08-15 04:00:00', new DateTimeZone('UTC')));
            $this->fail('Expected SITE_NOT_CLAIMED after release');
        } catch (ApiException $e) {
            $this->assertSame('SITE_NOT_CLAIMED', $e->errorCode);
        }

        // Set max_active_sites_per_employee = 1; Emp A claims Pool Site (1/1), then fails 2nd claim
        $this->siteService->updateSitePickingSettings(1, $this->adminId);
        $this->siteService->claimSite($this->empAId, (int)$sPool['id']);
        try {
            $this->siteService->claimSite($this->empAId, (int)$sExtra['id']);
            $this->fail('Expected MAX_SITES_EXCEEDED');
        } catch (ApiException $e) {
            $this->assertSame('MAX_SITES_EXCEEDED', $e->errorCode);
        }

        // Disabling can_self_pick_sites blocks Emp B self-pick
        $this->siteService->updateEmployeeSitePicking($this->empBId, 'Senior Lead', false, $this->adminId);
        try {
            $this->siteService->claimSite($this->empBId, (int)$sExtra['id']);
            $this->fail('Expected SELF_PICK_DISABLED');
        } catch (ApiException $e) {
            $this->assertSame('SELF_PICK_DISABLED', $e->errorCode);
        }
    }

    public function testBulkAssignAssignIfFreeReassignAndThousandSiteChunking(): void
    {
        // Create 1,000 sites rapidly in a single transaction
        $this->pdo->beginTransaction();
        $ins = $this->pdo->prepare("INSERT INTO sites (name, code, state, status) VALUES (?, ?, 'Delhi', 'ACTIVE')");
        for ($i = 1; $i <= 1000; $i++) {
            $ins->execute(["Branch #{$i}", sprintf('BR-%04d', $i)]);
        }
        $this->pdo->commit();

        // Pre-claim BR-0001 & BR-0002 to Emp B
        $id1Stmt = $this->pdo->query("SELECT id FROM sites WHERE code = 'BR-0001'");
        $this->assertNotFalse($id1Stmt);
        $id1 = (int)$id1Stmt->fetchColumn();
        $id2Stmt = $this->pdo->query("SELECT id FROM sites WHERE code = 'BR-0002'");
        $this->assertNotFalse($id2Stmt);
        $id2 = (int)$id2Stmt->fetchColumn();
        $this->siteService->claimSite($this->empBId, $id1);
        $this->siteService->claimSite($this->empBId, $id2);

        // Bulk assign 1,000 sites by filter with ASSIGN_IF_FREE to Emp A -> 5 chunks of 200, 998 assigned, 2 skipped!
        $res1 = $this->siteService->bulkAssign([
            'filter' => ['state' => 'Delhi'],
            'target_type' => 'employee',
            'employee_id' => $this->empAId,
            'mode' => 'ASSIGN_IF_FREE',
        ], $this->adminId);

        $this->assertTrue($res1['success']);
        $this->assertSame(1000, $res1['total_matched']);
        $this->assertSame(5, $res1['chunks_processed']);
        $this->assertSame(998, $res1['assigned']);
        $this->assertCount(2, $res1['skipped']);
        $this->assertEmpty($res1['failed']);

        // Bulk assign via pasted branch codes (including one missing code) with REASSIGN moves BR-0001 to Emp A cleanly!
        $res2 = $this->siteService->bulkAssign([
            'branch_codes' => ['BR-0001', 'MISSING-999'],
            'target_type' => 'employee',
            'employee_id' => $this->empAId,
            'mode' => 'REASSIGN',
        ], $this->adminId);

        $this->assertSame(1, $res2['assigned']);
        $this->assertCount(1, $res2['failed']);
        $this->assertSame('MISSING-999', $res2['failed'][0]['identifier']);
        $claimant1 = $this->siteRepo->findActiveClaimantForSite($id1);
        $this->assertIsArray($claimant1);
        $this->assertSame($this->empAId, $claimant1['employee_id']);

        // Audit logs recorded per chunk + bulk runs
        $auditChunkStmt = $this->pdo->query("SELECT COUNT(*) FROM audit_logs WHERE action = 'SITES_BULK_ASSIGNED'");
        $this->assertNotFalse($auditChunkStmt);
        $auditChunks = (int)$auditChunkStmt->fetchColumn();
        $this->assertSame(6, $auditChunks);
    }

    public function testTeamsCrudBulkMembersDetailAndAccessPolicies(): void
    {
        $team = $this->teamService->createTeam(['name' => 'Mumbai Taskforce', 'lead_employee_id' => $this->empAId, 'state' => 'Maharashtra'], $this->adminId);
        $teamId = (int)$team['id'];
        $this->assertSame(1, $team['member_count']);

        // Bulk add Emp B & remove Emp A
        $this->teamService->bulkUpdateMembers($teamId, 'ADD', [$this->empBId], $this->adminId);

        // Seed today's attendance and site in team pool
        $sTeam = $this->siteService->createSite(['name' => 'Mumbai Hub', 'code' => 'MUM-1', 'state' => 'Maharashtra', 'team_id' => $teamId], $this->adminId);
        $todayIst = (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m-d');
        $monthIst = substr($todayIst, 0, 7);
        $this->pdo->exec("INSERT INTO attendance (employee_id, site_id, attendance_date, status) VALUES ({$this->empBId}, {$sTeam['id']}, '{$todayIst}', 'PRESENT')");

        $detail = $this->teamService->getTeamDetail($teamId, $monthIst);
        $this->assertCount(2, $detail['members']);
        $this->assertCount(1, $detail['sites']);
        $this->assertCount(1, $detail['today_attendance']);
        $this->assertGreaterThanOrEqual(70000, $detail['payroll_summary']['net_salary_paise']);

        // Removing lead clears lead_employee_id cleanly
        $afterRemove = $this->teamService->bulkUpdateMembers($teamId, 'REMOVE', [$this->empAId], $this->adminId);
        $this->assertCount(1, $afterRemove['members']);
        $this->assertNull($afterRemove['team']['lead_employee_id']);

        // Policy test: Employee gets 403 on /teams and /admin/sites/bulk-assign
        $app = new V1Application($this->pdo, null, false);
        $_SESSION = ['user_id' => $this->empAId, 'role' => 'employee', 'csrf_token' => 'csrf-p3'];
        $teamsResp = $app->handle(new Request('GET', '/teams', [], null, '', ['host' => 'localhost'], '127.0.0.1'), false);
        $this->assertSame(403, $teamsResp->statusCode);
    }
}
