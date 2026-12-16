<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Config\EnvLoader;
use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Security\RateLimiter;
use App\Services\RoutingService;

/**
 * Thin v1 Routing controller enforcing coordinate validation and per-user rate limiting.
 */
final class RoutingController
{
    public const DEFAULT_MAX_REQUESTS_PER_5_MIN = 60;
    private const RATE_WINDOW_SECONDS = 300;
    private const RATE_LOCKOUT_SECONDS = 60;

    public function __construct(
        private readonly RoutingService $service,
        private readonly RateLimiter $rateLimiter
    ) {
    }

    public function getRoute(Request $request): Response
    {
        $maxReq = max(1, (int)(EnvLoader::get('ROUTE_RATE_LIMIT_MAX') ?? self::DEFAULT_MAX_REQUESTS_PER_5_MIN));
        $scope = RateLimiter::scopeKey('route:user', $request->auth()->actorKey());
        $limitStatus = $this->rateLimiter->hit(
            $scope,
            $maxReq + 1, // Block starting on the ($maxReq + 1)th request within the window
            self::RATE_WINDOW_SECONDS,
            self::RATE_LOCKOUT_SECONDS
        );
        if (!$limitStatus['allowed']) {
            throw new ApiException(
                429,
                'RATE_LIMITED',
                'Too many route requests. Please retry shortly.',
                [],
                ['Retry-After' => (string)$limitStatus['retry_after']]
            );
        }

        $from = self::parseLatLng($request->query['from'] ?? null, 'from');
        $to = self::parseLatLng($request->query['to'] ?? null, 'to');

        return Response::ok($this->service->computeRoute(
            fromLat: $from['lat'],
            fromLng: $from['lng'],
            toLat: $to['lat'],
            toLng: $to['lng']
        ));
    }

    /**
     * @return array{lat: float, lng: float}
     */
    private static function parseLatLng(mixed $raw, string $paramName): array
    {
        if (!is_string($raw) || trim($raw) === '') {
            throw new ApiException(422, 'VALIDATION_ERROR', "{$paramName} query parameter is required.", [
                $paramName => 'Provide lat,lng coordinates (for example: 28.6139,77.2090).',
            ]);
        }

        $parts = array_map('trim', explode(',', trim($raw)));
        if (count($parts) !== 2 || !is_numeric($parts[0]) || !is_numeric($parts[1])) {
            throw new ApiException(422, 'VALIDATION_ERROR', "Invalid {$paramName} coordinate pair.", [
                $paramName => 'Must be formatted as numeric lat,lng.',
            ]);
        }

        $lat = (float)$parts[0];
        $lng = (float)$parts[1];
        if (!is_finite($lat) || $lat < -90.0 || $lat > 90.0 || !is_finite($lng) || $lng < -180.0 || $lng > 180.0) {
            throw new ApiException(422, 'VALIDATION_ERROR', "{$paramName} coordinates are out of range.", [
                $paramName => 'Latitude must be -90..90 and longitude -180..180.',
            ]);
        }

        return ['lat' => $lat, 'lng' => $lng];
    }
}
