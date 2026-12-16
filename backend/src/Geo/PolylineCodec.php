<?php

declare(strict_types=1);

namespace App\Geo;

use App\Services\GeofenceService;

/**
 * Shared geospatial geometry helpers: Google Encoded Polyline codec (1e5),
 * equirectangular point-to-segment distance, Ramer-Douglas-Peucker simplification, and path length.
 */
final class PolylineCodec
{
    private const EARTH_RADIUS_METERS = 6371000.0;

    /**
     * Encode ordered points into a Google Encoded Polyline (precision 1e5).
     *
     * @param list<array{lat: float, lng: float}|array<string, mixed>> $points
     */
    public static function encode(array $points): string
    {
        $lastLat = 0;
        $lastLng = 0;
        $encoded = '';

        foreach ($points as $pt) {
            $latE5 = (int)round(((float)$pt['lat']) * 1e5);
            $lngE5 = (int)round(((float)$pt['lng']) * 1e5);

            $encoded .= self::encodeSignedValue($latE5 - $lastLat);
            $encoded .= self::encodeSignedValue($lngE5 - $lastLng);

            $lastLat = $latE5;
            $lastLng = $lngE5;
        }

        return $encoded;
    }

    /**
     * Decode a Google Encoded Polyline (precision 1e5) into coordinates.
     *
     * @return list<array{lat: float, lng: float}>
     */
    public static function decode(string $encoded): array
    {
        $len = strlen($encoded);
        if ($len === 0) {
            return [];
        }

        $points = [];
        $index = 0;
        $lat = 0;
        $lng = 0;

        while ($index < $len) {
            $shift = 0;
            $result = 0;
            do {
                $b = ord($encoded[$index++]) - 63;
                $result |= ($b & 0x1f) << $shift;
                $shift += 5;
            } while ($b >= 0x20 && $index < $len);
            $lat += (($result & 1) !== 0 ? ~($result >> 1) : ($result >> 1));

            if ($index >= $len) {
                break;
            }

            $shift = 0;
            $result = 0;
            do {
                $b = ord($encoded[$index++]) - 63;
                $result |= ($b & 0x1f) << $shift;
                $shift += 5;
            } while ($b >= 0x20 && $index < $len);
            $lng += (($result & 1) !== 0 ? ~($result >> 1) : ($result >> 1));

            $points[] = [
                'lat' => round($lat / 1e5, 6),
                'lng' => round($lng / 1e5, 6),
            ];
        }

        return $points;
    }

    /**
     * Perpendicular distance (clamped to segment [A, B]) in meters using local tangent projection.
     */
    public static function pointToSegmentDistanceMeters(
        float $pLat,
        float $pLng,
        float $aLat,
        float $aLng,
        float $bLat,
        float $bLng
    ): float {
        $refLatRad = deg2rad(($aLat + $bLat + $pLat) / 3.0);
        $cosLat = cos($refLatRad);

        $bx = deg2rad($bLng - $aLng) * self::EARTH_RADIUS_METERS * $cosLat;
        $by = deg2rad($bLat - $aLat) * self::EARTH_RADIUS_METERS;
        $px = deg2rad($pLng - $aLng) * self::EARTH_RADIUS_METERS * $cosLat;
        $py = deg2rad($pLat - $aLat) * self::EARTH_RADIUS_METERS;

        $lenSq = ($bx * $bx) + ($by * $by);
        if ($lenSq <= 0.0) {
            return hypot($px, $py);
        }

        $t = max(0.0, min(1.0, (($px * $bx) + ($py * $by)) / $lenSq));
        $projX = $t * $bx;
        $projY = $t * $by;

        return hypot($px - $projX, $py - $projY);
    }

    /**
     * Iterative Ramer-Douglas-Peucker simplification preserving start/end points and timestamp order.
     *
     * @param list<array<string, mixed>> $points Points having numeric 'lat' and 'lng'
     * @return list<array<string, mixed>>
     */
    public static function simplifyRdp(array $points, float $epsilonMeters = 10.0): array
    {
        $n = count($points);
        if ($n <= 2) {
            return array_values($points);
        }

        $keep = array_fill(0, $n, false);
        $keep[0] = true;
        $keep[$n - 1] = true;

        $stack = [[0, $n - 1]];
        while ($stack !== []) {
            [$startIdx, $endIdx] = array_pop($stack);
            if ($endIdx - $startIdx <= 1) {
                continue;
            }

            $aLat = (float)$points[$startIdx]['lat'];
            $aLng = (float)$points[$startIdx]['lng'];
            $bLat = (float)$points[$endIdx]['lat'];
            $bLng = (float)$points[$endIdx]['lng'];

            $maxDist = -1.0;
            $furthestIdx = -1;

            for ($i = $startIdx + 1; $i < $endIdx; $i++) {
                $d = self::pointToSegmentDistanceMeters(
                    (float)$points[$i]['lat'],
                    (float)$points[$i]['lng'],
                    $aLat,
                    $aLng,
                    $bLat,
                    $bLng
                );
                if ($d > $maxDist) {
                    $maxDist = $d;
                    $furthestIdx = $i;
                }
            }

            if ($maxDist > $epsilonMeters && $furthestIdx !== -1) {
                $keep[$furthestIdx] = true;
                $stack[] = [$startIdx, $furthestIdx];
                $stack[] = [$furthestIdx, $endIdx];
            }
        }

        $result = [];
        foreach ($points as $idx => $pt) {
            if ($keep[$idx]) {
                $result[] = $pt;
            }
        }
        return $result;
    }

    /**
     * Cumulative Haversine distance across consecutive points in meters.
     *
     * @param list<array<string, mixed>> $points
     */
    public static function pathDistanceMeters(array $points): int
    {
        $total = 0;
        $n = count($points);
        for ($i = 0; $i < $n - 1; $i++) {
            $total += GeofenceService::calculateDistanceMeters(
                (float)$points[$i]['lat'],
                (float)$points[$i]['lng'],
                (float)$points[$i + 1]['lat'],
                (float)$points[$i + 1]['lng']
            );
        }
        return $total;
    }

    private static function encodeSignedValue(int $delta): string
    {
        $val = ($delta < 0 ? ~($delta << 1) : ($delta << 1)) & 0xFFFFFFFF;
        $out = '';
        while ($val >= 0x20) {
            $out .= chr((0x20 | ($val & 0x1f)) + 63);
            $val >>= 5;
        }
        $out .= chr($val + 63);
        return $out;
    }
}
