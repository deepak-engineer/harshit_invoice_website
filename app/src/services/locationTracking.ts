import {
  calculateHaversineMeters,
  CronsColors,
  type AttendanceRecord,
} from '@crons/shared';
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import {
  clearTrackingState,
  getDb,
  getTrackingState,
  hasLocationConsent,
  setTrackingState,
} from '../storage/database';
import { flushOutbox, packageLocationBufferIntoOutbox } from './outboxSync';

export const CRONS_TRACKING_TASK = 'CRONS_SHIFT_LOCATION_TASK';
export const MAX_SHIFT_TRACKING_MS = 14 * 60 * 60 * 1000;
const MOVING_INTERVAL_MS = 30_000;
const STATIONARY_INTERVAL_MS = 120_000;
const MAX_ACCEPTABLE_ACCURACY_M = 100;

interface LocationTaskData {
  locations?: Location.LocationObject[];
}

export async function stopShiftTracking(): Promise<void> {
  clearTrackingState();
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(CRONS_TRACKING_TASK);
    if (running) {
      await Location.stopLocationUpdatesAsync(CRONS_TRACKING_TASK);
    }
  } catch {
    // Non-fatal if OS already stopped service
  }
}

TaskManager.defineTask<LocationTaskData>(CRONS_TRACKING_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) {
    return;
  }

  const state = getTrackingState();
  if (!state || !state.active_attendance_id || !state.started_at_ms) {
    await stopShiftTracking();
    return;
  }

  const nowMs = Date.now();
  if (nowMs - state.started_at_ms >= MAX_SHIFT_TRACKING_MS) {
    packageLocationBufferIntoOutbox();
    await flushOutbox().catch(() => {});
    await stopShiftTracking();
    return;
  }

  const db = getDb();
  let latestLat = state.last_ping_lat;
  let latestLng = state.last_ping_lng;
  let latestPingMs = state.last_ping_at_ms;
  let latestFlushMs = state.last_batch_flush_ms;
  let insertedCount = 0;

  for (const loc of data.locations) {
    const accuracy = loc.coords.accuracy ?? 999;
    if (accuracy > MAX_ACCEPTABLE_ACCURACY_M) {
      continue;
    }

    const fixMs = loc.timestamp || Date.now();
    const speedMps = loc.coords.speed != null && loc.coords.speed >= 0 ? loc.coords.speed : null;

    let displacementM = 0;
    if (latestLat != null && latestLng != null) {
      displacementM = calculateHaversineMeters(
        { lat: latestLat, lng: latestLng },
        { lat: loc.coords.latitude, lng: loc.coords.longitude }
      );
    }

    const isMoving = (speedMps !== null && speedMps >= 1.0) || displacementM >= 25;
    const minWaitMs = isMoving ? MOVING_INTERVAL_MS : STATIONARY_INTERVAL_MS;

    if (latestPingMs > 0 && fixMs - latestPingMs < minWaitMs) {
      continue;
    }

    db.runSync(
      `INSERT OR IGNORE INTO location_buffer (attendance_id, lat, lng, accuracy_m, speed, is_mock, captured_at, client_uuid)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        state.active_attendance_id,
        loc.coords.latitude,
        loc.coords.longitude,
        accuracy,
        speedMps,
        loc.mocked ? 1 : 0,
        new Date(fixMs).toISOString(),
        Crypto.randomUUID(),
      ]
    );

    latestLat = loc.coords.latitude;
    latestLng = loc.coords.longitude;
    latestPingMs = fixMs;
    insertedCount += 1;
  }

  if (insertedCount > 0) {
    const countRow = db.getFirstSync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM location_buffer`
    );
    const pendingPoints = countRow?.cnt ?? 0;

    if (pendingPoints >= 10 || nowMs - latestFlushMs >= STATIONARY_INTERVAL_MS) {
      packageLocationBufferIntoOutbox();
      await flushOutbox().catch(() => {});
      latestFlushMs = nowMs;
    }

    setTrackingState({
      active_attendance_id: state.active_attendance_id,
      started_at_ms: state.started_at_ms,
      last_ping_lat: latestLat,
      last_ping_lng: latestLng,
      last_ping_at_ms: latestPingMs,
      last_batch_flush_ms: latestFlushMs,
    });
  }
});

/**
 * Start foreground service location tracking cleanly for an OPEN attendance shift.
 * Requires prior explicit user consent + OS foreground location permission.
 * Note: expo-location supports foregroundService without ACCESS_BACKGROUND_LOCATION.
 */
export async function startShiftTracking(
  attendanceId: number,
  startedAtMs = Date.now()
): Promise<{ started: boolean; reason?: string }> {
  if (Date.now() - startedAtMs >= MAX_SHIFT_TRACKING_MS) {
    await stopShiftTracking();
    return { started: false, reason: '14h_limit_reached' };
  }

  if (!hasLocationConsent()) {
    return { started: false, reason: 'consent_required' };
  }

  const fg = await Location.getForegroundPermissionsAsync();
  if (fg.status !== 'granted') {
    return { started: false, reason: 'permission_missing' };
  }

  setTrackingState({
    active_attendance_id: attendanceId,
    started_at_ms: startedAtMs,
    last_ping_lat: null,
    last_ping_lng: null,
    last_ping_at_ms: 0,
    last_batch_flush_ms: 0,
  });

  const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(CRONS_TRACKING_TASK);
  if (alreadyRunning) {
    return { started: true };
  }

  await Location.startLocationUpdatesAsync(CRONS_TRACKING_TASK, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: MOVING_INTERVAL_MS,
    distanceInterval: 15,
    deferredUpdatesInterval: MOVING_INTERVAL_MS,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Crons Shift Tracking Active',
      notificationBody: 'Sharing route location while checked in (auto-stops on Check Out or after 14h).',
      notificationColor: CronsColors.brand.primary,
      killServiceOnDestroy: false,
    },
  });

  return { started: true };
}

export async function syncTrackingWithAttendance(
  openAttendance: AttendanceRecord | null
): Promise<void> {
  if (!openAttendance || openAttendance.status !== 'OPEN') {
    await stopShiftTracking();
    return;
  }

  const startedAtMs = openAttendance.check_in_time
    ? Date.parse(`${openAttendance.check_in_time.replace(' ', 'T')}Z`) || Date.now()
    : Date.now();

  await startShiftTracking(openAttendance.id, startedAtMs);
}
