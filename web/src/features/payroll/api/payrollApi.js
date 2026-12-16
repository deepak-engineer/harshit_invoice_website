import { v1Api } from '../../../utils/api';

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function fetchPayrollSummary(month, state) {
  const res = await v1Api.get('/payroll/summary', {
    params: { month, state: state || undefined },
  });
  return res.data;
}

export async function fetchEmployeeSalaryDetail(employeeId, month) {
  const res = await v1Api.get(`/employees/${employeeId}/salary`, {
    params: { month },
  });
  return res.data;
}

export async function fetchHolidaysForYear(year, state) {
  const res = await v1Api.get('/holidays', {
    params: { year, state_code: state || undefined },
  });
  return res.data;
}

export async function createPayrollAdjustment(payload) {
  const key = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `adj-${Date.now()}`;
  const res = await v1Api.post('/payroll/adjustments', payload, {
    headers: { 'Idempotency-Key': key },
  });
  return res.data;
}

export async function lockPayrollPeriod(yearMonth, reason) {
  const res = await v1Api.post(`/payroll/periods/${yearMonth}/lock`, reason ? { reason } : {});
  return res.data;
}

export async function unlockPayrollPeriod(yearMonth, reason) {
  const res = await v1Api.post(`/payroll/periods/${yearMonth}/unlock`, { reason });
  return res.data;
}

export async function updatePayrollSettings(payload) {
  const res = await v1Api.put('/payroll/settings', payload);
  return res.data;
}

export async function importHolidaysCsv(payload) {
  const res = await v1Api.post('/holidays/import-csv', payload);
  return res.data;
}

export async function downloadPayrollWorkbook(month, format, state) {
  const res = await v1Api.get('/payroll/export', {
    params: { month, format, state: state || undefined },
    responseType: 'blob',
  });
  const ext = format === 'csv' ? 'csv' : 'xlsx';
  triggerBlobDownload(res.data, `Payroll_${month}.${ext}`);
}

export async function downloadPayslipPdf(employeeId, empCode, month) {
  const res = await v1Api.get(`/employees/${employeeId}/payslip.pdf`, {
    params: { month },
    responseType: 'blob',
  });
  triggerBlobDownload(res.data, `Payslip_${empCode || employeeId}_${month}.pdf`);
}
