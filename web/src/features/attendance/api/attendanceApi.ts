import type {
  AttendanceRecord,
  AttendanceReviewPayload,
  AttendanceStatusOverridePayload,
  GenericSuccessResponse,
  PaginatedAttendanceResponse,
} from '@crons/shared';
import { v1Api } from '../../../utils/api';

export interface AttendanceListParams {
  month?: string;
  date?: string;
  status?: string;
}

export async function fetchAttendanceReviewQueue(month?: string): Promise<AttendanceRecord[]> {
  const res = await v1Api.get<PaginatedAttendanceResponse>('/admin/attendance/review-queue', {
    params: { month: month || undefined, per_page: 100 },
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function fetchAttendanceList({
  month,
  date,
  status,
}: AttendanceListParams): Promise<AttendanceRecord[]> {
  const res = await v1Api.get<PaginatedAttendanceResponse>('/admin/attendance/list', {
    params: {
      month: date ? undefined : month,
      date: date || undefined,
      status: status && status !== 'ALL' ? status : undefined,
      per_page: 100,
    },
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function reviewAttendanceRecord(
  attendanceId: number,
  payload: AttendanceReviewPayload,
): Promise<{ success: boolean; attendance?: AttendanceRecord }> {
  const res = await v1Api.put<{ success: boolean; attendance?: AttendanceRecord }>(
    `/admin/attendance/${attendanceId}/review`,
    payload,
  );
  return res.data;
}

export async function overrideAttendanceStatus(
  payload: AttendanceStatusOverridePayload,
): Promise<{ success: boolean; attendance?: AttendanceRecord }> {
  const res = await v1Api.put<{ success: boolean; attendance?: AttendanceRecord }>(
    '/admin/attendance/override',
    payload,
  );
  return res.data;
}

export async function deleteAttendanceRecord(attendanceId: number): Promise<GenericSuccessResponse> {
  const res = await v1Api.delete<GenericSuccessResponse>(`/admin/attendance/${attendanceId}`);
  return res.data;
}
