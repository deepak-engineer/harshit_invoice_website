<?php

declare(strict_types=1);

namespace App\Services;

use App\Repositories\RouteCacheRepository;
use App\Routing\HaversineFallbackProvider;
use App\Routing\OpenRouteServiceProvider;
use App\Routing\OsrmProvider;
use App\Routing\RouteResult;
use App\Routing\RoutingProvider;
use DateTimeImmutable;
use DateTimeZone;
use Throwable;

/**
 * Coordinates provider fallback chain (ORS -> OSRM -> HaversineFallback)
 * backed by a 24h cache keyed by coordinates rounded to 4 decimals.
 */
final class RoutingService
{
    public const CACHE_TTL_SECONDS = 86400; // 24 hours

    /** @var list<RoutingProvider> */
    private array $providers;
    private RoutingProvider $fallbackProvider;

    /**
     * @param list<RoutingProvider>|null $providers
     */
    public function __construct(
        private readonly RouteCacheRepository $cacheRepo,
        ?array $providers = null,
        ?RoutingProvider $fallbackProvider = null
    ) {
        $this->providers = $providers ?? [
            new OpenRouteServiceProvider(),
            new OsrmProvider(),
        ];
        $this->fallbackProvider = $fallbackProvider ?? new HaversineFallbackProvider();
    }

    /**
     * Compute or return cached route between two points.
     * Fallback responses (`is_fallback = true`) are NOT cached for 24h so upstream recoveries apply immediately.
     *
     * @return array<string, mixed>
     */
    public function computeRoute(
        float $fromLat,
        float $fromLng,
        float $toLat,
        float $toLng,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $utcRef = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('UTC'));
        $utcNowStr = $utcRef->format('Y-m-d H:i:s');
        $cacheKey = RouteCacheRepository::buildCacheKey($fromLat, $fromLng, $toLat, $toLng);

        $cached = $this->cacheRepo->findValid($cacheKey, $utcNowStr);
        if ($cached !== null) {
            return $this->formatResponse($cached, true, $fromLat, $fromLng, $toLat, $toLng);
        }

        $result = null;
        foreach ($this->providers as $provider) {
            try {
                $candidate = $provider->route($fromLat, $fromLng, $toLat, $toLng);
                if (!$candidate->isFallback) {
                    $result = $candidate;
                    break;
                }
            } catch (Throwable) {
                // Deliberately move to next configured provider or deterministic fallback without crashing
                continue;
            }
        }

        if ($result === null) {
            $result = $this->fallbackProvider->route($fromLat, $fromLng, $toLat, $toLng);
        } else {
            $expiresStr = $utcRef->modify('+' . self::CACHE_TTL_SECONDS . ' seconds')->format('Y-m-d H:i:s');
            $this->cacheRepo->save($cacheKey, $result, $utcNowStr, $expiresStr);
        }

        return $this->formatResponse($result, false, $fromLat, $fromLng, $toLat, $toLng);
    }

    /**
     * @return array<string, mixed>
     */
    private function formatResponse(
        RouteResult $res,
        bool $isCached,
        float $fromLat,
        float $fromLng,
        float $toLat,
        float $toLng
    ): array {
        return [
            'distance_m' => $res->distanceMeters,
            'duration_s' => $res->durationSeconds,
            'encoded_polyline' => $res->encodedPolyline,
            'provider' => $res->provider,
            'is_fallback' => $res->isFallback,
            'cached' => $isCached,
            'from' => [
                'lat' => round($fromLat, 6),
                'lng' => round($fromLng, 6),
            ],
            'to' => [
                'lat' => round($toLat, 6),
                'lng' => round($toLng, 6),
            ],
        ];
    }
}
