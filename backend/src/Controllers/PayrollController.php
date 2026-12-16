<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Services\HolidayService;
use App\Services\PayrollExportService;
use App\Services\PayrollService;
use DateTimeImmutable;
use DateTimeZone;

/**
 * Thin v1 Payroll & Holiday controller (zero SQL).
 */
final class PayrollController
{
    public function __construct(
        private readonly PayrollService $payrollService,
        private readonly HolidayService $holidayService,
        private readonly ?PayrollExportService $exportService = null
    ) {
    }

    public function getSummary(Request $request): Response
    {
        $month = isset($request->query['month']) && $request->query['month'] !== ''
            ? trim((string)$request->query['month'])
            : (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m');
        $state = isset($request->query['state']) && trim((string)$request->query['state']) !== ''
            ? trim((string)$request->query['state'])
            : null;

        return Response::ok($this->payrollService->getPayrollSummary($month, $state));
    }

    public function getSettings(Request $request): Response
    {
        return Response::ok($this->payrollService->getSettings());
    }

    public function updateSettings(Request $request): Response
    {
        $updated = $this->payrollService->updateSettings($request->body(), (int)$request->auth()->userId);
        return Response::ok($updated);
    }

    public function listSalaryHistory(Request $request): Response
    {
        $empId = WorkforceController::positiveIntParam($request, 'id');
        return Response::ok($this->payrollService->listEmployeeSalaryHistory($empId));
    }

    public function createSalaryHistory(Request $request): Response
    {
        $empId = WorkforceController::positiveIntParam($request, 'id');
        $body = $request->body();
        $entry = $this->payrollService->addSalaryHistoryEntry(
            employeeId: $empId,
            dailyPaise: (int)$body['daily_paise'],
            effectiveFrom: (string)$body['effective_from'],
            reason: (string)$body['reason'],
            actorAdminId: (int)$request->auth()->userId
        );
        return Response::created($entry);
    }

    public function createAdjustment(Request $request): Response
    {
        $body = $request->body();
        $created = $this->payrollService->addAdjustment(
            employeeId: (int)$body['employee_id'],
            yearMonth: (string)$body['year_month'],
            amountPaise: (int)$body['amount_paise'],
            reason: (string)$body['reason'],
            actorAdminId: (int)$request->auth()->userId
        );
        return Response::created($created);
    }

    public function lockPeriod(Request $request): Response
    {
        $yearMonth = (string)($request->routeParams['year_month'] ?? '');
        $body = $request->body();
        $reason = isset($body['reason']) ? (string)$body['reason'] : null;
        $summary = $this->payrollService->lockPeriod($yearMonth, (int)$request->auth()->userId, $reason);
        return Response::ok($summary);
    }

    public function unlockPeriod(Request $request): Response
    {
        $yearMonth = (string)($request->routeParams['year_month'] ?? '');
        $body = $request->body();
        $this->payrollService->unlockPeriod($yearMonth, (int)$request->auth()->userId, (string)$body['reason']);
        return Response::ok([
            'success' => true,
            'message' => "Payroll period {$yearMonth} unlocked.",
        ]);
    }

    public function listHolidays(Request $request): Response
    {
        $yearParam = $request->query['year'] ?? null;
        if ($yearParam !== null && $yearParam !== '') {
            $parsed = filter_var($yearParam, FILTER_VALIDATE_INT);
            if ($parsed === false || $parsed < 2020 || $parsed > 2100) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'year must be between 2020 and 2100.');
            }
            $year = (int)$parsed;
        } else {
            $year = (int)(new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y');
        }

        $stateCode = isset($request->query['state_code']) ? (string)$request->query['state_code'] : null;
        return Response::ok($this->holidayService->listHolidays($year, $stateCode));
    }

    public function importHolidaysCsv(Request $request): Response
    {
        $body = $request->body();
        $replaceYear = isset($body['replace_year']) ? (int)$body['replace_year'] : null;
        $res = $this->holidayService->importCsv((string)$body['csv'], $replaceYear, (int)$request->auth()->userId);
        return Response::ok($res);
    }

    public function exportPayroll(Request $request): Response
    {
        $exporter = $this->exportService ?? new PayrollExportService($this->payrollService);
        $month = isset($request->query['month']) && $request->query['month'] !== ''
            ? trim((string)$request->query['month'])
            : (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m');
        $format = isset($request->query['format']) && $request->query['format'] !== ''
            ? strtolower(trim((string)$request->query['format']))
            : 'xlsx';
        if (!in_array($format, ['csv', 'xlsx'], true)) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'format must be csv or xlsx.');
        }
        $state = isset($request->query['state']) && trim((string)$request->query['state']) !== ''
            ? trim((string)$request->query['state'])
            : null;

        $file = $exporter->exportMonthlyPayroll($month, $format, $state);
        return Response::binary(200, $file['content'], [
            'Content-Type' => $file['content_type'],
            'Content-Disposition' => 'attachment; filename="' . $file['filename'] . '"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function downloadPayslipPdf(Request $request): Response
    {
        $exporter = $this->exportService ?? new PayrollExportService($this->payrollService);
        $employeeId = WorkforceController::positiveIntParam($request, 'id');
        $month = isset($request->query['month']) && $request->query['month'] !== ''
            ? trim((string)$request->query['month'])
            : (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m');

        $file = $exporter->generatePayslipPdf($employeeId, $month);
        return Response::binary(200, $file['content'], [
            'Content-Type' => $file['content_type'],
            'Content-Disposition' => 'attachment; filename="' . $file['filename'] . '"',
            'Cache-Control' => 'private, no-store',
        ]);
    }
}
