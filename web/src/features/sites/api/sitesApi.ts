import type {
  BulkAssignSitesPayload,
  BulkAssignSitesResponse,
  BulkVerifySitesResponse,
  GeocodeSiteResponse,
  SiteLocationSuggestion,
  SiteSummary,
  VerifySiteLocationPayload,
} from '@crons/shared';
import { v1Api } from '../../../utils/api';

function idemKey(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `sites-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function geocodeSingleSite(siteId: number): Promise<GeocodeSiteResponse> {
  const res = await v1Api.post<GeocodeSiteResponse>(`/admin/sites/${siteId}/geocode`, {});
  return res.data;
}

export async function fetchSiteLocationSuggestion(siteId: number): Promise<SiteLocationSuggestion> {
  const res = await v1Api.get<SiteLocationSuggestion>(`/admin/sites/${siteId}/location-suggestion`);
  return res.data;
}

export async function verifySitePinLocation(
  siteId: number,
  payload: VerifySiteLocationPayload,
): Promise<{ success?: boolean; site?: SiteSummary }> {
  const res = await v1Api.put<{ success?: boolean; site?: SiteSummary }>(
    `/admin/sites/${siteId}/verify-location`,
    payload,
  );
  return res.data;
}

export async function bulkVerifySitePins(siteIds: number[]): Promise<BulkVerifySitesResponse> {
  const res = await v1Api.post<BulkVerifySitesResponse>('/admin/sites/bulk-verify-location', {
    site_ids: siteIds,
  });
  return res.data;
}

export async function bulkAssignSites(payload: BulkAssignSitesPayload): Promise<BulkAssignSitesResponse> {
  const res = await v1Api.post<BulkAssignSitesResponse>('/admin/sites/bulk-assign', payload, {
    headers: { 'Idempotency-Key': idemKey() },
  });
  return res.data;
}
