<?php

declare(strict_types=1);

namespace App\Services;

use App\Money\Money;
use Dompdf\Dompdf;
use Dompdf\Options;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

/**
 * Generates server-authoritative payroll exports (CSV / XLSX via PhpSpreadsheet)
 * and employee payslips (PDF via Dompdf) from PayrollService outputs cleanly with zero float math.
 */
final class PayrollExportService
{
    public function __construct(private readonly PayrollService $payrollService)
    {
    }

    /**
     * @return array{content: string, content_type: string, filename: string}
     */
    public function exportMonthlyPayroll(string $yearMonth, string $format = 'xlsx', ?string $state = null): array
    {
        $summary = $this->payrollService->getPayrollSummary($yearMonth, $state);
        $employees = $summary['employees'] ?? [];
        $safeState = ($state !== null && trim($state) !== '') ? '_' . preg_replace('/[^a-zA-Z0-9_-]/', '_', $state) : '';

        if (strtolower($format) === 'csv') {
            $fh = fopen('php://temp', 'r+');
            if ($fh === false) {
                return ['content' => '', 'content_type' => 'text/csv; charset=utf-8', 'filename' => "Payroll_{$yearMonth}{$safeState}.csv"];
            }
            fputcsv($fh, [
                'Emp ID', 'Employee Name', 'State', 'Holiday State',
                'Present Days', 'Half Days', 'Holidays', 'Absent Days', 'Pending Review',
                'Gross Salary (INR)', 'Adjustments (INR)', 'Net Salary (INR)', 'Approved Reimbursements (INR)',
                'Period Status',
            ]);
            foreach ($employees as $emp) {
                fputcsv($fh, [
                    $emp['emp_id'],
                    $emp['employee_name'],
                    $emp['state'] ?? '',
                    $emp['holiday_state_code'] ?? '',
                    $emp['present_days'],
                    $emp['half_days'],
                    $emp['holiday_days'],
                    $emp['absent_days'],
                    $emp['pending_review_days'],
                    Money::ofPaise((int)$emp['gross_salary_paise'])->toDecimalString(),
                    Money::ofPaise((int)$emp['adjustments_paise'])->toDecimalString(),
                    Money::ofPaise((int)$emp['net_salary_paise'])->toDecimalString(),
                    Money::ofPaise((int)$emp['approved_reimbursements_paise'])->toDecimalString(),
                    $summary['period_status'],
                ]);
            }
            rewind($fh);
            $csv = (string)stream_get_contents($fh);
            fclose($fh);

            return [
                'content' => $csv,
                'content_type' => 'text/csv; charset=utf-8',
                'filename' => "Payroll_{$yearMonth}{$safeState}.csv",
            ];
        }

        // XLSX workbook built via PhpSpreadsheet
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Payroll_' . $yearMonth);

        $headers = [
            'Emp ID', 'Employee Name', 'State', 'Holiday State',
            'Present', 'Half Day', 'Holidays', 'Absent', 'Pending Review',
            'Gross (INR)', 'Adjustments (INR)', 'Net Salary (INR)', 'Reimbursements (INR)',
        ];

        $sheet->mergeCells('A1:M1');
        $sheet->setCellValue('A1', "CRONS PAYROLL REGISTER — {$yearMonth} ({$summary['period_status']})");
        $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(12)->getColor()->setARGB('FFFFFFFF');
        $sheet->getStyle('A1')->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FF3E0F8D');
        $sheet->getStyle('A1')->getAlignment()->setHorizontal(Alignment::HORIZONTAL_LEFT);
        $sheet->getRowDimension(1)->setRowHeight(24);

        foreach ($headers as $colIdx => $label) {
            $colLetter = chr(ord('A') + $colIdx);
            $sheet->setCellValue("{$colLetter}2", $label);
            $sheet->getColumnDimension($colLetter)->setAutoSize(true);
        }
        $sheet->getStyle('A2:M2')->getFont()->setBold(true);
        $sheet->getStyle('A2:M2')->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setARGB('FFF4F4F5');

        $rowNum = 3;
        foreach ($employees as $emp) {
            $sheet->setCellValue("A{$rowNum}", (string)$emp['emp_id']);
            $sheet->setCellValue("B{$rowNum}", (string)$emp['employee_name']);
            $sheet->setCellValue("C{$rowNum}", (string)($emp['state'] ?? ''));
            $sheet->setCellValue("D{$rowNum}", (string)($emp['holiday_state_code'] ?? ''));
            $sheet->setCellValue("E{$rowNum}", (int)$emp['present_days']);
            $sheet->setCellValue("F{$rowNum}", (int)$emp['half_days']);
            $sheet->setCellValue("G{$rowNum}", (int)$emp['holiday_days']);
            $sheet->setCellValue("H{$rowNum}", (int)$emp['absent_days']);
            $sheet->setCellValue("I{$rowNum}", (int)$emp['pending_review_days']);
            $sheet->setCellValue("J{$rowNum}", Money::ofPaise((int)$emp['gross_salary_paise'])->toDecimalString());
            $sheet->setCellValue("K{$rowNum}", Money::ofPaise((int)$emp['adjustments_paise'])->toDecimalString());
            $sheet->setCellValue("L{$rowNum}", Money::ofPaise((int)$emp['net_salary_paise'])->toDecimalString());
            $sheet->setCellValue("M{$rowNum}", Money::ofPaise((int)$emp['approved_reimbursements_paise'])->toDecimalString());
            $rowNum++;
        }

        // Totals footer row
        $totals = $summary['totals'] ?? [];
        $sheet->setCellValue("A{$rowNum}", 'TOTAL');
        $sheet->setCellValue("J{$rowNum}", Money::ofPaise((int)($totals['gross_salary_paise'] ?? 0))->toDecimalString());
        $sheet->setCellValue("K{$rowNum}", Money::ofPaise((int)($totals['adjustments_paise'] ?? 0))->toDecimalString());
        $sheet->setCellValue("L{$rowNum}", Money::ofPaise((int)($totals['net_salary_paise'] ?? 0))->toDecimalString());
        $sheet->setCellValue("M{$rowNum}", Money::ofPaise((int)($totals['approved_reimbursements_paise'] ?? 0))->toDecimalString());
        $sheet->getStyle("A{$rowNum}:M{$rowNum}")->getFont()->setBold(true);

        $writer = new Xlsx($spreadsheet);
        $temp = fopen('php://temp', 'r+');
        if ($temp === false) {
            return ['content' => '', 'content_type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'filename' => "Payroll_{$yearMonth}{$safeState}.xlsx"];
        }
        $writer->save($temp);
        rewind($temp);
        $xlsx = (string)stream_get_contents($temp);
        fclose($temp);

        return [
            'content' => $xlsx,
            'content_type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'filename' => "Payroll_{$yearMonth}{$safeState}.xlsx",
        ];
    }

    /**
     * @return array{content: string, content_type: string, filename: string}
     */
    public function generatePayslipPdf(int $employeeId, string $yearMonth): array
    {
        $report = $this->payrollService->calculateEmployeeMonth($employeeId, $yearMonth);
        $empCode = htmlspecialchars((string)($report['emp_id'] ?? "EMP-{$employeeId}"));
        $empName = htmlspecialchars((string)($report['employee_name'] ?? 'Employee'));
        $state = htmlspecialchars((string)($report['holiday_state_code'] ?? 'Not Configured'));
        $status = htmlspecialchars((string)($report['period_status'] ?? 'OPEN'));
        $asOf = htmlspecialchars((string)($report['as_of'] ?? ''));

        $grossStr = 'Rs. ' . Money::ofPaise((int)$report['gross_salary_paise'])->toDecimalString();
        $adjStr = 'Rs. ' . Money::ofPaise((int)$report['adjustments_paise'])->toDecimalString();
        $netStr = 'Rs. ' . Money::ofPaise((int)$report['net_salary_paise'])->toDecimalString();
        $reimbStr = 'Rs. ' . Money::ofPaise((int)$report['approved_reimbursements_paise'])->toDecimalString();
        $dailyStr = 'Rs. ' . Money::ofPaise((int)$report['daily_salary_paise'])->toDecimalString();

        $daysRows = '';
        foreach (($report['days'] ?? []) as $day) {
            $dt = htmlspecialchars((string)$day['date']);
            $code = htmlspecialchars((string)$day['reason_code']);
            $note = htmlspecialchars((string)($day['holiday_name'] ?? ''));
            $rate = Money::ofPaise((int)($day['daily_paise'] ?? 0))->toDecimalString();
            $earned = Money::ofPaise((int)($day['earned_paise'] ?? 0))->toDecimalString();
            $daysRows .= "<tr><td>{$dt}</td><td>{$code}</td><td>{$note}</td><td style=\"text-align:right\">{$rate}</td><td style=\"text-align:right\">{$earned}</td></tr>";
        }

        $adjRows = '';
        foreach (($report['adjustments'] ?? []) as $adj) {
            $reason = htmlspecialchars((string)$adj['reason']);
            $amt = Money::ofPaise((int)$adj['amount_paise'])->toDecimalString();
            $adjRows .= "<tr><td>{$reason}</td><td style=\"text-align:right\">Rs. {$amt}</td></tr>";
        }
        $adjSection = $adjRows !== ''
            ? '<h3>Adjustments</h3><table><thead><tr><th>Reason</th><th style="text-align:right">Amount</th></tr></thead><tbody>' . $adjRows . '</tbody></table>'
            : '';

        $html = <<<HTML
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  body { font-family: Helvetica, Arial, sans-serif; font-size: 11px; color: #18181b; }
  h1 { margin: 0 0 4px; font-size: 16px; color: #3e0f8d; }
  h3 { margin: 14px 0 6px; font-size: 12px; color: #27272a; }
  .meta { margin-bottom: 12px; color: #52525b; font-size: 10px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { border: 1px solid #d4d4d8; padding: 5px 7px; text-align: left; }
  th { background: #f4f4f5; font-size: 10px; text-transform: uppercase; }
  .totals td { font-weight: bold; }
</style>
</head>
<body>
  <h1>Crons Workforce Payslip — {$yearMonth}</h1>
  <div class="meta">Employee: <strong>{$empName}</strong> ({$empCode}) &bull; State: {$state} &bull; Period Status: {$status} &bull; As of: {$asOf}</div>
  <table>
    <tbody>
      <tr><td>Base Daily Rate</td><td style="text-align:right">{$dailyStr}</td><td>Present Days</td><td style="text-align:right">{$report['present_days']}</td></tr>
      <tr><td>Half Days</td><td style="text-align:right">{$report['half_days']}</td><td>Paid State Holidays</td><td style="text-align:right">{$report['holiday_days']}</td></tr>
      <tr><td>Weekly Offs</td><td style="text-align:right">{$report['weekly_off_days']}</td><td>Absent Days</td><td style="text-align:right">{$report['absent_days']}</td></tr>
    </tbody>
  </table>
  <table class="totals">
    <tbody>
      <tr><td>Gross Salary Earned</td><td style="text-align:right">{$grossStr}</td></tr>
      <tr><td>Payroll Adjustments</td><td style="text-align:right">{$adjStr}</td></tr>
      <tr><td>Net Payable Salary</td><td style="text-align:right">{$netStr}</td></tr>
      <tr><td>Approved Expense Reimbursements (Separate Line)</td><td style="text-align:right">{$reimbStr}</td></tr>
    </tbody>
  </table>
  {$adjSection}
  <h3>Daily Breakdown</h3>
  <table>
    <thead><tr><th>Date</th><th>Reason Code</th><th>Holiday / Note</th><th style="text-align:right">Rate (INR)</th><th style="text-align:right">Earned (INR)</th></tr></thead>
    <tbody>{$daysRows}</tbody>
  </table>
</body>
</html>
HTML;

        $options = new Options();
        $options->set('defaultFont', 'Helvetica');
        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($html);
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        $safeCode = preg_replace('/[^a-zA-Z0-9_-]/', '_', (string)($report['emp_id'] ?? $employeeId));
        return [
            'content' => (string)$dompdf->output(),
            'content_type' => 'application/pdf',
            'filename' => "Payslip_{$safeCode}_{$yearMonth}.pdf",
        ];
    }
}
