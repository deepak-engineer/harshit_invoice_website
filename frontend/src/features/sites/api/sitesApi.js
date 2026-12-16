import { v1Api } from '../../../utils/api';

function idemKey() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `sites-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function geocodeSingleSite(siteId) {
  const res = await v1Api.post(`/admin/sites/${siteId}/geocode`, {});
  return res.data;
}

export async function fetchSiteLocationSuggestion(siteId) {
  const res = await v1Api.get(`/admin/sites/${siteId}/location-suggestion`);
  return res.data;
}

export async function verifySitePinLocation(siteId, payload) {
  const res = await v1Api.put(`/admin/sites/${siteId}/verify-location`, payload);
  return res.data;
}

export async function bulkVerifySitePins(siteIds) {
  const res = await v1Api.post('/admin/sites/bulk-verify-location', { site_ids: siteIds });
  return res.data;
}

export async function bulkAssignSites(payload) {
  const res = await v1Api.post('/admin/sites/bulk-assign', payload, {
    headers: { 'Idempotency-Key': idemKey() },
  });
  return res.data;
}
