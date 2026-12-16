import * as Location from 'expo-location';

export const TARGET_GPS_ACCURACY_M = 50;
const FIX_TIMEOUT_MS = 20_000;

export interface AcquiredFix {
  lat: number;
  lng: number;
  accuracy_m: number;
  is_mock: boolean;
  captured_at: string;
  meetsThreshold: boolean;
}

function toAcquiredFix(loc: Location.LocationObject): AcquiredFix {
  const accuracy = Math.round((loc.coords.accuracy ?? 999) * 10) / 10;
  return {
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    accuracy_m: accuracy,
    is_mock: Boolean(loc.mocked),
    captured_at: new Date(loc.timestamp || Date.now()).toISOString(),
    meetsThreshold: accuracy <= TARGET_GPS_ACCURACY_M,
  };
}

/**
 * Watch GPS updates up to ~20 seconds until accuracy <= 50m is achieved.
 * Returns the best observed fix if the timeout elapses so UI can offer Admin Approval.
 */
export async function acquireAccurateGpsFix(
  onProgress?: (statusText: string) => void
): Promise<AcquiredFix> {
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  if (!servicesEnabled) {
    throw new Error('Location services (GPS) are turned off on this device.');
  }

  onProgress?.('Acquiring GPS satellite lock (target <= 50m)...');

  return new Promise<AcquiredFix>((resolve, reject) => {
    let bestFix: AcquiredFix | null = null;
    let settled = false;
    let subscription: Location.LocationSubscription | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (subscription) {
        subscription.remove();
        subscription = null;
      }
    };

    const finish = (fix: AcquiredFix) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(fix);
    };

    timer = setTimeout(async () => {
      if (settled) return;
      if (bestFix) {
        finish(bestFix);
        return;
      }
      try {
        const last = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        finish(toAcquiredFix(last));
      } catch (err) {
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error('Unable to acquire GPS fix.'));
      }
    }, FIX_TIMEOUT_MS);

    Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 1000,
        distanceInterval: 0,
      },
      (loc) => {
        if (settled) return;
        const candidate = toAcquiredFix(loc);
        if (!bestFix || candidate.accuracy_m < bestFix.accuracy_m) {
          bestFix = candidate;
        }
        onProgress?.(`GPS accuracy: ±${Math.round(candidate.accuracy_m)}m...`);
        if (candidate.meetsThreshold) {
          finish(candidate);
        }
      },
      (reason) => {
        if (!settled && !bestFix) {
          settled = true;
          cleanup();
          reject(new Error(reason || 'GPS watch failed.'));
        }
      }
    ).then((sub) => {
      if (settled) {
        sub.remove();
      } else {
        subscription = sub;
      }
    }).catch((err) => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error('Failed to start GPS listener.'));
      }
    });
  });
}
