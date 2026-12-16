<?php

declare(strict_types=1);

/**
 * Scheduled CLI cron job (e.g. daily 02:00 IST):
 * Purges `location_pings` older than configured `location_retention_days` (default 60)
 * along with expired `route_cache` and `geocode_cache` rows.
 */

/** @var PDO $pdo */
$pdo = require __DIR__ . '/bootstrap.php';

use App\Auth\SessionRepository;
use App\Repositories\GeocodingRepository;
use App\Repositories\LocationRepository;
use App\Repositories\RouteCacheRepository;
use App\Services\LocationService;

$daysOverride = null;
foreach ($argv ?? [] as $arg) {
    if (str_starts_with($arg, '--days=')) {
        $parsed = (int)substr($arg, 7);
        if ($parsed >= 1) {
            $daysOverride = $parsed;
        }
    }
}

$auditRepo = new SessionRepository($pdo);
$locRepo = new LocationRepository($pdo);
$locService = new LocationService($locRepo, $auditRepo);
$routeCacheRepo = new RouteCacheRepository($pdo);
$geoRepo = new GeocodingRepository($pdo);

$nowUtc = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$nowUtcStr = $nowUtc->format('Y-m-d H:i:s');

$purgeStats = $locService->purgeExpiredPings($daysOverride, 0, $nowUtc);
$purgedRoutes = $routeCacheRepo->purgeExpired($nowUtcStr);
$purgedGeocode = $geoRepo->purgeExpiredCache($nowUtcStr);

$istNow = $nowUtc->setTimezone(new DateTimeZone('Asia/Kolkata'))->format('Y-m-d H:i:s P');
echo "[{$istNow}] Purged {$purgeStats['deleted_pings']} location ping(s) older than {$purgeStats['retention_days']}d (cutoff {$purgeStats['cutoff_utc']} UTC), {$purgedRoutes} expired route(s), {$purgedGeocode} expired geocode cache entries.\n";
exit(0);
