import { v1Api } from '../../../utils/api';

export async function fetchAttendanceReviewQueue(month) {
  const res = await v1Api.get('/admin/attendance/review-queue', {
    params: { month: month || undefined, per_page: 100 },
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function fetchAttendanceList({ month, date, status }) {
  const res = await v1Api.get('/admin/attendance/list', {
    params: {
      month: date ? undefined : month,
      date: date || undefined,
      status: status && status !== 'ALL' ? status : undefined,
      per_page: 100,
    },
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function reviewAttendanceRecord(attendanceId, payload) {
  const res = await v1Api.put(`/admin/attendance/${attendanceId}/review`, payload);
  return res.data;
}

export async function overrideAttendanceStatus(payload) {
  const res = await v1Api.put('/admin/attendance/override', payload);
  return res.data;
}

export async function deleteAttendanceRecord(attendanceId) {
  const res = await v1Api.delete(`/admin/attendance/${attendanceId}`);
  return res.data;
}
