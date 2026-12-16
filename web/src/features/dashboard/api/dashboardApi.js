import { v1Api } from '../../../utils/api';

export async function fetchDashboardOverview() {
  const res = await v1Api.get('/admin/dashboard/overview');
  return res.data;
}
