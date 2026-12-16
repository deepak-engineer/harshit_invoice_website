/**
 * Shared geospatial helpers (Google Encoded Polyline codec, Haversine,
 * perpendicular point-to-segment distance, and client reroute trigger).
 * Shared between Web (Phase 5) and Expo Android App (Phase 6).
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export const REROUTE_OFF_ROUTE_METERS = 150;
export const REROUTE_INTERVAL_MS = 5 * 60 * 1000;
const EARTH_RADIUS_METERS = 6371000;

/**
 * Decode a Google Encoded Polyline (precision 1e5) string into LatLng points.
 */
export function decodePolyline(encoded: string): LatLng[] {
  if (!encoded) {
    return [];
  }
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    if (index >= encoded.length) {
      break;
    }

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return points;
}

function encodeSignedDelta(delta: number): string {
  let v = delta < 0 ? ~(delta << 1) : delta << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  out += String.fromCharCode(v + 63);
  return out;
}

/**
 * Encode LatLng coordinates into Google Encoded Polyline (precision 1e5).
 */
export function encodePolyline(points: readonly LatLng[]): string {
  let lastLat = 0;
  let lastLng = 0;
  let output = '';

  for (const pt of points) {
    const latE5 = Math.round(pt.lat * 1e5);
    const lngE5 = Math.round(pt.lng * 1e5);
    output += encodeSignedDelta(latE5 - lastLat);
    output += encodeSignedDelta(lngE5 - lastLng);
    lastLat = latE5;
    lastLng = lngE5;
  }

  return output;
}

/**
 * Haversine geodesic distance in meters.
 */
export function calculateHaversineMeters(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const lat1 = a.lat * rad;
  const lat2 = b.lat * rad;

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

/**
 * Shortest distance in meters from point P to segment AB using local equirectangular projection.
 */
export function pointToSegmentDistanceMeters(p: LatLng, a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const refLatRad = ((a.lat + b.lat + p.lat) / 3) * rad;
  const cosLat = Math.cos(refLatRad);

  const ax = 0;
  const ay = 0;
  const bx = (b.lng - a.lng) * rad * EARTH_RADIUS_METERS * cosLat;
  const by = (b.lat - a.lat) * rad * EARTH_RADIUS_METERS;
  const px = (p.lng - a.lng) * rad * EARTH_RADIUS_METERS * cosLat;
  const py = (p.lat - a.lat) * rad * EARTH_RADIUS_METERS;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(px - ax, py - ay);
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

/**
 * Minimum distance in meters from a coordinate to any segment along a decoded or encoded polyline.
 */
export function distanceToPolylineMeters(current: LatLng, route: string | readonly LatLng[]): number {
  const pts = typeof route === 'string' ? decodePolyline(route) : route;
  const firstPoint = pts[0];
  if (!firstPoint) {
    return Number.POSITIVE_INFINITY;
  }
  if (pts.length === 1) {
    return calculateHaversineMeters(current, firstPoint);
  }

  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < pts.length - 1; i++) {
    const start = pts[i];
    const end = pts[i + 1];
    if (!start || !end) {
      continue;
    }
    const d = pointToSegmentDistanceMeters(current, start, end);
    if (d < best) {
      best = d;
    }
  }
  return best;
}

export interface RerouteDecision {
  shouldReroute: boolean;
  reason: 'NO_ROUTE' | 'OFF_ROUTE' | 'INTERVAL_ELAPSED' | 'ON_ROUTE';
  distanceOffRouteMeters: number;
}

/**
 * Determine whether client should fetch a fresh route from `/v1/routing/route`.
 * Triggers ONLY when > 150 m off-route (point-to-segment) OR >= 5 minutes since last route.
 */
export function shouldRerouteLocation(
  current: LatLng,
  route: string | readonly LatLng[] | null | undefined,
  lastRoutedAtMs: number | null,
  nowMs = Date.now(),
  maxOffRouteMeters = REROUTE_OFF_ROUTE_METERS,
  intervalMs = REROUTE_INTERVAL_MS
): RerouteDecision {
  const pts = !route ? [] : typeof route === 'string' ? decodePolyline(route) : route;
  if (pts.length === 0 || lastRoutedAtMs === null) {
    return {
      shouldReroute: true,
      reason: 'NO_ROUTE',
      distanceOffRouteMeters: 0,
    };
  }

  const dist = distanceToPolylineMeters(current, pts);
  if (dist > maxOffRouteMeters) {
    return {
      shouldReroute: true,
      reason: 'OFF_ROUTE',
      distanceOffRouteMeters: Math.round(dist),
    };
  }

  if (nowMs - lastRoutedAtMs >= intervalMs) {
    return {
      shouldReroute: true,
      reason: 'INTERVAL_ELAPSED',
      distanceOffRouteMeters: Math.round(dist),
    };
  }

  return {
    shouldReroute: false,
    reason: 'ON_ROUTE',
    distanceOffRouteMeters: Math.round(dist),
  };
}
