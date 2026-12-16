import { v1Api } from '../../../utils/api';
import { decodePolyline } from '@crons/shared';

export async function fetchLiveLocationsWithEtag({ teamId, state, status, etag }) {
  const headers = etag ? { 'If-None-Match': etag } : {};
  const res = await v1Api.get('/admin/locations/live', {
    params: {
      team_id: teamId || undefined,
      state: state || undefined,
      status: status && status !== 'ALL' ? status : undefined,
    },
    headers,
    validateStatus: (s) => s === 200 || s === 304,
  });

  const nextEtag = res.headers?.etag || etag || null;
  if (res.status === 304) {
    return { notModified: true, etag: nextEtag, data: null };
  }
  return { notModified: false, etag: nextEtag, data: res.data };
}

export async function fetchMapSites() {
  const res = await v1Api.get('/admin/sites', { params: { per_page: 200 } });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function fetchTeamsForLocations() {
  const res = await v1Api.get('/teams');
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function fetchEmployeeTrail(employeeId, date) {
  const res = await v1Api.get(`/admin/employees/${employeeId}/trail`, {
    params: { date: date || undefined },
  });
  return res.data;
}

export async function fetchRouteToSite(fromLat, fromLng, toLat, toLng) {
  const res = await v1Api.get('/routing/route', {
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
