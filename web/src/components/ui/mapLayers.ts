import L from 'leaflet';

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function createEmployeeIcon(isStale: boolean, isMock: boolean, isSelected: boolean): L.DivIcon {
  const fill = isMock ? '#dc2626' : isStale ? '#d97706' : '#059669';
  const ring = isSelected ? '#3E0F8D' : '#ffffff';
  const size = isSelected ? 22 : 16;

  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:3px solid ${ring};box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>`,
  });
}

export function createSiteIcon(verified: boolean, selected: boolean): L.DivIcon {
  const bg = verified ? '#3E0F8D' : '#b45309';
  const border = selected ? '#E4DA72' : '#ffffff';
  return L.divIcon({
    className: '',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    html: `<span style="display:block;width:18px;height:18px;border-radius:4px;background:${bg};border:2px solid ${border};box-shadow:0 1px 5px rgba(0,0,0,0.3);"></span>`,
  });
}
