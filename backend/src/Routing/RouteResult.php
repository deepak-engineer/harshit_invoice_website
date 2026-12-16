<?php

declare(strict_types=1);

namespace App\Routing;

/**
 * Immutable route computation output shared across all RoutingProvider implementations.
 */
final class RouteResult
{
    public function __construct(
        public readonly int $distanceMeters,
        public readonly int $durationSeconds,
        public readonly string $encodedPolyline,
        public readonly string $provider,
        public readonly bool $isFallback
    ) {
    }
}
