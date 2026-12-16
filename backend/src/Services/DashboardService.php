<?php

declare(strict_types=1);

namespace App\Services;

use App\Repositories\DashboardRepository;
use DateTimeImmutable;
use DateTimeZone;

/**
 * Single authoritative aggregator for the 1366x768 single-screen admin dashboard.
 * Reuses PayrollService, HolidayService, and LocationService so clients compute zero metrics.
 */
final class DashboardService
{
    public function __construct(
        private readonly DashboardRepository $dashRepo,
        private readonly PayrollService $payrollService,
        private readonly HolidayService $holidayService,
        private readonly LocationService $locationService
    ) {
    }

    /**
     * @return array<string, mixed>
     */
    public function getOverview(?DateTimeImmutable $nowUtc = null): array
    {
        $utcRef = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('UTC'));
        $istDt = $utcRef->setTimezone(new DateTimeZone('Asia/Kolkata'));
        $todayIst = $istDt->format('Y-m-d');
        $monthIst = $istDt->format('Y-m');
        $asOfIst = $istDt->format(DATE_ATOM);

        $activeEmployees = $this->dashRepo->countActiveEmployees();
        $liveRows = $this->dashRepo->listTodayAttendanceRows($todayIst);

        $presentToday = 0;
        $checkedInNow = 0;
        foreach ($liveRows as $r) {
            $status = $r['status'];
            if (in_array($status, ['OPEN', 'WORKING', 'PRESENT', 'HALF_DAY'], true)) {
                $presentToday++;
            }
            if ($status === 'OPEN' || $status === 'WORKING') {
                $checkedInNow++;
            }
        }

        $payrollSummary = $this->payrollService->getPayrollSummary($monthIst, null, $utcRef);
        $payrollAccruedPaise = (int)($payrollSummary['totals']['net_salary_paise'] ?? 0);
        $payrollAsOf = (string)($payrollSummary['as_of'] ?? $asOfIst);

        $pendingReview = $this->dashRepo->countPendingReviewAttendance();
        $pendingExpenses = $this->dashRepo->countPendingExpenses();
        $unverifiedSites = $this->dashRepo->countUnverifiedSites();
        $unassignedSites = $this->dashRepo->countUnassignedSites();
        $holidayAlert = $this->holidayService->buildMissingNextYearAlert($utcRef);
        $missingHolidays = !empty($holidayAlert['show_alert']);

        $needsAttentionCount = $pendingReview + $pendingExpenses + $unverifiedSites + $unassignedSites + ($missingHolidays ? 1 : 0);

        $liveLoc = $this->locationService->getLiveLocations(null, null, 'ALL', null, $utcRef);
        $locPayload = $liveLoc['payload'] ?? ['total' => 0, 'live_count' => 0, 'stale_count' => 0];

        return [
            'as_of' => $asOfIst,
            'today_ist' => $todayIst,
            'month' => $monthIst,
            'active_employees' => $activeEmployees,
            'present_today' => $presentToday,
            'checked_in_now' => $checkedInNow,
            'payroll_accrued_month_paise' => $payrollAccruedPaise,
            'payroll_as_of' => $payrollAsOf,
            'needs_attention' => [
                'total_count' => $needsAttentionCount,
                'pending_review_attendance' => $pendingReview,
                'pending_expenses' => $pendingExpenses,
                'unverified_sites' => $unverifiedSites,
                'unassigned_sites' => $unassignedSites,
                'missing_holidays' => $missingHolidays,
                'missing_holidays_year' => $missingHolidays ? (int)($holidayAlert['target_year'] ?? 0) : null,
                'missing_holidays_message' => $missingHolidays ? (string)($holidayAlert['message'] ?? '') : null,
            ],
            'locations_snapshot' => [
                'tracked_count' => (int)($locPayload['total'] ?? 0),
                'live_count' => (int)($locPayload['live_count'] ?? 0),
                'stale_count' => (int)($locPayload['stale_count'] ?? 0),
            ],
            'live_attendance' => $liveRows,
        ];
    }
}
