import type {
  AttendanceRecord,
  AttendanceReviewPayload,
  AttendanceStatusOverridePayload,
  GenericSuccessResponse,
} from '@crons/shared';
import { v1Api, fetchAllPaginated } from '../../../utils/api';

export interface AttendanceListParams {
  month?: string;
  date?: string;
  status?: string;
}

export async function fetchAttendanceReviewQueue(month?: string): Promise<AttendanceRecord[]> {
  return fetchAllPaginated<AttendanceRecord>('/admin/attendance/review-queue', {
    month: month || undefined,
  });
}

export async function fetchAttendanceList({
  month,
  date,
  status,
}: AttendanceListParams): Promise<AttendanceRecord[]> {
  return fetchAllPaginated<AttendanceRecord>('/admin/attendance/list', {
    month: date ? undefined : month,
    date: date || undefined,
    status: status && status !== 'ALL' ? status : undefined,
  });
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
    '/admin/attendance/status',
    payload,
  );
  return res.data;
}

export async function deleteAttendanceRecord(attendanceId: number): Promise<GenericSuccessResponse> {
  const res = await v1Api.delete<GenericSuccessResponse>(`/admin/attendance/${attendanceId}`);
  return res.data;
}
