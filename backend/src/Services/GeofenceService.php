<?php

declare(strict_types=1);

namespace App\Services;

/**
 * Authoritative server-side geofence & GPS telemetry evaluation.
 * Never trusts client-computed distances or unvalidated mock/low-accuracy fixes.
 */
final class GeofenceService
{
    public const MAX_ACCURACY_METERS = 50.0;
    public const DEFAULT_RADIUS_METERS = 150;
    private const EARTH_RADIUS_METERS = 6371000.0;

    /**
     * Compute Haversine surface distance between two WGS-84 coordinates in whole meters.
     */
    public static function calculateDistanceMeters(float $lat1, float $lng1, float $lat2, float $lng2): int
    {
        $phi1 = deg2rad($lat1);
        $phi2 = deg2rad($lat2);
        $dPhi = deg2rad($lat2 - $lat1);
        $dLambda = deg2rad($lng2 - $lng1);

        $a = sin($dPhi / 2.0) * sin($dPhi / 2.0)
            + cos($phi1) * cos($phi2) * sin($dLambda / 2.0) * sin($dLambda / 2.0);
        $c = 2.0 * atan2(sqrt($a), sqrt(max(0.0, 1.0 - $a)));

        return (int)round(self::EARTH_RADIUS_METERS * $c);
    }

    /**
     * Evaluate GPS coordinates and metadata against the target site's geofence and verification state.
     *
     * @param array<string, mixed> $site
     * @return array{
     *   distance_meters: int,
     *   geofence_radius_meters: int,
     *   location_status: string,
     *   geofence_skipped: bool,
     *   within_geofence: bool,
     *   accuracy_ok: bool,
     *   flags: list<string>
     * }
     */
    public static function evaluate(
        array $site,
        float $lat,
        float $lng,
        float $accuracyM,
        bool $isMock
    ): array {
        $rawRadius = isset($site['geofence_radius']) ? (int)$site['geofence_radius'] : 0;
        $radiusMeters = $rawRadius > 0 ? $rawRadius : self::DEFAULT_RADIUS_METERS;
        $locationStatus = strtoupper((string)($site['location_status'] ?? 'UNVERIFIED'));

        $siteLat = isset($site['latitude']) && $site['latitude'] !== null ? (float)$site['latitude'] : null;
        $siteLng = isset($site['longitude']) && $site['longitude'] !== null ? (float)$site['longitude'] : null;

        $flags = [];
        $geofenceSkipped = ($locationStatus !== 'VERIFIED') || $siteLat === null || $siteLng === null;

        if ($siteLat !== null && $siteLng !== null) {
            $distanceMeters = self::calculateDistanceMeters($lat, $lng, $siteLat, $siteLng);
        } else {
            $distanceMeters = 0;
        }

        if ($geofenceSkipped) {
            $withinGeofence = true;
            $flags[] = 'UNVERIFIED_SITE_GEOFENCE_SKIPPED';
        } else {
            $withinGeofence = ($distanceMeters <= $radiusMeters);
            if (!$withinGeofence) {
                $flags[] = 'OUTSIDE_GEOFENCE';
            }
        }

        $accuracyOk = ($accuracyM <= self::MAX_ACCURACY_METERS);
        if (!$accuracyOk) {
            $flags[] = 'LOW_GPS_ACCURACY';
        }

        if ($isMock) {
            $flags[] = 'MOCK_LOCATION';
        }

        return [
            'distance_meters' => $distanceMeters,
            'geofence_radius_meters' => $radiusMeters,
            'location_status' => $locationStatus,
            'geofence_skipped' => $geofenceSkipped,
            'within_geofence' => $withinGeofence,
            'accuracy_ok' => $accuracyOk,
            'flags' => $flags,
        ];
    }
}
