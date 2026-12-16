import {
  decodePolyline,
  type EmployeeTrailResponse,
  type LatLng,
  type LiveLocationsResponse,
  type PaginatedSitesResponse,
  type RouteResponse,
  type SiteSummary,
  type TeamSummary,
  type TeamsListResponse,
} from '@crons/shared';
import { v1Api } from '../../../utils/api';

export interface LiveLocationsQueryArgs {
  teamId?: string;
  state?: string;
  status?: string;
  etag?: string | null;
}

export interface LiveLocationsFetchResult {
  notModified: boolean;
  etag: string | null;
  data: LiveLocationsResponse | null;
}

export type RouteWithDecodedPoints = RouteResponse & {
  decodedPoints: LatLng[];
};

export async function fetchLiveLocationsWithEtag({
  teamId,
  state,
  status,
  etag,
}: LiveLocationsQueryArgs): Promise<LiveLocationsFetchResult> {
  const headers = etag ? { 'If-None-Match': etag } : {};
  const res = await v1Api.get<LiveLocationsResponse>('/admin/locations/live', {
    params: {
      team_id: teamId || undefined,
      state: state || undefined,
      status: status && status !== 'ALL' ? status : undefined,
    },
    headers,
    validateStatus: (s) => s === 200 || s === 304,
  });

  const rawEtag: unknown = res.headers?.etag;
  const nextEtag = (typeof rawEtag === 'string' && rawEtag.length > 0 ? rawEtag : etag) ?? null;
  if (res.status === 304) {
    return { notModified: true, etag: nextEtag, data: null };
  }
  return { notModified: false, etag: nextEtag, data: res.data };
}

export async function fetchMapSites(): Promise<SiteSummary[]> {
  const res = await v1Api.get<PaginatedSitesResponse>('/admin/sites', {
    params: { per_page: 200 },
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function fetchTeamsForLocations(): Promise<TeamSummary[]> {
  const res = await v1Api.get<TeamsListResponse>('/teams');
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function fetchEmployeeTrail(
  employeeId: number,
  date?: string,
): Promise<EmployeeTrailResponse> {
  const res = await v1Api.get<EmployeeTrailResponse>(`/admin/employees/${employeeId}/trail`, {
    params: { date: date || undefined },
  });
  return res.data;
}

export async function fetchRouteToSite(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): Promise<RouteWithDecodedPoints> {
  const res = await v1Api.get<RouteResponse>('/routing/route', {
    params: {
      from: `${fromLat},${fromLng}`,
      to: `${toLat},${toLng}`,
    },
  });
  return {
    ...res.data,
    decodedPoints: decodePolyline(res.data?.encoded_polyline || ''),
  };
}
