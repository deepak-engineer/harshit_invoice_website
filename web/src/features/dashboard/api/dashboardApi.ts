import type { DashboardOverviewResponse } from '@crons/shared';
import { v1Api } from '../../../utils/api';

export async function fetchDashboardOverview(): Promise<DashboardOverviewResponse> {
  const res = await v1Api.get<DashboardOverviewResponse>('/admin/dashboard/overview');
  return res.data;
}
