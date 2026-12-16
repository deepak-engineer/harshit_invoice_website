import type {
  CreatePayrollAdjustmentPayload,
  HolidaysResponse,
  ImportHolidaysCsvPayload,
  ImportHolidaysCsvResponse,
  PayrollAdjustment,
  PayrollRuleVersion,
  PayrollSummaryResponse,
  SalaryReportResponse,
  UpdatePayrollSettingsPayload,
} from '@crons/shared';
import { v1Api } from '../../../utils/api';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function fetchPayrollSummary(month: string, state?: string): Promise<PayrollSummaryResponse> {
  const res = await v1Api.get<PayrollSummaryResponse>('/payroll/summary', {
    params: { month, state: state || undefined },
  });
  return res.data;
}

export async function fetchEmployeeSalaryDetail(employeeId: number, month: string): Promise<SalaryReportResponse> {
  const res = await v1Api.get<SalaryReportResponse>(`/employees/${employeeId}/salary`, {
    params: { month },
  });
  return res.data;
}

export async function fetchHolidaysForYear(year: number, state?: string): Promise<HolidaysResponse> {
  const res = await v1Api.get<HolidaysResponse>('/holidays', {
    params: { year, state_code: state || undefined },
  });
  return res.data;
}

export async function createPayrollAdjustment(
  payload: CreatePayrollAdjustmentPayload,
): Promise<{ success?: boolean; adjustment?: PayrollAdjustment }> {
  const key =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `adj-${Date.now()}`;
  const res = await v1Api.post<{ success?: boolean; adjustment?: PayrollAdjustment }>(
    '/payroll/adjustments',
    payload,
    {
      headers: { 'Idempotency-Key': key },
    },
  );
  return res.data;
}

export async function lockPayrollPeriod(yearMonth: string, reason?: string): Promise<{ success?: boolean }> {
  const res = await v1Api.post<{ success?: boolean }>(
    `/payroll/periods/${yearMonth}/lock`,
    reason ? { reason } : {},
  );
  return res.data;
}

export async function unlockPayrollPeriod(yearMonth: string, reason: string): Promise<{ success?: boolean }> {
  const res = await v1Api.post<{ success?: boolean }>(`/payroll/periods/${yearMonth}/unlock`, { reason });
  return res.data;
}

export async function updatePayrollSettings(
  payload: UpdatePayrollSettingsPayload,
): Promise<{ success?: boolean; settings?: PayrollRuleVersion }> {
  const res = await v1Api.put<{ success?: boolean; settings?: PayrollRuleVersion }>('/payroll/settings', payload);
  return res.data;
}

export async function importHolidaysCsv(payload: ImportHolidaysCsvPayload): Promise<ImportHolidaysCsvResponse> {
  const res = await v1Api.post<ImportHolidaysCsvResponse>('/holidays/import-csv', payload);
  return res.data;
}

export async function downloadPayrollWorkbook(
  month: string,
  format: 'csv' | 'xlsx',
  state?: string,
): Promise<void> {
  const res = await v1Api.get<Blob>('/payroll/export', {
    params: { month, format, state: state || undefined },
    responseType: 'blob',
  });
  const ext = format === 'csv' ? 'csv' : 'xlsx';
  triggerBlobDownload(res.data, `Payroll_${month}.${ext}`);
}

export async function downloadPayslipPdf(
  employeeId: number,
  empCode: string | undefined,
  month: string,
): Promise<void> {
  const res = await v1Api.get<Blob>(`/employees/${employeeId}/payslip.pdf`, {
    params: { month },
    responseType: 'blob',
  });
  triggerBlobDownload(res.data, `Payslip_${empCode || employeeId}_${month}.pdf`);
}
