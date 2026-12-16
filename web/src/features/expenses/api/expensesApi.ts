import type {
  CreateExpensePayload,
  Expense,
  ExpenseStatus,
  GenericSuccessResponse,
} from '@crons/shared';
import { v1Api, fetchAllPaginated } from '../../../utils/api';

export async function fetchMyExpenses(): Promise<Expense[]> {
  return fetchAllPaginated<Expense>('/me/expenses');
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
  return fetchAllPaginated<Expense>('/expenses', {
    status: status && status !== 'ALL' ? status : undefined,
  });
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
