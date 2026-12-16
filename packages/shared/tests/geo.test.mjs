import test from 'node:test';
import assert from 'node:assert/strict';

test('encodePolyline & decodePolyline round-trip coordinates within 1e-5 precision', async () => {
  const geo = await import('../src/geo.ts');
  const route = [
    { lat: 28.6139, lng: 77.209 },
    { lat: 28.6205, lng: 77.2151 },
    { lat: 28.6315, lng: 77.2167 },
  ];
  const encoded = geo.encodePolyline(route);
  assert.ok(encoded.length > 5);
  const decoded = geo.decodePolyline(encoded);
  assert.equal(decoded.length, 3);
  for (let i = 0; i < route.length; i++) {
    assert.ok(Math.abs(decoded[i].lat - route[i].lat) < 0.00002);
    assert.ok(Math.abs(decoded[i].lng - route[i].lng) < 0.00002);
  }
});

test('shouldRerouteLocation triggers ONLY when >150m off polyline segment or >= 5 minutes elapsed', async () => {
  const geo = await import('../src/geo.ts');
  // West-East segment along equator-adjacent parallel in Delhi (28.6300, 77.2100 -> 77.2200)
  const route = [
    { lat: 28.63, lng: 77.21 },
    { lat: 28.63, lng: 77.22 },
  ];
  const t0 = 1_700_000_000_000;

  // 80m north of segment midpoint (< 150m) at t0 + 60s -> stay on route
  const onRoute = geo.shouldRerouteLocation({ lat: 28.63072, lng: 77.215 }, route, t0, t0 + 60_000);
  assert.equal(onRoute.shouldReroute, false);
  assert.equal(onRoute.reason, 'ON_ROUTE');
  assert.ok(onRoute.distanceOffRouteMeters < 100);

  // 250m north of segment midpoint (> 150m) at t0 + 60s -> reroute (OFF_ROUTE)
  const offRoute = geo.shouldRerouteLocation({ lat: 28.63225, lng: 77.215 }, route, t0, t0 + 60_000);
  assert.equal(offRoute.shouldReroute, true);
  assert.equal(offRoute.reason, 'OFF_ROUTE');
  assert.ok(offRoute.distanceOffRouteMeters > 150);

  // On route at t0 + 5 minutes -> reroute (INTERVAL_ELAPSED)
  const interval = geo.shouldRerouteLocation({ lat: 28.6302, lng: 77.215 }, route, t0, t0 + 300_000);
  assert.equal(interval.shouldReroute, true);
  assert.equal(interval.reason, 'INTERVAL_ELAPSED');
});
