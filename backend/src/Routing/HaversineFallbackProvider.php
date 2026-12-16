<?php

declare(strict_types=1);

namespace App\Routing;

use App\Geo\PolylineCodec;
use App\Services\GeofenceService;

/**
 * Deterministic geodesic straight-line fallback when external road routing providers are unavailable.
 */
final class HaversineFallbackProvider implements RoutingProvider
{
    private const FALLBACK_SPEED_MPS = 6.9444; // ~25 km/h conservative urban speed estimate

    public function name(): string
    {
        return 'haversine';
    }

    public function route(float $fromLat, float $fromLng, float $toLat, float $toLng): RouteResult
    {
        $distanceM = GeofenceService::calculateDistanceMeters($fromLat, $fromLng, $toLat, $toLng);
        $durationS = $distanceM > 0 ? max(1, (int)round($distanceM / self::FALLBACK_SPEED_MPS)) : 0;
        $polyline = PolylineCodec::encode([
            ['lat' => $fromLat, 'lng' => $fromLng],
            ['lat' => $toLat, 'lng' => $toLng],
        ]);

        return new RouteResult(
            distanceMeters: $distanceM,
            durationSeconds: $durationS,
            encodedPolyline: $polyline,
            provider: $this->name(),
            isFallback: true
        );
    }
}
