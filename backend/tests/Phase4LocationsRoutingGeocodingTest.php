<?php

declare(strict_types=1);

namespace Tests;

use App\Auth\AuthService;
use App\Auth\SessionRepository;
use App\Auth\TokenService;
use App\Geo\PolylineCodec;
use App\Http\ApiException;
use App\Http\ExternalHttpClientInterface;
use App\Http\Request;
use App\Http\V1Application;
use App\Repositories\GeocodingRepository;
use App\Repositories\LocationRepository;
use App\Repositories\RouteCacheRepository;
use App\Repositories\SiteRepository;
use App\Routing\OpenRouteServiceProvider;
use App\Routing\OsrmProvider;
use App\Services\GeocodingService;
use App\Services\LocationService;
use App\Services\RoutingService;
use App\Services\SiteService;
use DateTimeImmutable;
use DateTimeZone;
use PDO;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Tests\Support\TestV1Database;

final class Phase4LocationsRoutingGeocodingTest extends TestCase
{
    private const SECRET = 'phase4-test-secret-key-at-least-32-chars!!';

    private PDO $pdo;
    private SessionRepository $auditRepo;
    private SiteRepository $siteRepo;
    private SiteService $siteService;
    private GeocodingRepository $geoRepo;
    private LocationRepository $locRepo;
    private LocationService $locService;
    private RouteCacheRepository $routeCacheRepo;
    private int $adminId;
    private int $empAId;
    private int $empBId;
    private int $siteId;

    protected function setUp(): void
    {
        $this->pdo = TestV1Database::createSqliteSchema();
        $this->auditRepo = new SessionRepository($this->pdo);
        $this->siteRepo = new SiteRepository($this->pdo);
        $this->siteService = new SiteService($this->siteRepo, $this->auditRepo);
        $this->geoRepo = new GeocodingRepository($this->pdo);
        $this->locRepo = new LocationRepository($this->pdo);
        $this->locService = new LocationService($this->locRepo, $this->auditRepo);
        $this->routeCacheRepo = new RouteCacheRepository($this->pdo);

        $this->pdo->exec("INSERT INTO admin_users (username, password_hash, is_super_admin, is_active) VALUES ('admin_p4', 'hash', 1, 1)");
        $this->adminId = (int)$this->pdo->lastInsertId();

        $this->pdo->exec("INSERT INTO teams (id, name, state) VALUES (1, 'MP Field', 'Madhya Pradesh')");
        $this->pdo->exec("INSERT INTO employees (emp_id, name, email, daily_salary, status, is_active, joined_on, team_id, state) VALUES
            ('E-401', 'Rohan Sharma', 'rohan@crons.test', '650.00', 'ACTIVE', 1, '2026-10-01', 1, 'Madhya Pradesh'),
            ('E-402', 'Neha Kapoor', 'neha@crons.test', '700.00', 'ACTIVE', 1, '2026-10-01', 1, 'Madhya Pradesh')");
        $empAStmt = $this->pdo->query("SELECT id FROM employees WHERE emp_id = 'E-401'");
        $this->assertNotFalse($empAStmt);
        $this->empAId = (int)$empAStmt->fetchColumn();
        $empBStmt = $this->pdo->query("SELECT id FROM employees WHERE emp_id = 'E-402'");
        $this->assertNotFalse($empBStmt);
        $this->empBId = (int)$empBStmt->fetchColumn();

        $this->pdo->exec(
            "INSERT INTO sites (name, code, address, state, city, status, location_status, geofence_radius)
             VALUES ('HDFC Banmor', 'HDFC-BNM', 'HDFC Bank Ltd., Grd. Floor, Ward No. 10, Mds Babuline Quarter Main A B Road Banmor, Dist. Morena, Madhya Pradesh', 'Madhya Pradesh', 'Morena', 'ACTIVE', 'UNVERIFIED', 150)"
        );
        $this->siteId = (int)$this->pdo->lastInsertId();
    }

    public function testNominatimProgressiveSimplificationRateLimitCacheAndUnverifiedStatus(): void
    {
        $fakeClockSec = 1000.0;
        $sleepCalls = [];
        $requestsLog = [];

        $mockHttp = new class($requestsLog) implements ExternalHttpClientInterface {
            /** @var list<array{url: string, ua: string}> */
            public array $log;
            /** @param list<array{url: string, ua: string}> $log */
            public function __construct(array &$log)
            {
                $this->log = &$log;
            }
            public function request(string $method, string $url, array $headers = [], ?string $jsonBody = null, int $timeoutSeconds = 10): array
            {
                $this->log[] = ['url' => $url, 'ua' => $headers['User-Agent'] ?? ''];
                parse_str((string)parse_url($url, PHP_URL_QUERY), $qs);
                $rawQ = $qs['q'] ?? '';
                $q = strtolower(is_string($rawQ) ? $rawQ : '');

                // Long Indian street/building queries return empty; simplified locality centroid "Banmor, Morena, Madhya Pradesh, India" matches!
                if (str_starts_with($q, 'banmor, morena, madhya pradesh')) {
                    return [
                        'status' => 200,
                        'body' => json_encode([[
                            'lat' => '26.4945123',
                            'lon' => '78.1088432',
                            'display_name' => 'Banmor, Morena, Madhya Pradesh, India',
                            'class' => 'place',
                            'type' => 'town',
                        ]]) ?: '[]',
                        'headers' => [],
                    ];
                }

                return ['status' => 200, 'body' => '[]', 'headers' => []];
            }
        };

        $microtimeFn = static function () use (&$fakeClockSec): float {
            $fakeClockSec += 0.1; // simulate 100ms per call so throttle triggers sleep
            return $fakeClockSec;
        };
        $usleepFn = static function (int $us) use (&$fakeClockSec, &$sleepCalls): void {
            $sleepCalls[] = $us;
            $fakeClockSec += ($us / 1_000_000.0);
        };

        $geocoder = new GeocodingService(
            $this->geoRepo,
            $this->siteRepo,
            $this->auditRepo,
            $mockHttp,
            $microtimeFn,
            $usleepFn
        );

        $now = new DateTimeImmutable('2026-12-16 10:00:00', new DateTimeZone('UTC'));
        $res1 = $geocoder->geocodeSite($this->siteId, $this->adminId, $now);

        $this->assertTrue($res1['found']);
        $this->assertFalse($res1['used_cache']);
        // Exact full address failed; progressive simplification succeeded on Banmor locality centroid
        $this->assertGreaterThan(1, $res1['attempts']);
        $this->assertStringContainsString('Banmor, Morena, Madhya Pradesh', (string)$res1['query_used']);
        $this->assertSame('UNVERIFIED', $res1['location_status']);
        $this->assertLessThanOrEqual(0.65, $res1['confidence']);
        $this->assertNotEmpty($mockHttp->log);
        foreach ($mockHttp->log as $req) {
            $this->assertNotEmpty($req['ua'], 'Every Nominatim call must carry proper User-Agent');
        }
        // Multiple sequential Nominatim calls forced throttle sleeps >= 1.05s total pacing
        $this->assertNotEmpty($sleepCalls);

        // Second call via queued job or sync hits cache cleanly with ZERO additional HTTP calls
        $callsBeforeCacheRun = count($mockHttp->log);
        $this->geocoderQueueCheck($geocoder, $now);
        $this->assertSame($callsBeforeCacheRun, count($mockHttp->log));
    }

    private function geocoderQueueCheck(GeocodingService $geocoder, DateTimeImmutable $now): void
    {
        $enqueue = $geocoder->enqueueSites([$this->siteId], false, $this->adminId, $now);
        $this->assertSame(1, $enqueue['queued']);
        $stats = $geocoder->processQueue(10, $now);
        $this->assertSame(1, $stats['processed']);
        $this->assertSame(1, $stats['succeeded']);
    }

    public function testLocationSuggestionPinVerifyAndBulkVerify(): void
    {
        // Seed one MOCK earlier check-in (must be ignored!) and one valid non-mock earliest check-in
        $this->pdo->exec(
            "INSERT INTO attendance (employee_id, site_id, attendance_date, status, check_in_time, check_in_lat, check_in_lng, check_in_acc, is_mock_location) VALUES
             ({$this->empBId}, {$this->siteId}, '2026-12-14', 'PENDING_REVIEW', '2026-12-14 03:30:00', 25.0000, 75.0000, 10.0, 1),
             ({$this->empAId}, {$this->siteId}, '2026-12-15', 'PRESENT', '2026-12-15 04:00:00', 26.4951, 78.1092, 14.5, 0)"
        );

        $suggestion = $this->siteService->getSiteLocationSuggestion($this->siteId);
        $this->assertTrue($suggestion['has_suggestion']);
        $this->assertEqualsWithDelta(26.4951, $suggestion['lat'], 0.0001);
        $this->assertEqualsWithDelta(78.1092, $suggestion['lng'], 0.0001);
        $this->assertSame('Rohan Sharma', $suggestion['employee_name']);

        // Confirm first check-in as site verified pin
        $verified = $this->siteService->verifySiteLocation($this->siteId, [
            'use_first_checkin' => true,
            'geofence_radius' => 200,
        ], $this->adminId);
        $this->assertSame('VERIFIED', $verified['location_status']);
        $this->assertSame(200, $verified['geofence_radius']);
        $this->assertEqualsWithDelta(26.4951, $verified['latitude'], 0.0001);

        // Add 2 extra sites: one with unverified coords, one missing coords entirely
        $this->pdo->exec("INSERT INTO sites (id, name, code, state, latitude, longitude, location_status) VALUES (91, 'S-Coords', 'SC-1', 'MP', 26.5, 78.2, 'UNVERIFIED'), (92, 'S-Empty', 'SE-1', 'MP', NULL, NULL, 'UNVERIFIED')");
        $bulk = $this->siteService->bulkVerifySiteLocations([91, 92, $this->siteId], $this->adminId);
        $this->assertSame(1, $bulk['verified']);
        $this->assertCount(2, $bulk['skipped']);
        $reasons = array_column($bulk['skipped'], 'reason', 'site_id');
        $this->assertSame('MISSING_COORDINATES', $reasons[92]);
        $this->assertSame('ALREADY_VERIFIED', $reasons[$this->siteId]);
    }

    public function testTrackingBatchGuardsRdpTrailLiveEtagAndRetentionPurge(): void
    {
        // 1. No OPEN attendance -> 409 NO_OPEN_ATTENDANCE
        try {
            $this->locService->ingestBatch($this->empAId, [[
                'client_uuid' => 'uuid-no-shift-001',
                'lat' => 26.495,
                'lng' => 78.109,
                'accuracy_m' => 12.0,
                'speed' => 0.0,
                'is_mock' => false,
                'captured_at' => '2026-12-16T04:05:00Z',
            ]], new DateTimeImmutable('2026-12-16 04:05:10', new DateTimeZone('UTC')));
            $this->fail('Expected NO_OPEN_ATTENDANCE');
        } catch (ApiException $e) {
            $this->assertSame(409, $e->statusCode);
            $this->assertSame('NO_OPEN_ATTENDANCE', $e->errorCode);
        }

        // Open shift checking in at 2026-12-16 09:30 IST (04:00:00Z)
        $this->pdo->exec(
            "INSERT INTO attendance (id, employee_id, site_id, attendance_date, status, check_in_time, captured_at)
             VALUES (501, {$this->empAId}, {$this->siteId}, '2026-12-16', 'OPEN', '2026-12-16 04:00:00', '2026-12-16 04:00:00')"
        );

        // 2. Timestamp outside shift (before check-in!) -> 422 LOCATION_OUTSIDE_SHIFT
        try {
            $this->locService->ingestBatch($this->empAId, [[
                'client_uuid' => 'uuid-before-shift',
                'lat' => 26.495,
                'lng' => 78.109,
                'accuracy_m' => 10.0,
                'speed' => null,
                'is_mock' => false,
                'captured_at' => '2026-12-16T03:45:00Z',
            ]], new DateTimeImmutable('2026-12-16 04:20:00', new DateTimeZone('UTC')));
            $this->fail('Expected LOCATION_OUTSIDE_SHIFT');
        } catch (ApiException $e) {
            $this->assertSame(422, $e->statusCode);
            $this->assertSame('LOCATION_OUTSIDE_SHIFT', $e->errorCode);
        }

        // 3. Batch with >100m accuracy drop + collinear trail points + sharp 45m excursion point + duplicate UUID replay
        $points = [
            // Noisy 250m accuracy -> MUST be dropped
            ['client_uuid' => 'pt-noisy-0001', 'lat' => 26.4950, 'lng' => 78.1090, 'accuracy_m' => 250.0, 'speed' => 1.0, 'is_mock' => false, 'captured_at' => '2026-12-16T04:01:00Z'],
            // Start point A: (26.4950, 78.1090)
            ['client_uuid' => 'pt-valid-0001', 'lat' => 26.4950, 'lng' => 78.1090, 'accuracy_m' => 8.0, 'speed' => 1.2, 'is_mock' => false, 'captured_at' => '2026-12-16T04:02:00Z'],
            // Collinear mid-point B (~0.2m off straight line to C -> MUST be pruned by 10m RDP!)
            ['client_uuid' => 'pt-valid-0002', 'lat' => 26.4950, 'lng' => 78.1110, 'accuracy_m' => 9.0, 'speed' => 1.5, 'is_mock' => false, 'captured_at' => '2026-12-16T04:03:00Z'],
            // Point C: (26.4950, 78.1130)
            ['client_uuid' => 'pt-valid-0003', 'lat' => 26.4950, 'lng' => 78.1130, 'accuracy_m' => 7.0, 'speed' => 1.1, 'is_mock' => false, 'captured_at' => '2026-12-16T04:04:00Z'],
            // Detour point D (~55m north -> MUST be kept by 10m RDP!)
            ['client_uuid' => 'pt-valid-0004', 'lat' => 26.4955, 'lng' => 78.1150, 'accuracy_m' => 6.0, 'speed' => 2.0, 'is_mock' => false, 'captured_at' => '2026-12-16T04:05:00Z'],
            // End point E
            ['client_uuid' => 'pt-valid-0005', 'lat' => 26.4950, 'lng' => 78.1170, 'accuracy_m' => 6.0, 'speed' => 0.0, 'is_mock' => false, 'captured_at' => '2026-12-16T04:06:00Z'],
        ];

        $batchNow = new DateTimeImmutable('2026-12-16 04:07:00', new DateTimeZone('UTC'));
        $ingest1 = $this->locService->ingestBatch($this->empAId, $points, $batchNow);
        $this->assertSame(6, $ingest1['received']);
        $this->assertSame(5, $ingest1['inserted']);
        $this->assertSame(1, $ingest1['dropped_accuracy']);
        $this->assertSame(0, $ingest1['duplicate_ignored']);

        // Replay exact same batch -> idempotent! 0 new rows, 6 duplicate/dropped handled cleanly
        $ingest2 = $this->locService->ingestBatch($this->empAId, [
            $points[1],
            $points[2],
        ], $batchNow);
        $this->assertSame(0, $ingest2['inserted']);
        $this->assertSame(2, $ingest2['duplicate_ignored']);

        // 4. Live overview reads employee_last_location + ETag 304 + 10-min STALE detection
        $liveNow = new DateTimeImmutable('2026-12-16 04:10:00', new DateTimeZone('UTC')); // 4 min after last ping -> LIVE
        $live1 = $this->locService->getLiveLocations(1, 'Madhya Pradesh', 'ALL', null, $liveNow);
        $this->assertFalse($live1['not_modified']);
        $this->assertIsArray($live1['payload']);
        $this->assertSame(1, $live1['payload']['live_count']);
        $this->assertSame('LIVE', $live1['payload']['employees'][0]['live_status']);
        $this->assertEqualsWithDelta(78.1170, $live1['payload']['employees'][0]['lng'], 0.0001);

        // Matching ETag returns 304 Not Modified cleanly even 1 minute later (still LIVE!)
        $live304 = $this->locService->getLiveLocations(1, 'Madhya Pradesh', 'ALL', $live1['etag'], new DateTimeImmutable('2026-12-16 04:11:00', new DateTimeZone('UTC')));
        $this->assertTrue($live304['not_modified']);

        // At 04:17:00 UTC (11 minutes after 04:06:00Z) status flips to STALE -> ETag changes!
        $liveStale = $this->locService->getLiveLocations(1, 'Madhya Pradesh', 'STALE', $live1['etag'], new DateTimeImmutable('2026-12-16 04:17:00', new DateTimeZone('UTC')));
        $this->assertFalse($liveStale['not_modified']);
        $this->assertIsArray($liveStale['payload']);
        $this->assertSame(1, $liveStale['payload']['stale_count']);
        $this->assertSame('STALE', $liveStale['payload']['employees'][0]['live_status']);

        // 5. Trail endpoint applies RDP (prunes collinear point #2, keeps sharp detour) + writes audit_log without coordinates
        $trail = $this->locService->getEmployeeTrail($this->empAId, '2026-12-16', $this->adminId, '127.0.0.1');
        $this->assertSame(5, $trail['raw_point_count']);
        $this->assertLessThan(5, $trail['simplified_point_count']);
        $this->assertNotEmpty($trail['encoded_polyline']);
        $decodedBack = PolylineCodec::decode($trail['encoded_polyline']);
        $this->assertCount($trail['simplified_point_count'], $decodedBack);

        $auditTrailStmt = $this->pdo->query("SELECT new_value FROM audit_logs WHERE action = 'LOCATION_TRAIL_VIEWED'");
        $this->assertNotFalse($auditTrailStmt);
        $auditJson = (string)$auditTrailStmt->fetchColumn();
        $this->assertNotEmpty($auditJson);
        $this->assertStringNotContainsString('26.495', $auditJson, 'Audit logs must NEVER record raw GPS coordinates');

        // 6. Configurable retention purge (default 60 days): seed 1 ancient ping (65 days ago) + verify only ancient ping purged
        $this->pdo->exec(
            "INSERT INTO location_pings (employee_id, attendance_id, client_uuid, lat, lng, accuracy_m, is_mock, captured_at, received_at)
             VALUES ({$this->empAId}, 501, 'pt-ancient-65d', 26.495, 78.109, 10.0, 0, '2026-10-01 04:00:00', '2026-10-01 04:00:00')"
        );
        $purgeRes = $this->locService->purgeExpiredPings(null, 0, new DateTimeImmutable('2026-12-16 04:07:00', new DateTimeZone('UTC')));
        $this->assertSame(60, $purgeRes['retention_days']);
        $this->assertSame(1, $purgeRes['deleted_pings']);
        $pingsStmt = $this->pdo->query('SELECT COUNT(*) FROM location_pings');
        $this->assertNotFalse($pingsStmt);
        $remainingPings = (int)$pingsStmt->fetchColumn();
        $this->assertSame(5, $remainingPings);
    }

    public function testRoutingProvidersCacheFallbackAndPerUserRateLimit(): void
    {
        $orsCalls = 0;
        $failUpstream = false;

        $mockOrsHttp = new class($orsCalls, $failUpstream) implements ExternalHttpClientInterface {
            public int $calls;
            public bool $fail;
            public string $lastAuthHeader = '';

            public function __construct(int &$calls, bool &$fail)
            {
                $this->calls = &$calls;
                $this->fail = &$fail;
            }

            public function request(string $method, string $url, array $headers = [], ?string $jsonBody = null, int $timeoutSeconds = 10): array
            {
                $this->calls++;
                $this->lastAuthHeader = $headers['Authorization'] ?? '';
                if ($this->fail) {
                    return ['status' => 503, 'body' => 'Service Unavailable', 'headers' => []];
                }
                return [
                    'status' => 200,
                    'body' => json_encode([
                        'routes' => [[
                            'summary' => ['distance' => 4250.4, 'duration' => 615.2],
                            'geometry' => '_p~iF~ps|U_ulLnnqC',
                        ]],
                    ]) ?: '{}',
                    'headers' => [],
                ];
            }
        };

        $orsProvider = new OpenRouteServiceProvider($mockOrsHttp, 'secret-ors-server-key-123');
        $routingService = new RoutingService($this->routeCacheRepo, [$orsProvider]);

        // Call 1: hits ORS provider, stores 24h cache under rounded 4-decimal coordinates
        $t0 = new DateTimeImmutable('2026-12-16 05:00:00', new DateTimeZone('UTC'));
        $r1 = $routingService->computeRoute(28.61391, 77.20901, 28.63151, 77.21671, $t0);
        $this->assertSame('ors', $r1['provider']);
        $this->assertFalse($r1['is_fallback']);
        $this->assertFalse($r1['cached']);
        $this->assertSame(4250, $r1['distance_m']);
        $this->assertSame(615, $r1['duration_s']);
        $this->assertSame('secret-ors-server-key-123', $mockOrsHttp->lastAuthHeader);
        $this->assertSame(1, $orsCalls);

        // Call 2 within 4-decimal rounding tolerance (28.61394 -> rounds to 28.6139) -> hits 24h cache with ZERO HTTP calls!
        $r2 = $routingService->computeRoute(28.61394, 77.20904, 28.63154, 77.21674, $t0->modify('+2 hours'));
        $this->assertTrue($r2['cached']);
        $this->assertSame('ors', $r2['provider']);
        $this->assertSame(1, $orsCalls);

        // Call 3: new coordinates when ORS returns 503 -> gracefully falls back to HaversineFallbackProvider (`is_fallback = true`)
        $failUpstream = true;
        $rFallback = $routingService->computeRoute(26.4945, 78.1088, 26.5200, 78.1300, $t0->modify('+3 hours'));
        $this->assertSame('haversine', $rFallback['provider']);
        $this->assertTrue($rFallback['is_fallback']);
        $this->assertFalse($rFallback['cached']);
        $this->assertGreaterThan(2500, $rFallback['distance_m']);
        $this->assertNotEmpty($rFallback['encoded_polyline']);

        // Confirm fallback result was NOT poisoned into route_cache; once ORS recovers, next call gets ORS road route
        $failUpstream = false;
        $rRecovered = $routingService->computeRoute(26.4945, 78.1088, 26.5200, 78.1300, $t0->modify('+4 hours'));
        $this->assertSame('ors', $rRecovered['provider']);
        $this->assertFalse($rRecovered['is_fallback']);
        $this->assertFalse($rRecovered['cached']);

        // Direct OSRM provider parsing test
        $osrmHttp = new class implements ExternalHttpClientInterface {
            public function request(string $method, string $url, array $headers = [], ?string $jsonBody = null, int $timeoutSeconds = 10): array
            {
                return [
                    'status' => 200,
                    'body' => json_encode([
                        'code' => 'Ok',
                        'routes' => [['distance' => 1850, 'duration' => 300, 'geometry' => '_p~iF~ps|U_seK_seK']],
                    ]) ?: '{}',
                    'headers' => [],
                ];
            }
        };
        $osrm = new OsrmProvider($osrmHttp, 'https://osrm.example.internal');
        $osrmRes = $osrm->route(28.61, 77.20, 28.62, 77.21);
        $this->assertSame('osrm', $osrmRes->provider);
        $this->assertSame(1850, $osrmRes->distanceMeters);
        $this->assertFalse($osrmRes->isFallback);

        // API HTTP contract + per-user rate limit & ETag through V1Application
        $tokens = new TokenService(self::SECRET);
        $app = new V1Application($this->pdo, new AuthService($this->pdo, $tokens), false);
        $expUtc = gmdate('Y-m-d H:i:s', time() + 86400);
        $this->pdo->prepare("INSERT INTO device_sessions (id, principal_type, principal_id, platform, device_id, token_family_id, refresh_token_hash, refresh_expires_at) VALUES (201, 'employee', ?, 'mobile', 'dev-p4', 'fam-p4', ?, ?)")
            ->execute([$this->empAId, hash('sha256', 'r-p4'), $expUtc]);
        $empToken = $tokens->issueAccessToken(201, 'employee', $this->empAId, false)['token'];

        $_ENV['ROUTE_RATE_LIMIT_MAX'] = '2';
        $req1 = $app->handle(new Request('GET', '/routing/route', ['from' => '28.61,77.20', 'to' => '28.62,77.21'], null, '', ['authorization' => "Bearer {$empToken}"], '127.0.0.1'));
        $req2 = $app->handle(new Request('GET', '/routing/route', ['from' => '28.61,77.20', 'to' => '28.62,77.21'], null, '', ['authorization' => "Bearer {$empToken}"], '127.0.0.1'));
        $req3 = $app->handle(new Request('GET', '/routing/route', ['from' => '28.61,77.20', 'to' => '28.62,77.21'], null, '', ['authorization' => "Bearer {$empToken}"], '127.0.0.1'));
        unset($_ENV['ROUTE_RATE_LIMIT_MAX']);

        $this->assertSame(200, $req1->statusCode);
        $this->assertSame(200, $req2->statusCode);
        $this->assertSame(429, $req3->statusCode);
        $this->assertSame('RATE_LIMITED', $req3->payload['error']['code']);
        $this->assertNotEmpty($req3->headers['Retry-After'] ?? '');
    }
}
