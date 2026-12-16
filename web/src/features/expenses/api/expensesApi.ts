import type {
  CreateExpensePayload,
  Expense,
  ExpenseStatus,
  GenericSuccessResponse,
  PaginatedExpensesResponse,
} from '@crons/shared';
import { v1Api } from '../../../utils/api';

export async function fetchMyExpenses(): Promise<Expense[]> {
  const res = await v1Api.get<PaginatedExpensesResponse>('/me/expenses', {
    params: { per_page: 50 },
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function createMyExpense(
  payload: CreateExpensePayload,
  idempotencyKey?: string,
): Promise<{ success: boolean; expense?: Expense }> {
  const res = await v1Api.post<{ success: boolean; expense?: Expense }>('/me/expenses', payload, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });
  return res.data;
}

export async function fetchAllExpenses({
  status = 'ALL',
}: { status?: ExpenseStatus | 'ALL' } = {}): Promise<Expense[]> {
  const res = await v1Api.get<PaginatedExpensesResponse>('/expenses', {
    params: {
      per_page: 200,
      status: status && status !== 'ALL' ? status : undefined,
    },
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function updateExpenseStatus({
  id,
  status,
}: {
  id: number;
  status: ExpenseStatus;
}): Promise<GenericSuccessResponse> {
  const res = await v1Api.put<GenericSuccessResponse>(`/expenses/${id}/status`, { status });
  return res.data;
}
