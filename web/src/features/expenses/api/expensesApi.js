import { v1Api } from '../../../utils/api';

export async function fetchMyExpenses() {
  const res = await v1Api.get('/me/expenses', { params: { per_page: 50 } });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function createMyExpense(payload, idempotencyKey) {
  const res = await v1Api.post('/me/expenses', payload, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });
  return res.data;
}

export async function fetchAllExpenses({ status = 'ALL' } = {}) {
  const res = await v1Api.get('/expenses', {
    params: {
      per_page: 200,
      status: status && status !== 'ALL' ? status : undefined,
    },
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function updateExpenseStatus({ id, status }) {
  const res = await v1Api.put(`/expenses/${id}/status`, { status });
  return res.data;
}
