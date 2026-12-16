<?php

declare(strict_types=1);

namespace App\Services;

use App\Auth\SessionRepository;
use App\Http\ApiException;
use App\Money\Money;
use App\Money\PaiseConverter;
use App\Repositories\AttendanceRepository;
use App\Repositories\HolidayRepository;
use App\Repositories\PayrollRepository;
use DateTimeImmutable;
use DateTimeZone;
use Throwable;

/**
 * Authoritative payroll engine.
 * All money math uses immutable integer-paise Money objects with half-up basis-point rounding.
 */
final class PayrollService
{
    public function __construct(
        private readonly PayrollRepository $payrollRepo,
        private readonly HolidayRepository $holidayRepo,
        private readonly SessionRepository $auditRepo,
        private readonly ?AttendanceRepository $attendanceRepo = null
    ) {
    }

    public static function validateYearMonth(string $yearMonth): void
    {
        if (preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $yearMonth) !== 1) {
            throw new ApiException(422, 'INVALID_MONTH', 'Month must be in YYYY-MM format.');
        }
    }

    /**
     * Reject edits against locked payroll periods across attendance, salary history, and adjustments.
     */
    public function assertMonthUnlocked(string $yearMonth): void
    {
        self::validateYearMonth($yearMonth);
        if ($this->payrollRepo->isPeriodLocked($yearMonth)) {
            throw new ApiException(
                409,
                'PAYROLL_PERIOD_LOCKED',
                "Payroll period {$yearMonth} is locked and cannot be modified."
            );
        }
    }

    public function getSettings(): array
    {
        return $this->payrollRepo->getSettings();
    }

    /**
     * @param array{
     *   half_day_rule: string,
     *   half_day_flat_paise: int,
     *   half_day_factor_bp: int,
     *   weekly_off_paid: bool,
     *   holiday_paid: bool,
     *   reason?: string
     * } $input
     * @return array<string, mixed>
     */
    public function updateSettings(array $input, int $actorAdminId): array
    {
        $before = $this->payrollRepo->getSettings();
        $next = [
            'half_day_rule' => (string)$input['half_day_rule'],
            'half_day_flat_paise' => (int)$input['half_day_flat_paise'],
            'half_day_factor_bp' => (int)$input['half_day_factor_bp'],
            'weekly_off_paid' => (bool)$input['weekly_off_paid'],
            'holiday_paid' => (bool)$input['holiday_paid'],
        ];

        $this->payrollRepo->upsertSettings($next, $actorAdminId);
        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'PAYROLL_SETTINGS_UPDATED',
            'PAYROLL_SETTINGS',
            1,
            json_encode($before) ?: null,
            json_encode($next + ['reason' => $input['reason'] ?? '']) ?: null
        );

        return $this->payrollRepo->getSettings();
    }

    /**
     * @return array{employee_id: int, current_daily_paise: int, items: list<array<string, mixed>>}
     */
    public function listEmployeeSalaryHistory(int $employeeId): array
    {
        $emp = $this->payrollRepo->findEmployeeRow($employeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        return [
            'employee_id' => $employeeId,
            'current_daily_paise' => PaiseConverter::fromDecimalString((string)$emp['daily_salary']),
            'items' => $this->payrollRepo->listSalaryHistoryDesc($employeeId),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function addSalaryHistoryEntry(
        int $employeeId,
        int $dailyPaise,
        string $effectiveFrom,
        string $reason,
        int $actorAdminId,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $emp = $this->payrollRepo->findEmployeeRow($employeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $effectiveMonth = substr($effectiveFrom, 0, 7);
        $this->assertMonthUnlocked($effectiveMonth);

        $before = $this->payrollRepo->listSalaryHistoryDesc($employeeId);
        $pdo = $this->payrollRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $entry = $this->payrollRepo->upsertSalaryHistory($employeeId, $dailyPaise, $effectiveFrom, $actorAdminId);
            $entry['reason'] = $reason;

            $todayIst = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
                ->setTimezone(new DateTimeZone('Asia/Kolkata'))
                ->format('Y-m-d');
            $this->payrollRepo->syncEmployeeDailySalaryFromLatestHistory($employeeId, $todayIst);

            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'EMPLOYEE_SALARY_HISTORY_UPDATED',
                'EMPLOYEE',
                $employeeId,
                json_encode(['previous_count' => count($before), 'latest' => $before[0] ?? null]) ?: null,
                json_encode(['daily_paise' => $dailyPaise, 'effective_from' => $effectiveFrom, 'reason' => $reason]) ?: null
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

        return $entry;
    }

    /**
     * @return array<string, mixed>
     */
    public function addAdjustment(
        int $employeeId,
        string $yearMonth,
        int $amountPaise,
        string $reason,
        int $actorAdminId
    ): array {
        $emp = $this->payrollRepo->findEmployeeRow($employeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $this->assertMonthUnlocked($yearMonth);

        $pdo = $this->payrollRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $adj = $this->payrollRepo->createAdjustment($employeeId, $yearMonth, $amountPaise, $reason, $actorAdminId);
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'PAYROLL_ADJUSTMENT_CREATED',
                'PAYROLL_ADJUSTMENT',
                (int)$adj['id'],
                null,
                json_encode([
                    'employee_id' => $employeeId,
                    'year_month' => $yearMonth,
                    'amount_paise' => $amountPaise,
                    'reason' => $reason,
                ]) ?: null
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

        return $adj;
    }

    /**
     * Calculate monthly salary breakdown for a single employee.
     * Uses frozen snapshot from payroll_run_lines when period is LOCKED.
     *
     * @return array<string, mixed>
     */
    public function calculateEmployeeMonth(
        int $employeeId,
        string $yearMonth,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        self::validateYearMonth($yearMonth);

        $emp = $this->payrollRepo->findEmployeeRow($employeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $period = $this->payrollRepo->findPeriod($yearMonth);
        $isLocked = $period !== null && strtoupper((string)$period['status']) === 'LOCKED';
        $istTz = new DateTimeZone('Asia/Kolkata');
        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $asOfIst = $utcRef->setTimezone($istTz)->format('Y-m-d\TH:i:sP');

        $tzIst = new DateTimeZone('Asia/Kolkata');
        $monthStartDt = new DateTimeImmutable($yearMonth . '-01', $tzIst);
        $monthStart = $monthStartDt->format('Y-m-d');
        $monthEnd = $monthStartDt->format('Y-m-t');

        $attendanceMap = $this->payrollRepo->getAttendanceMapForMonth($employeeId, $monthStart, $monthEnd);
        $records = [];
        foreach ($attendanceMap as $row) {
            $records[] = $this->attendanceRepo
                ? AttendanceRepository::formatAttendanceRow($row)
                : $this->formatFallbackAttendanceRow($row);
        }

        $adjustments = $this->payrollRepo->listAdjustments($yearMonth, $employeeId);
        $reimbursementsMap = $this->payrollRepo->getApprovedReimbursementsByEmployee($monthStart, $monthEnd, $employeeId);
        $reimbursementsPaise = $reimbursementsMap[$employeeId] ?? 0;

        if ($isLocked) {
            $runLines = $this->payrollRepo->findRunLinesMap($yearMonth);
            if (isset($runLines[$employeeId])) {
                $snap = $runLines[$employeeId];
                $ruleVersion = json_decode((string)$snap['rule_version_json'], true);
                if (!is_array($ruleVersion)) {
                    $ruleVersion = $this->payrollRepo->getSettings();
                }
                $days = json_decode((string)$snap['daily_breakdown_json'], true);
                if (!is_array($days)) {
                    $days = [];
                }
                $openDays = 0;
                foreach ($days as $dayItem) {
                    if (in_array((string)($dayItem['reason_code'] ?? ''), ['OPEN', 'WORKING_UNPAID'], true)) {
                        $openDays++;
                    }
                }

                $joinedOn = $emp['joined_on'] ?: substr((string)($emp['created_at'] ?? $monthStart), 0, 10);
                $dailyFallback = PaiseConverter::fromDecimalString((string)$emp['daily_salary']);

                return [
                    'employee_id' => $employeeId,
                    'emp_id' => (string)$emp['emp_id'],
                    'employee_name' => (string)$snap['employee_name'],
                    'month' => $yearMonth,
                    'joined_on' => $joinedOn,
                    'exited_on' => $emp['exited_on'] ?: null,
                    'holiday_state_code' => $snap['holiday_state_code'] ?: null,
                    'present_days' => (int)$snap['present_days'],
                    'half_days' => (int)$snap['half_days'],
                    'holiday_days' => (int)$snap['holiday_days'],
                    'weekly_off_days' => (int)$snap['weekly_off_days'],
                    'absent_days' => (int)$snap['absent_days'],
                    'open_days' => $openDays,
                    'pending_review_days' => (int)$snap['pending_review_days'],
                    'daily_salary_paise' => $dailyFallback,
                    'gross_salary_paise' => (int)$snap['gross_paise'],
                    'adjustments_paise' => (int)$snap['adjustments_paise'],
                    'net_salary_paise' => (int)$snap['net_paise'],
                    'total_salary_paise' => (int)$snap['net_paise'],
                    'approved_reimbursements_paise' => (int)$snap['approved_reimbursements_paise'],
                    'period_status' => 'LOCKED',
                    'is_locked' => true,
                    'locked_at' => $period['locked_at'],
                    'as_of' => $asOfIst,
                    'rule_version' => $ruleVersion,
                    'days' => $days,
                    'adjustments' => $adjustments,
                    'records' => $records,
                ];
            }
        }

        $settings = $this->payrollRepo->getSettings();
        $timeline = $this->payrollRepo->getSalaryTimelineAsc($employeeId, $monthEnd);
        $fallbackDailyPaise = PaiseConverter::fromDecimalString((string)$emp['daily_salary']);
        $stateCode = (string)($emp['holiday_state_code'] ?: ($emp['state'] ?: ($emp['city'] ?: '')));
        $holidayMap = $this->holidayRepo->getStateHolidayMap($stateCode, $monthStart, $monthEnd);

        $computed = $this->computeDayByDay(
            $emp,
            $yearMonth,
            $monthStartDt,
            $attendanceMap,
            $holidayMap,
            $timeline,
            $fallbackDailyPaise,
            $settings,
            $adjustments,
            $reimbursementsPaise,
            $utcRef
        );

        $computed['period_status'] = $isLocked ? 'LOCKED' : 'OPEN';
        $computed['is_locked'] = $isLocked;
        $computed['locked_at'] = $period['locked_at'] ?? null;
        $computed['as_of'] = $asOfIst;
        $computed['records'] = $records;

        return $computed;
    }

    /**
     * Build Admin summary for all employees in a month.
     *
     * @return array<string, mixed>
     */
    public function getPayrollSummary(
        string $yearMonth,
        ?string $stateFilter = null,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        self::validateYearMonth($yearMonth);

        $tzIst = new DateTimeZone('Asia/Kolkata');
        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $asOfIst = $utcRef->setTimezone($tzIst)->format('Y-m-d\TH:i:sP');
        $monthStartDt = new DateTimeImmutable($yearMonth . '-01', $tzIst);
        $monthStart = $monthStartDt->format('Y-m-d');
        $monthEnd = $monthStartDt->format('Y-m-t');

        $period = $this->payrollRepo->findPeriod($yearMonth);
        $isLocked = $period !== null && strtoupper((string)$period['status']) === 'LOCKED';
        $settings = $this->payrollRepo->getSettings();
        $pendingReviewCount = $this->payrollRepo->countPendingReviewInMonth($monthStart, $monthEnd);

        $holidayService = new HolidayService($this->holidayRepo, $this->auditRepo);
        $holidayAlert = $holidayService->buildMissingNextYearAlert($utcRef);

        $employees = $this->payrollRepo->listEmployeesForPayroll($stateFilter);
        $summaryEmployees = [];
        $totalGross = Money::zero();
        $totalAdj = Money::zero();
        $totalNet = Money::zero();
        $totalReimb = Money::zero();

        foreach ($employees as $empRow) {
            $eid = (int)$empRow['id'];
            $joinedOn = $empRow['joined_on'] ?: substr((string)($empRow['created_at'] ?? $monthStart), 0, 10);
            $exitedOn = $empRow['exited_on'] ?: null;

            // Include employee if active in period OR has attendance/adjustments/reimbursements/snapshot in period
            $calc = $this->calculateEmployeeMonth($eid, $yearMonth, $utcRef);
            $hasActivity = ($calc['days'] !== [])
                || ($calc['adjustments'] !== [])
                || ($calc['approved_reimbursements_paise'] > 0)
                || ($joinedOn <= $monthEnd && ($exitedOn === null || $exitedOn >= $monthStart));

            if (!$hasActivity && !$isLocked) {
                continue;
            }

            $grossM = Money::ofPaise((int)$calc['gross_salary_paise']);
            $adjM = Money::ofPaise((int)$calc['adjustments_paise']);
            $netM = Money::ofPaise((int)$calc['net_salary_paise']);
            $reimbM = Money::ofPaise((int)$calc['approved_reimbursements_paise']);

            $totalGross = $totalGross->add($grossM);
            $totalAdj = $totalAdj->add($adjM);
            $totalNet = $totalNet->add($netM);
            $totalReimb = $totalReimb->add($reimbM);

            $summaryEmployees[] = [
                'employee_id' => $eid,
                'emp_id' => (string)$empRow['emp_id'],
                'employee_name' => (string)$calc['employee_name'],
                'state' => $empRow['state'],
                'holiday_state_code' => $calc['holiday_state_code'],
                'joined_on' => $calc['joined_on'],
                'exited_on' => $calc['exited_on'],
                'daily_salary_paise' => (int)$calc['daily_salary_paise'],
                'present_days' => (int)$calc['present_days'],
                'half_days' => (int)$calc['half_days'],
                'holiday_days' => (int)$calc['holiday_days'],
                'weekly_off_days' => (int)$calc['weekly_off_days'],
                'absent_days' => (int)$calc['absent_days'],
                'open_days' => (int)$calc['open_days'],
                'pending_review_days' => (int)$calc['pending_review_days'],
                'gross_salary_paise' => $grossM->paise,
                'adjustments_paise' => $adjM->paise,
                'net_salary_paise' => $netM->paise,
                'approved_reimbursements_paise' => $reimbM->paise,
            ];
        }

        return [
            'year_month' => $yearMonth,
            'period_status' => $isLocked ? 'LOCKED' : 'OPEN',
            'is_locked' => $isLocked,
            'locked_at' => $period['locked_at'] ?? null,
            'locked_by' => isset($period['locked_by']) && $period['locked_by'] !== null ? (int)$period['locked_by'] : null,
            'pending_review_count' => $pendingReviewCount,
            'as_of' => $asOfIst,
            'holiday_alert' => $holidayAlert,
            'settings' => $settings,
            'totals' => [
                'employee_count' => count($summaryEmployees),
                'gross_salary_paise' => $totalGross->paise,
                'adjustments_paise' => $totalAdj->paise,
                'net_salary_paise' => $totalNet->paise,
                'approved_reimbursements_paise' => $totalReimb->paise,
            ],
            'employees' => $summaryEmployees,
        ];
    }

    /**
     * Lock a payroll period and snapshot every employee's computed payroll_run_lines.
     * Blocked while any PENDING_REVIEW record exists in the month.
     *
     * @return array<string, mixed>
     */
    public function lockPeriod(
        string $yearMonth,
        int $actorAdminId,
        ?string $reason = null,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        self::validateYearMonth($yearMonth);

        $period = $this->payrollRepo->findPeriod($yearMonth);
        if ($period !== null && strtoupper((string)$period['status']) === 'LOCKED') {
            throw new ApiException(409, 'PERIOD_ALREADY_LOCKED', "Payroll period {$yearMonth} is already locked.");
        }

        $tzIst = new DateTimeZone('Asia/Kolkata');
        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $monthStartDt = new DateTimeImmutable($yearMonth . '-01', $tzIst);
        $monthStart = $monthStartDt->format('Y-m-d');
        $monthEnd = $monthStartDt->format('Y-m-t');

        $pendingCount = $this->payrollRepo->countPendingReviewInMonth($monthStart, $monthEnd);
        if ($pendingCount > 0) {
            throw new ApiException(
                409,
                'PENDING_REVIEWS_EXIST',
                "Cannot lock {$yearMonth}: {$pendingCount} attendance record(s) still require admin review."
            );
        }

        $pdo = $this->payrollRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $employees = $this->payrollRepo->listEmployeesForPayroll(null);
            foreach ($employees as $empRow) {
                $eid = (int)$empRow['id'];
                $calc = $this->calculateEmployeeMonth($eid, $yearMonth, $utcRef);
                $joinedOn = $calc['joined_on'];
                $exitedOn = $calc['exited_on'];
                $activeInPeriod = $joinedOn <= $monthEnd && ($exitedOn === null || $exitedOn >= $monthStart);

                if (!$activeInPeriod && $calc['days'] === [] && $calc['adjustments'] === [] && $calc['approved_reimbursements_paise'] === 0) {
                    continue;
                }

                $this->payrollRepo->upsertRunLine($yearMonth, [
                    'employee_id' => $eid,
                    'employee_name' => $calc['employee_name'],
                    'holiday_state_code' => $calc['holiday_state_code'],
                    'present_days' => $calc['present_days'],
                    'half_days' => $calc['half_days'],
                    'absent_days' => $calc['absent_days'],
                    'holiday_days' => $calc['holiday_days'],
                    'weekly_off_days' => $calc['weekly_off_days'],
                    'pending_review_days' => $calc['pending_review_days'],
                    'gross_paise' => $calc['gross_salary_paise'],
                    'adjustments_paise' => $calc['adjustments_paise'],
                    'net_paise' => $calc['net_salary_paise'],
                    'approved_reimbursements_paise' => $calc['approved_reimbursements_paise'],
                    'daily_breakdown_json' => json_encode($calc['days']) ?: '[]',
                    'rule_version_json' => json_encode($calc['rule_version']) ?: '{}',
                ]);
            }

            $utcNowStr = $utcRef->format('Y-m-d H:i:s');
            $this->payrollRepo->markPeriodLocked($yearMonth, $actorAdminId, $utcNowStr);
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'PAYROLL_PERIOD_LOCKED',
                'PAYROLL_PERIOD',
                0,
                json_encode(['year_month' => $yearMonth, 'status' => 'OPEN']) ?: null,
                json_encode(['year_month' => $yearMonth, 'status' => 'LOCKED', 'reason' => $reason ?? '']) ?: null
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

        return $this->getPayrollSummary($yearMonth, null, $utcRef);
    }

    /**
     * Super Admin only unlock of a locked payroll period with mandatory audit reason.
     */
    public function unlockPeriod(
        string $yearMonth,
        int $actorAdminId,
        string $reason,
        ?DateTimeImmutable $nowUtc = null
    ): void {
        self::validateYearMonth($yearMonth);

        $period = $this->payrollRepo->findPeriod($yearMonth);
        if (!$period || strtoupper((string)$period['status']) !== 'LOCKED') {
            throw new ApiException(409, 'PERIOD_NOT_LOCKED', "Payroll period {$yearMonth} is not currently locked.");
        }

        $utcNowStr = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
        $pdo = $this->payrollRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        try {
            $this->payrollRepo->markPeriodUnlocked($yearMonth, $actorAdminId, $utcNowStr);
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'PAYROLL_PERIOD_UNLOCKED',
                'PAYROLL_PERIOD',
                0,
                json_encode(['year_month' => $yearMonth, 'status' => 'LOCKED']) ?: null,
                json_encode(['year_month' => $yearMonth, 'status' => 'OPEN', 'reason' => $reason]) ?: null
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
     * O(days) per-day calculation using Maps/Sets and Money integer-paise arithmetic.
     *
     * @param array<string, mixed> $emp
     * @param array<string, array<string, mixed>> $attendanceMap
     * @param array<string, string> $holidayMap
     * @param list<array{effective_from: string, daily_paise: int}> $timeline
     * @param array<string, mixed> $settings
     * @param list<array<string, mixed>> $adjustments
     * @return array<string, mixed>
     */
    private function computeDayByDay(
        array $emp,
        string $yearMonth,
        DateTimeImmutable $monthStartDt,
        array $attendanceMap,
        array $holidayMap,
        array $timeline,
        int $fallbackDailyPaise,
        array $settings,
        array $adjustments,
        int $reimbursementsPaise,
        DateTimeImmutable $utcRef
    ): array {
        $tzIst = new DateTimeZone('Asia/Kolkata');
        $todayIst = $utcRef->setTimezone($tzIst)->format('Y-m-d');
        $monthStart = $monthStartDt->format('Y-m-d');
        $monthEnd = $monthStartDt->format('Y-m-t');

        $joinedOn = $emp['joined_on'] ?: substr((string)($emp['created_at'] ?? $monthStart), 0, 10);
        if ($joinedOn === '') {
            $joinedOn = $monthStart;
        }
        $exitedOn = $emp['exited_on'] ?: null;
        $stateCode = $emp['holiday_state_code'] ?: ($emp['state'] ?: ($emp['city'] ?: null));

        $iterStart = $joinedOn > $monthStart ? $joinedOn : $monthStart;
        $iterEnd = $monthEnd;
        if ($exitedOn !== null && $exitedOn < $iterEnd) {
            $iterEnd = $exitedOn;
        }
        if ($yearMonth === substr($todayIst, 0, 7) && $todayIst < $iterEnd) {
            $iterEnd = $todayIst;
        } elseif ($yearMonth > substr($todayIst, 0, 7)) {
            $iterEnd = '0000-00-00';
        }

        $presentDays = 0;
        $halfDays = 0;
        $holidayDays = 0;
        $weeklyOffDays = 0;
        $absentDays = 0;
        $openDays = 0;
        $pendingReviewDays = 0;
        $days = [];
        $gross = Money::zero();

        $salIdx = 0;
        $salCount = count($timeline);
        $latestDailyPaise = $fallbackDailyPaise;

        if ($iterStart <= $iterEnd) {
            $cur = new DateTimeImmutable($iterStart, $tzIst);
            $endDt = new DateTimeImmutable($iterEnd, $tzIst);

            while ($cur <= $endDt) {
                $d = $cur->format('Y-m-d');
                $isSunday = ((int)$cur->format('w') === 0);
                $holidayName = $holidayMap[$d] ?? null;
                $isHoliday = ($holidayName !== null);

                // Resolve salary rate effective on THIS exact day D
                while ($salIdx + 1 < $salCount && $timeline[$salIdx + 1]['effective_from'] <= $d) {
                    $salIdx++;
                }
                if ($salCount > 0 && $timeline[$salIdx]['effective_from'] <= $d) {
                    $effectiveDailyPaise = (int)$timeline[$salIdx]['daily_paise'];
                    $latestDailyPaise = $effectiveDailyPaise;
                } else {
                    $effectiveDailyPaise = $fallbackDailyPaise;
                }

                $rec = $attendanceMap[$d] ?? null;
                $attId = $rec ? (int)$rec['id'] : null;
                $attStatus = $rec ? strtoupper((string)$rec['status']) : null;
                $earnedPaise = 0;

                if ($rec !== null) {
                    if ($attStatus === 'PRESENT') {
                        $reasonCode = 'PRESENT';
                        $earnedPaise = $effectiveDailyPaise;
                        $presentDays++;
                    } elseif ($attStatus === 'HALF_DAY') {
                        $reasonCode = 'HALF_DAY';
                        if ($settings['half_day_rule'] === 'FACTOR_BP') {
                            $earnedPaise = Money::ofPaise($effectiveDailyPaise)
                                ->multiplyBasisPoints((int)$settings['half_day_factor_bp'])
                                ->paise;
                        } else {
                            $earnedPaise = (int)$settings['half_day_flat_paise'];
                        }
                        $halfDays++;
                    } elseif ($attStatus === 'PENDING_REVIEW') {
                        $reasonCode = 'PENDING_REVIEW';
                        $earnedPaise = 0;
                        $pendingReviewDays++;
                    } elseif ($attStatus === 'OPEN') {
                        $reasonCode = 'OPEN';
                        $earnedPaise = 0;
                        $openDays++;
                    } elseif ($attStatus === 'WORKING') {
                        // Legacy unclosed WORKING status NEVER auto-pays a full day
                        $reasonCode = 'WORKING_UNPAID';
                        $earnedPaise = 0;
                        $openDays++;
                    } else {
                        // ABSENT or REJECTED explicit record
                        $reasonCode = $attStatus === 'REJECTED' ? 'REJECTED' : 'ABSENT';
                        $earnedPaise = 0;
                        $absentDays++;
                    }
                } elseif ($isHoliday && !$isSunday) {
                    $holidayDays++;
                    $reasonCode = 'HOLIDAY';
                    $earnedPaise = $settings['holiday_paid'] ? $effectiveDailyPaise : 0;
                } elseif ($isSunday) {
                    $weeklyOffDays++;
                    $reasonCode = 'WEEKLY_OFF';
                    $earnedPaise = $settings['weekly_off_paid'] ? $effectiveDailyPaise : 0;
                } else {
                    $absentDays++;
                    $reasonCode = 'ABSENT';
                    $earnedPaise = 0;
                }

                $gross = $gross->add(Money::ofPaise($earnedPaise));

                $days[] = [
                    'date' => $d,
                    'day_of_week' => $cur->format('D'),
                    'attendance_id' => $attId,
                    'attendance_status' => $attStatus,
                    'effective_daily_paise' => $effectiveDailyPaise,
                    'reason_code' => $reasonCode,
                    'earned_paise' => $earnedPaise,
                    'is_sunday' => $isSunday,
                    'is_holiday' => $isHoliday,
                    'holiday_name' => $holidayName,
                    'working_minutes' => $rec ? (int)($rec['working_minutes'] ?? 0) : 0,
                    'check_in_time' => $rec['check_in_time'] ?? null,
                    'check_out_time' => $rec['check_out_time'] ?? null,
                ];

                $cur = $cur->modify('+1 day');
            }
        }

        $adjTotal = Money::zero();
        foreach ($adjustments as $adj) {
            $adjTotal = $adjTotal->add(Money::ofPaise((int)$adj['amount_paise']));
        }
        $net = $gross->add($adjTotal);

        return [
            'employee_id' => (int)$emp['id'],
            'emp_id' => (string)$emp['emp_id'],
            'employee_name' => (string)$emp['name'],
            'month' => $yearMonth,
            'joined_on' => $joinedOn,
            'exited_on' => $exitedOn,
            'holiday_state_code' => $stateCode ?: null,
            'present_days' => $presentDays,
            'half_days' => $halfDays,
            'holiday_days' => $holidayDays,
            'weekly_off_days' => $weeklyOffDays,
            'absent_days' => $absentDays,
            'open_days' => $openDays,
            'pending_review_days' => $pendingReviewDays,
            'daily_salary_paise' => $latestDailyPaise,
            'gross_salary_paise' => $gross->paise,
            'adjustments_paise' => $adjTotal->paise,
            'net_salary_paise' => $net->paise,
            'total_salary_paise' => $net->paise,
            'approved_reimbursements_paise' => $reimbursementsPaise,
            'rule_version' => $settings,
            'days' => $days,
            'adjustments' => $adjustments,
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatFallbackAttendanceRow(array $row): array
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
            'check_in_lat' => isset($row['check_in_lat']) && $row['check_in_lat'] !== null ? (float)$row['check_in_lat'] : null,
            'check_in_lng' => isset($row['check_in_lng']) && $row['check_in_lng'] !== null ? (float)$row['check_in_lng'] : null,
            'check_in_distance' => isset($row['check_in_distance']) && $row['check_in_distance'] !== null ? (float)$row['check_in_distance'] : null,
            'check_out_lat' => isset($row['check_out_lat']) && $row['check_out_lat'] !== null ? (float)$row['check_out_lat'] : null,
            'check_out_lng' => isset($row['check_out_lng']) && $row['check_out_lng'] !== null ? (float)$row['check_out_lng'] : null,
            'check_out_distance' => isset($row['check_out_distance']) && $row['check_out_distance'] !== null ? (float)$row['check_out_distance'] : null,
            'working_minutes' => (int)($row['working_minutes'] ?? 0),
            'earned_salary_paise' => PaiseConverter::fromDecimalString((string)($row['earned_salary'] ?? '0')),
            'client_uuid' => $row['client_uuid'] ?? null,
            'captured_at' => $row['captured_at'] ?? null,
            'gps_accuracy_m' => isset($row['gps_accuracy_m']) && $row['gps_accuracy_m'] !== null ? (float)$row['gps_accuracy_m'] : null,
            'is_mock_location' => isset($row['is_mock_location']) && (int)$row['is_mock_location'] === 1,
            'device_id' => $row['device_id'] ?? null,
            'app_version' => $row['app_version'] ?? null,
            'source' => $row['source'] ?? null,
            'geofence_skipped' => isset($row['geofence_skipped']) && (int)$row['geofence_skipped'] === 1,
            'review_flags' => $flags,
            'review_reason' => $row['review_reason'] ?? null,
            'reviewed_by' => isset($row['reviewed_by']) && $row['reviewed_by'] !== null ? (int)$row['reviewed_by'] : null,
            'reviewed_at' => $row['reviewed_at'] ?? null,
        ];
    }
}
