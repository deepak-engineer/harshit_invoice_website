<?php

declare(strict_types=1);

namespace App\Services;

use App\Auth\SessionRepository;
use App\Config\EnvLoader;
use App\Http\ApiException;
use App\Http\CurlHttpClient;
use App\Http\ExternalHttpClientInterface;
use App\Repositories\GeocodingRepository;
use App\Repositories\SiteRepository;
use DateTimeImmutable;
use DateTimeZone;
use Throwable;

/**
 * Rate-limited (<= 1 req/s), cached Nominatim site geocoder with progressive
 * Indian branch-address simplification and background queue processing.
 * Geocoded coordinates ALWAYS remain location_status = 'UNVERIFIED' pending admin confirmation.
 */
final class GeocodingService
{
    public const MIN_REQUEST_INTERVAL_SEC = 1.05;
    private const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
    private const CACHE_TTL_FOUND_DAYS = 30;
    private const CACHE_TTL_MISS_DAYS = 7;

    private ExternalHttpClientInterface $http;
    /** @var callable(): float */
    private $microtimeFn;
    /** @var callable(int): void */
    private $usleepFn;
    private float $inProcessLastReqSec = 0.0;

    /**
     * @param (callable(): float)|null $microtimeFn
     * @param (callable(int): void)|null $usleepFn
     */
    public function __construct(
        private readonly GeocodingRepository $geoRepo,
        private readonly SiteRepository $siteRepo,
        private readonly SessionRepository $auditRepo,
        ?ExternalHttpClientInterface $http = null,
        ?callable $microtimeFn = null,
        ?callable $usleepFn = null
    ) {
        $this->http = $http ?? new CurlHttpClient();
        $this->microtimeFn = $microtimeFn ?? static fn(): float => microtime(true);
        $this->usleepFn = $usleepFn ?? static function (int $microseconds): void {
            if ($microseconds > 0) {
                usleep($microseconds);
            }
        };
    }

    /**
     * Build progressively simplified Nominatim queries ordered from most specific to locality/district centroid.
     *
     * @return list<array{query: string, level: int, base_confidence: float}>
     */
    public static function buildSimplifiedQueries(?string $address, ?string $city, ?string $state): array
    {
        $candidates = [];
        $seen = [];

        $addCandidate = static function (string $query, int $level, float $confidence) use (&$candidates, &$seen): void {
            $cleaned = trim((string)preg_replace('/\s+/', ' ', $query));
            $cleaned = trim($cleaned, " ,.-");
            if ($cleaned === '' || strlen($cleaned) < 3) {
                return;
            }
            if (!str_contains(strtolower($cleaned), 'india')) {
                $cleaned .= ', India';
            }
            $normKey = strtolower($cleaned);
            if (isset($seen[$normKey])) {
                return;
            }
            $seen[$normKey] = true;
            $candidates[] = [
                'query' => $cleaned,
                'level' => $level,
                'base_confidence' => $confidence,
            ];
        };

        $normState = $state !== null ? trim((string)preg_replace('/\s+/', ' ', $state)) : '';
        $normCity = $city !== null ? trim((string)preg_replace('/\s+/', ' ', $city)) : '';
        $rawAddr = $address !== null ? trim((string)preg_replace('/\s+/', ' ', $address)) : '';

        if ($rawAddr !== '') {
            // Normalize common Indian address prefixes/noise while preserving town/locality/district tokens
            $normalizedAddr = self::cleanIndianAddress($rawAddr);
            $fullParts = array_filter([$normalizedAddr, $normCity, $normState], static fn(string $p): bool => $p !== '');
            // Avoid appending duplicate state/city already at the tail of address
            if ($normState !== '' && stripos($normalizedAddr, $normState) !== false) {
                $full = $normalizedAddr;
            } else {
                $full = implode(', ', array_unique($fullParts));
            }
            $addCandidate($full, 1, 0.90);

            $segments = array_values(array_filter(
                array_map('trim', explode(',', $normalizedAddr)),
                static fn(string $s): bool => $s !== '' && !self::isNoiseSegment($s)
            ));

            if (count($segments) >= 2) {
                // Drop leading bank/organization/landmark prefix and keep trailing address + district + state
                $dropLead = array_slice($segments, 1);
                $addCandidate(implode(', ', $dropLead), 2, 0.78);
            }

            if (count($segments) >= 3) {
                // Tail 3 meaningful comma segments (often street/locality + district + state)
                $tail3 = array_slice($segments, -3);
                $addCandidate(implode(', ', $tail3), 3, 0.68);
            }

            if (count($segments) >= 2) {
                // Extract probable town/locality word(s) just before district/state (e.g. "... Road Banmor, Morena, Madhya Pradesh")
                $localityIdx = count($segments) - 3;
                if ($localityIdx >= 0) {
                    $streetSeg = $segments[$localityIdx];
                    $localityTail = self::extractLocalityTail($streetSeg);
                    if ($localityTail !== '' && strtolower($localityTail) !== strtolower($streetSeg)) {
                        $locPlusTail = array_merge([$localityTail], array_slice($segments, -2));
                        $addCandidate(implode(', ', $locPlusTail), 4, 0.58);
                    }
                }

                // Tail 2 meaningful segments (District + State centroid)
                $tail2 = array_slice($segments, -2);
                $addCandidate(implode(', ', $tail2), 5, 0.42);
            }
        }

        if ($normCity !== '' && $normState !== '') {
            $addCandidate("{$normCity}, {$normState}", 5, 0.45);
        } elseif ($normCity !== '') {
            $addCandidate($normCity, 5, 0.40);
        }

        if ($normState !== '') {
            $addCandidate($normState, 6, 0.25);
        }

        return $candidates;
    }

    /**
     * Geocode a single site synchronously via cache + rate-limited Nominatim search.
     *
     * @return array<string, mixed>
     */
    public function geocodeSite(int $siteId, ?int $actorAdminId = null, ?DateTimeImmutable $nowUtc = null): array
    {
        $site = $this->siteRepo->findSiteWithClaimContext($siteId);
        if (!$site) {
            throw new ApiException(404, 'SITE_NOT_FOUND', 'Site not found.');
        }

        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $candidates = self::buildSimplifiedQueries(
            isset($site['address']) ? (string)$site['address'] : null,
            isset($site['city']) ? (string)$site['city'] : null,
            isset($site['state']) ? (string)$site['state'] : null
        );

        if ($candidates === []) {
            throw new ApiException(422, 'MISSING_SITE_ADDRESS', 'Site has no address, city, or state to geocode.');
        }

        $attempts = 0;
        $usedCacheAny = false;
        $matched = null;
        $lastTriedQuery = null;

        foreach ($candidates as $cand) {
            $attempts++;
            $lastTriedQuery = $cand['query'];
            $lookup = $this->lookupSingleQuery($cand['query'], $cand['base_confidence'], $utcRef);
            if ($lookup['used_cache']) {
                $usedCacheAny = true;
            }
            if ($lookup['found']) {
                $matched = $lookup;
                break;
            }
        }

        $utcNowStr = $utcRef->format('Y-m-d H:i:s');
        if ($matched !== null) {
            $this->geoRepo->updateSiteGeocodeResult(
                siteId: $siteId,
                found: true,
                lat: (float)$matched['lat'],
                lng: (float)$matched['lng'],
                confidence: (float)$matched['confidence'],
                queryUsed: (string)$matched['query_used'],
                utcNow: $utcNowStr
            );
        } else {
            $this->geoRepo->updateSiteGeocodeResult(
                siteId: $siteId,
                found: false,
                lat: null,
                lng: null,
                confidence: 0.0,
                queryUsed: $lastTriedQuery,
                utcNow: $utcNowStr
            );
        }

        if ($actorAdminId !== null) {
            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'SITE_GEOCODED',
                'SITE',
                $siteId,
                json_encode(['location_status' => $site['location_status']]) ?: null,
                json_encode([
                    'found' => $matched !== null,
                    'confidence' => $matched ? (float)$matched['confidence'] : 0.0,
                    'used_cache' => $usedCacheAny,
                    'location_status' => 'UNVERIFIED',
                ]) ?: null
            );
        }

        $updatedSite = $this->siteRepo->findSiteWithClaimContext($siteId) ?: $site;

        return [
            'success' => true,
            'found' => $matched !== null,
            'used_cache' => $usedCacheAny,
            'query_used' => $matched ? $matched['query_used'] : $lastTriedQuery,
            'attempts' => $attempts,
            'confidence' => $matched ? round((float)$matched['confidence'], 3) : 0.0,
            'location_status' => (string)$updatedSite['location_status'],
            'site' => $updatedSite,
        ];
    }

    /**
     * Enqueue sites for rate-limited background geocoding via backend/bin/geocode-sites.php.
     *
     * @param list<int>|null $siteIds
     * @return array{success: bool, queued: int, skipped_already_queued: int}
     */
    public function enqueueSites(?array $siteIds, bool $onlyMissing, int $actorAdminId, ?DateTimeImmutable $nowUtc = null): array
    {
        $utcStr = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
        $res = $this->geoRepo->enqueueSites($siteIds, $onlyMissing, $utcStr);

        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'SITES_GEOCODE_QUEUED',
            'SITE',
            null,
            null,
            json_encode($res + ['only_missing' => $onlyMissing]) ?: null
        );

        return ['success' => true] + $res;
    }

    /**
     * Drain up to $limit queued geocoding jobs respecting <= 1 Nominatim req/s.
     *
     * @return array{processed: int, succeeded: int, failed: int, deferred: int}
     */
    public function processQueue(int $limit = 25, ?DateTimeImmutable $nowUtc = null): array
    {
        $utcRef = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $utcStr = $utcRef->format('Y-m-d H:i:s');
        $jobs = $this->geoRepo->listDueJobs(max(1, min(200, $limit)), $utcStr);

        $processed = 0;
        $succeeded = 0;
        $failed = 0;
        $deferred = 0;

        foreach ($jobs as $job) {
            $jobId = (int)$job['id'];
            $siteId = (int)$job['site_id'];
            $this->geoRepo->markJobProcessing($jobId, $utcStr);
            $processed++;

            try {
                $result = $this->geocodeSite($siteId, null, $utcRef);
                $this->geoRepo->markJobCompleted($jobId, true, $result['found'] ? null : 'No match on Nominatim', $utcStr);
                if ($result['found']) {
                    $succeeded++;
                } else {
                    $failed++;
                }
            } catch (Throwable $e) {
                if ((int)$job['attempts'] >= 2) {
                    $this->geoRepo->markJobCompleted($jobId, false, $e->getMessage(), $utcStr);
                    $failed++;
                } else {
                    $nextRun = $utcRef->modify('+10 minutes')->format('Y-m-d H:i:s');
                    $this->geoRepo->rescheduleJob($jobId, $e->getMessage(), $nextRun, $utcStr);
                    $deferred++;
                }
            }
        }

        return [
            'processed' => $processed,
            'succeeded' => $succeeded,
            'failed' => $failed,
            'deferred' => $deferred,
        ];
    }

    /**
     * @return array{found: bool, used_cache: bool, lat: ?float, lng: ?float, confidence: float, query_used: string}
     */
    private function lookupSingleQuery(string $query, float $baseConfidence, DateTimeImmutable $utcRef): array
    {
        $queryHash = hash('sha256', strtolower(trim($query)));
        $utcNow = $utcRef->format('Y-m-d H:i:s');

        $cached = $this->geoRepo->findCache($queryHash, $utcNow);
        if ($cached !== null) {
            $found = (int)$cached['found'] === 1 && $cached['lat'] !== null && $cached['lng'] !== null;
            return [
                'found' => $found,
                'used_cache' => true,
                'lat' => $found ? (float)$cached['lat'] : null,
                'lng' => $found ? (float)$cached['lng'] : null,
                'confidence' => $found ? min($baseConfidence, (float)$cached['confidence']) : 0.0,
                'query_used' => $query,
            ];
        }

        $this->throttleNominatim($utcRef);

        $userAgent = EnvLoader::get('NOMINATIM_USER_AGENT')
            ?: 'CronsInvoiceOps/1.0 (+https://invoice.crons.online; contact@crons.online)';

        $url = self::NOMINATIM_ENDPOINT . '?' . http_build_query([
            'q' => $query,
            'format' => 'jsonv2',
            'limit' => 1,
            'countrycodes' => 'in',
            'addressdetails' => 1,
        ]);

        $resp = $this->http->request('GET', $url, [
            'User-Agent' => $userAgent,
            'Accept' => 'application/json',
            'Accept-Language' => 'en',
        ], null, 12);

        if ($resp['status'] === 429 || $resp['status'] >= 500 || $resp['status'] === 0) {
            throw new ApiException(502, 'GEOCODER_UNAVAILABLE', "Nominatim upstream returned HTTP {$resp['status']}.");
        }

        if ($resp['status'] < 200 || $resp['status'] >= 300) {
            return [
                'found' => false,
                'used_cache' => false,
                'lat' => null,
                'lng' => null,
                'confidence' => 0.0,
                'query_used' => $query,
            ];
        }

        $decoded = json_decode($resp['body'], true);
        if (!is_array($decoded) || $decoded === []) {
            // Cache negative lookup briefly to protect Nominatim quota against repeated retries
            $this->geoRepo->upsertCache([
                'query_hash' => $queryHash,
                'query_text' => $query,
                'provider' => 'nominatim',
                'found' => false,
                'lat' => null,
                'lng' => null,
                'display_name' => null,
                'confidence' => 0.0,
                'result_class' => null,
                'result_type' => null,
                'fetched_at' => $utcNow,
                'expires_at' => $utcRef->modify('+' . self::CACHE_TTL_MISS_DAYS . ' days')->format('Y-m-d H:i:s'),
            ]);

            return [
                'found' => false,
                'used_cache' => false,
                'lat' => null,
                'lng' => null,
                'confidence' => 0.0,
                'query_used' => $query,
            ];
        }

        $first = $decoded[0];
        $lat = isset($first['lat']) ? (float)$first['lat'] : null;
        $lng = isset($first['lon']) ? (float)$first['lon'] : null;
        if ($lat === null || $lng === null) {
            return [
                'found' => false,
                'used_cache' => false,
                'lat' => null,
                'lng' => null,
                'confidence' => 0.0,
                'query_used' => $query,
            ];
        }

        $class = isset($first['class']) ? (string)$first['class'] : null;
        $type = isset($first['type']) ? (string)$first['type'] : null;
        $confidence = self::computeConfidence($baseConfidence, $class, $type);

        $this->geoRepo->upsertCache([
            'query_hash' => $queryHash,
            'query_text' => $query,
            'provider' => 'nominatim',
            'found' => true,
            'lat' => $lat,
            'lng' => $lng,
            'display_name' => $first['display_name'] ?? null,
            'confidence' => $confidence,
            'result_class' => $class,
            'result_type' => $type,
            'fetched_at' => $utcNow,
            'expires_at' => $utcRef->modify('+' . self::CACHE_TTL_FOUND_DAYS . ' days')->format('Y-m-d H:i:s'),
        ]);

        return [
            'found' => true,
            'used_cache' => false,
            'lat' => $lat,
            'lng' => $lng,
            'confidence' => $confidence,
            'query_used' => $query,
        ];
    }

    /**
     * Enforce strictly <= 1 Nominatim HTTP request per second across both process and persistent workers.
     */
    private function throttleNominatim(DateTimeImmutable $utcRef): void
    {
        $persistedLast = $this->geoRepo->getLastNominatimTimestampSec();
        $last = max($persistedLast, $this->inProcessLastReqSec);
        $now = ($this->microtimeFn)();
        $elapsed = $now - $last;

        if ($last > 0.0 && $elapsed < self::MIN_REQUEST_INTERVAL_SEC) {
            $waitSec = self::MIN_REQUEST_INTERVAL_SEC - $elapsed;
            ($this->usleepFn)((int)ceil($waitSec * 1_000_000));
            $now = ($this->microtimeFn)();
        }

        $this->inProcessLastReqSec = $now;
        $this->geoRepo->setLastNominatimTimestampSec($now, $utcRef->format('Y-m-d H:i:s'));
    }

    private static function computeConfidence(float $baseConfidence, ?string $class, ?string $type): float
    {
        $typeLower = strtolower((string)$type);
        $classLower = strtolower((string)$class);

        $cap = 1.0;
        if ($classLower === 'boundary' || $typeLower === 'state') {
            $cap = 0.35;
        } elseif ($typeLower === 'county' || $typeLower === 'state_district') {
            $cap = 0.45;
        } elseif (in_array($typeLower, ['city', 'town', 'village', 'suburb', 'hamlet'], true)) {
            $cap = 0.65;
        } elseif ($classLower === 'highway') {
            $cap = 0.80;
        }

        return round(min($baseConfidence, $cap), 3);
    }

    private static function cleanIndianAddress(string $address): string
    {
        $cleaned = preg_replace('/\b(Dist\.?|District)\s+/i', '', $address) ?? $address;
        $cleaned = preg_replace('/\b(Grd\.?|Ground|First|1st|Second|2nd|Third|3rd)\s+Floor\b/i', '', $cleaned) ?? $cleaned;
        $cleaned = preg_replace('/\s+,/', ',', $cleaned) ?? $cleaned;
        $cleaned = preg_replace('/,{2,}/', ',', $cleaned) ?? $cleaned;
        return trim((string)preg_replace('/\s+/', ' ', $cleaned), " ,");
    }

    private static function isNoiseSegment(string $segment): bool
    {
        $lower = strtolower(trim($segment));
        if ($lower === '') {
            return true;
        }
        return (bool)preg_match('/^(ward|shop|plot|flat|house|door|bldg|floor|grd|ground)\s*(no\.?|number)?\s*[-:#]?\s*[a-z0-9\/-]*$/i', $lower);
    }

    private static function extractLocalityTail(string $segment): string
    {
        // Strip leading road/quarter/sector prefixes when multiple space-separated tokens end with a town/locality name
        $words = preg_split('/\s+/', trim($segment)) ?: [];
        if (count($words) <= 1) {
            return trim($segment);
        }
        return trim((string)end($words));
    }
}
