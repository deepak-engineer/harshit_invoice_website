<?php

declare(strict_types=1);

/**
 * Scheduled CLI worker (e.g. every 5 minutes via cron):
 * Processes queued Nominatim geocoding jobs at <= 1 request/second with progressive simplification.
 */

/** @var PDO $pdo */
$pdo = require __DIR__ . '/bootstrap.php';

use App\Auth\SessionRepository;
use App\Repositories\GeocodingRepository;
use App\Repositories\SiteRepository;
use App\Services\GeocodingService;

$limit = 30;
foreach ($argv ?? [] as $arg) {
    if (str_starts_with($arg, '--limit=')) {
        $limit = max(1, min(200, (int)substr($arg, 8)));
    }
}

$auditRepo = new SessionRepository($pdo);
$siteRepo = new SiteRepository($pdo);
$geoRepo = new GeocodingRepository($pdo);
$geocoder = new GeocodingService($geoRepo, $siteRepo, $auditRepo);

$stats = $geocoder->processQueue($limit);
$istNow = (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m-d H:i:s P');

echo "[{$istNow}] Geocode queue: processed={$stats['processed']}, succeeded={$stats['succeeded']}, failed={$stats['failed']}, deferred={$stats['deferred']}.\n";
exit(0);
