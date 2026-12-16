<?php

declare(strict_types=1);

namespace App\Services;

use App\Auth\SessionRepository;
use App\Http\ApiException;
use App\Money\Money;
use App\Repositories\TeamRepository;
use DateTimeImmutable;
use DateTimeZone;
use Throwable;

/**
 * Authoritative Teams domain service:
 * team CRUD, team-lead binding, bulk member roster management, and team detail overview.
 */
final class TeamService
{
    public function __construct(
        private readonly TeamRepository $teamRepo,
        private readonly PayrollService $payrollService,
        private readonly SessionRepository $auditRepo
    ) {
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listTeams(?DateTimeImmutable $nowUtc = null): array
    {
        return $this->teamRepo->listTeams(self::todayIst($nowUtc));
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function createTeam(array $input, int $actorAdminId, ?DateTimeImmutable $nowUtc = null): array
    {
        $name = trim((string)$input['name']);
        if ($this->teamRepo->teamNameExists($name)) {
            throw new ApiException(409, 'DUPLICATE_TEAM_NAME', "Team '{$name}' already exists.");
        }

        $leadId = isset($input['lead_employee_id']) && $input['lead_employee_id'] !== null
            ? (int)$input['lead_employee_id']
            : null;
        if ($leadId !== null && !$this->teamRepo->employeeExists($leadId)) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Team lead employee not found.');
        }

        $state = isset($input['state']) && $input['state'] !== null && trim((string)$input['state']) !== ''
            ? trim((string)$input['state'])
            : null;
        $siteId = isset($input['site_id']) && $input['site_id'] !== null ? (int)$input['site_id'] : null;

        $pdo = $this->teamRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $teamId = $this->teamRepo->insertTeam($name, $leadId, $state, $siteId);
            if ($leadId !== null) {
                $this->teamRepo->assignMembersToTeam($teamId, [$leadId]);
            }
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'TEAM_CREATED',
                'TEAM',
                $teamId,
                null,
                json_encode(['name' => $name, 'lead_employee_id' => $leadId, 'state' => $state]) ?: null
            );

            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        return $this->teamRepo->findTeamSummary($teamId, self::todayIst($nowUtc)) ?: [];
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function updateTeam(int $teamId, array $input, int $actorAdminId, ?DateTimeImmutable $nowUtc = null): array
    {
        $todayIst = self::todayIst($nowUtc);
        $before = $this->teamRepo->findTeamSummary($teamId, $todayIst);
        if (!$before) {
            throw new ApiException(404, 'TEAM_NOT_FOUND', 'Team not found.');
        }

        $name = trim((string)$input['name']);
        if ($this->teamRepo->teamNameExists($name, $teamId)) {
            throw new ApiException(409, 'DUPLICATE_TEAM_NAME', "Team '{$name}' already exists.");
        }

        $leadId = isset($input['lead_employee_id']) && $input['lead_employee_id'] !== null
            ? (int)$input['lead_employee_id']
            : null;
        if ($leadId !== null && !$this->teamRepo->employeeExists($leadId)) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Team lead employee not found.');
        }

        $state = isset($input['state']) && $input['state'] !== null && trim((string)$input['state']) !== ''
            ? trim((string)$input['state'])
            : null;
        $siteId = isset($input['site_id']) && $input['site_id'] !== null ? (int)$input['site_id'] : null;

        $pdo = $this->teamRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $this->teamRepo->updateTeam($teamId, $name, $leadId, $state, $siteId);
            if ($leadId !== null) {
                $this->teamRepo->assignMembersToTeam($teamId, [$leadId]);
            }
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'TEAM_UPDATED',
                'TEAM',
                $teamId,
                json_encode(['name' => $before['name'], 'lead_employee_id' => $before['lead_employee_id']]) ?: null,
                json_encode(['name' => $name, 'lead_employee_id' => $leadId, 'state' => $state]) ?: null
            );

            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        return $this->teamRepo->findTeamSummary($teamId, $todayIst) ?: [];
    }

    public function deleteTeam(int $teamId, int $actorAdminId, ?DateTimeImmutable $nowUtc = null): void
    {
        $before = $this->teamRepo->findTeamSummary($teamId, self::todayIst($nowUtc));
        if (!$before) {
            throw new ApiException(404, 'TEAM_NOT_FOUND', 'Team not found.');
        }

        $pdo = $this->teamRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $this->teamRepo->clearTeamFromEmployeesAndSites($teamId);
            $this->teamRepo->deleteTeam($teamId);
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'TEAM_DELETED',
                'TEAM',
                $teamId,
                json_encode(['name' => $before['name']]) ?: null,
                null
            );

            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @param list<int> $employeeIds
     * @return array<string, mixed>
     */
    public function bulkUpdateMembers(
        int $teamId,
        string $action,
        array $employeeIds,
        int $actorAdminId,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $todayIst = self::todayIst($nowUtc);
        if (!$this->teamRepo->findTeamSummary($teamId, $todayIst)) {
            throw new ApiException(404, 'TEAM_NOT_FOUND', 'Team not found.');
        }

        $cleanIds = array_values(array_unique(array_filter(array_map('intval', $employeeIds), static fn (int $v): bool => $v > 0)));
        if ($cleanIds === []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Provide at least one valid employee_id.');
        }

        $beforeMembers = $this->teamRepo->listMemberIds($teamId);
        $pdo = $this->teamRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            if (strtoupper($action) === 'ADD') {
                $this->teamRepo->assignMembersToTeam($teamId, $cleanIds);
            } else {
                $this->teamRepo->removeMembersFromTeam($teamId, $cleanIds);
            }

            $afterMembers = $this->teamRepo->listMemberIds($teamId);
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'TEAM_MEMBERS_BULK_UPDATED',
                'TEAM',
                $teamId,
                json_encode(['member_ids' => $beforeMembers]) ?: null,
                json_encode(['action' => strtoupper($action), 'target_ids' => $cleanIds, 'member_ids' => $afterMembers]) ?: null
            );

            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        return $this->getTeamDetail($teamId, substr($todayIst, 0, 7), $nowUtc);
    }

    /**
     * @return array<string, mixed>
     */
    public function getTeamDetail(
        int $teamId,
        string $yearMonth,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        PayrollService::validateYearMonth($yearMonth);
        $todayIst = self::todayIst($nowUtc);

        $team = $this->teamRepo->findTeamSummary($teamId, $todayIst);
        if (!$team) {
            throw new ApiException(404, 'TEAM_NOT_FOUND', 'Team not found.');
        }

        $members = $this->teamRepo->listTeamMembers($teamId);
        $sites = $this->teamRepo->listTeamPoolSites($teamId);
        $todayAttendance = $this->teamRepo->listTeamAttendanceForDate($teamId, $todayIst);

        $gross = Money::zero();
        $net = Money::zero();
        $reimb = Money::zero();

        foreach ($members as $m) {
            $calc = $this->payrollService->calculateEmployeeMonth((int)$m['id'], $yearMonth, $nowUtc);
            $gross = $gross->add(Money::ofPaise((int)$calc['gross_salary_paise']));
            $net = $net->add(Money::ofPaise((int)$calc['net_salary_paise']));
            $reimb = $reimb->add(Money::ofPaise((int)$calc['approved_reimbursements_paise']));
        }

        return [
            'team' => $team,
            'members' => $members,
            'sites' => $sites,
            'today_attendance' => $todayAttendance,
            'payroll_summary' => [
                'month' => $yearMonth,
                'employee_count' => count($members),
                'gross_salary_paise' => $gross->paise,
                'net_salary_paise' => $net->paise,
                'approved_reimbursements_paise' => $reimb->paise,
            ],
        ];
    }

    private static function todayIst(?DateTimeImmutable $nowUtc): string
    {
        return ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('Asia/Kolkata'))
            ->format('Y-m-d');
    }
}
