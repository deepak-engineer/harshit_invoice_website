<?php

declare(strict_types=1);

namespace App\Routing;

/**
 * Strategy interface for server-side route computation providers.
 */
interface RoutingProvider
{
    public function name(): string;

    public function route(float $fromLat, float $fromLng, float $toLat, float $toLng): RouteResult;
}
