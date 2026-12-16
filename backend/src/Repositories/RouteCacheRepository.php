<?php

declare(strict_types=1);

namespace App\Repositories;

use App\Routing\RouteResult;
use PDO;

/**
 * 24-hour route cache keyed strictly by SHA-256 of coordinates rounded to 4 decimals (~11m buckets).
 */
final class RouteCacheRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public static function buildCacheKey(float $fromLat, float $fromLng, float $toLat, float $toLng): string
    {
        $keyString = sprintf(
            '%.4F,%.4F->%.4F,%.4F',
            round($fromLat, 4),
            round($fromLng, 4),
            round($toLat, 4),
            round($toLng, 4)
        );
        return hash('sha256', $keyString);
    }

    public function findValid(string $cacheKey, string $utcNow): ?RouteResult
    {
        $stmt = $this->pdo->prepare(
            'SELECT provider, distance_m, duration_s, encoded_polyline, is_fallback
             FROM route_cache
             WHERE cache_key = ? AND expires_at > ?
             LIMIT 1'
        );
        $stmt->execute([$cacheKey, $utcNow]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }

        return new RouteResult(
            distanceMeters: (int)$row['distance_m'],
            durationSeconds: (int)$row['duration_s'],
            encodedPolyline: (string)$row['encoded_polyline'],
            provider: (string)$row['provider'],
            isFallback: (int)$row['is_fallback'] === 1
        );
    }

    public function save(string $cacheKey, RouteResult $result, string $utcNow, string $expiresAt): void
    {
        $del = $this->pdo->prepare('DELETE FROM route_cache WHERE cache_key = ?');
        $del->execute([$cacheKey]);

        $ins = $this->pdo->prepare(
            'INSERT INTO route_cache (
                cache_key, provider, distance_m, duration_s, encoded_polyline, is_fallback, created_at, expires_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            $cacheKey,
            $result->provider,
            $result->distanceMeters,
            $result->durationSeconds,
            $result->encodedPolyline,
            $result->isFallback ? 1 : 0,
            $utcNow,
            $expiresAt,
        ]);
    }

    public function purgeExpired(string $utcNow): int
    {
        $stmt = $this->pdo->prepare('DELETE FROM route_cache WHERE expires_at <= ?');
        $stmt->execute([$utcNow]);
        return $stmt->rowCount();
    }
}
