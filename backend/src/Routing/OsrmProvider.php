<?php

declare(strict_types=1);

namespace App\Routing;

use App\Config\EnvLoader;
use App\Http\CurlHttpClient;
use App\Http\ExternalHttpClientInterface;
use RuntimeException;

/**
 * OSRM HTTP routing provider configured via server-side OSRM_BASE_URL.
 */
final class OsrmProvider implements RoutingProvider
{
    private ExternalHttpClientInterface $http;
    private ?string $explicitBaseUrl;

    public function __construct(?ExternalHttpClientInterface $http = null, ?string $baseUrl = null)
    {
        $this->http = $http ?? new CurlHttpClient();
        $this->explicitBaseUrl = $baseUrl;
    }

    public function name(): string
    {
        return 'osrm';
    }

    public function route(float $fromLat, float $fromLng, float $toLat, float $toLng): RouteResult
    {
        $baseUrl = $this->explicitBaseUrl ?? EnvLoader::get('OSRM_BASE_URL');
        if ($baseUrl === null || trim($baseUrl) === '') {
            throw new RuntimeException('OSRM_BASE_URL is not configured.');
        }

        $base = rtrim(trim($baseUrl), '/');
        $url = sprintf(
            '%s/route/v1/driving/%.6F,%.6F;%.6F,%.6F?overview=full&geometries=polyline',
            $base,
            $fromLng,
            $fromLat,
            $toLng,
            $toLat
        );

        $resp = $this->http->request('GET', $url, ['Accept' => 'application/json'], null, 8);
        if ($resp['status'] < 200 || $resp['status'] >= 300) {
            throw new RuntimeException("OSRM returned HTTP {$resp['status']}.");
        }

        $data = json_decode($resp['body'], true);
        if (!is_array($data) || ($data['code'] ?? '') !== 'Ok' || empty($data['routes'][0]) || !is_array($data['routes'][0])) {
            throw new RuntimeException('OSRM returned invalid route response.');
        }

        $route = $data['routes'][0];
        if (!isset($route['distance'], $route['duration'], $route['geometry']) || !is_string($route['geometry'])) {
            throw new RuntimeException('OSRM route missing required distance/duration/geometry fields.');
        }

        return new RouteResult(
            distanceMeters: max(0, (int)round((float)$route['distance'])),
            durationSeconds: max(0, (int)round((float)$route['duration'])),
            encodedPolyline: $route['geometry'],
            provider: $this->name(),
            isFallback: false
        );
    }
}
