<?php

declare(strict_types=1);

namespace App\Routing;

use App\Config\EnvLoader;
use App\Http\CurlHttpClient;
use App\Http\ExternalHttpClientInterface;
use RuntimeException;

/**
 * OpenRouteService driving directions provider (API key strictly server-side).
 */
final class OpenRouteServiceProvider implements RoutingProvider
{
    private const ENDPOINT = 'https://api.openrouteservice.org/v2/directions/driving-car';
    private ExternalHttpClientInterface $http;
    private ?string $explicitApiKey;

    public function __construct(?ExternalHttpClientInterface $http = null, ?string $apiKey = null)
    {
        $this->http = $http ?? new CurlHttpClient();
        $this->explicitApiKey = $apiKey;
    }

    public function name(): string
    {
        return 'ors';
    }

    public function route(float $fromLat, float $fromLng, float $toLat, float $toLng): RouteResult
    {
        $apiKey = $this->explicitApiKey ?? EnvLoader::get('ORS_API_KEY');
        if ($apiKey === null || trim($apiKey) === '') {
            throw new RuntimeException('ORS_API_KEY is not configured.');
        }

        $payload = json_encode([
            'coordinates' => [
                [$fromLng, $fromLat],
                [$toLng, $toLat],
            ],
            'instructions' => false,
        ]);
        if ($payload === false) {
            throw new RuntimeException('Failed to serialize ORS route payload.');
        }

        $resp = $this->http->request(
            'POST',
            self::ENDPOINT,
            [
                'Authorization' => trim($apiKey),
                'Content-Type' => 'application/json; charset=utf-8',
                'Accept' => 'application/json',
            ],
            $payload,
            8
        );

        if ($resp['status'] < 200 || $resp['status'] >= 300) {
            throw new RuntimeException("ORS returned HTTP {$resp['status']}.");
        }

        $data = json_decode($resp['body'], true);
        if (!is_array($data) || empty($data['routes'][0]) || !is_array($data['routes'][0])) {
            throw new RuntimeException('ORS returned unexpected route payload.');
        }

        $route = $data['routes'][0];
        $summary = $route['summary'] ?? [];
        $geometry = $route['geometry'] ?? null;
        if (!is_string($geometry) || $geometry === '' || !isset($summary['distance'], $summary['duration'])) {
            throw new RuntimeException('ORS route missing distance, duration, or geometry.');
        }

        return new RouteResult(
            distanceMeters: max(0, (int)round((float)$summary['distance'])),
            durationSeconds: max(0, (int)round((float)$summary['duration'])),
            encodedPolyline: $geometry,
            provider: $this->name(),
            isFallback: false
        );
    }
}
