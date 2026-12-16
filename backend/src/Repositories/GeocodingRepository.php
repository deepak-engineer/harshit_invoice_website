<?php

declare(strict_types=1);

namespace App\Repositories;

use DateTimeImmutable;
use DateTimeZone;
use PDO;

/**
 * Prepared-statement repository for Nominatim query cache, throttled timestamps,
 * persistent geocode queue jobs, and site coordinate/verification persistence.
 */
final class GeocodingRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findCache(string $queryHash, string $utcNow): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT query_hash, query_text, provider, found, lat, lng, display_name, confidence, result_class, result_type, fetched_at, expires_at
             FROM geocode_cache
             WHERE query_hash = ? AND expires_at > ?
             LIMIT 1'
        );
        $stmt->execute([$queryHash, $utcNow]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @param array<string, mixed> $entry
     */
    public function upsertCache(array $entry): void
    {
        $del = $this->pdo->prepare('DELETE FROM geocode_cache WHERE query_hash = ?');
        $del->execute([$entry['query_hash']]);

        $ins = $this->pdo->prepare(
            'INSERT INTO geocode_cache (
                query_hash, query_text, provider, found, lat, lng, display_name,
                confidence, result_class, result_type, fetched_at, expires_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            $entry['query_hash'],
            mb_substr((string)$entry['query_text'], 0, 500),
            $entry['provider'] ?? 'nominatim',
            !empty($entry['found']) ? 1 : 0,
            $entry['lat'],
            $entry['lng'],
            isset($entry['display_name'])
                ? mb_substr((string)$entry['display_name'], 0, 500)
                : null,
            round((float)$entry['confidence'], 3),
            $entry['result_class'] ?? null,
            $entry['result_type'] ?? null,
            $entry['fetched_at'],
            $entry['expires_at'],
        ]);
    }

    public function getLastNominatimTimestampSec(): float
    {
        $stmt = $this->pdo->prepare(
            "SELECT setting_value FROM app_settings WHERE setting_key = 'nominatim_last_request_sec' LIMIT 1"
        );
        $stmt->execute();
        $val = $stmt->fetchColumn();
        return $val !== false && $val !== null ? (float)$val : 0.0;
    }

    public function setLastNominatimTimestampSec(float $epochSec, string $utcNow): void
    {
        $key = 'nominatim_last_request_sec';
        $formatted = sprintf('%.6F', $epochSec);
        $find = $this->pdo->prepare('SELECT setting_key FROM app_settings WHERE setting_key = ? LIMIT 1');
        $find->execute([$key]);
        if ($find->fetchColumn() !== false) {
            $upd = $this->pdo->prepare('UPDATE app_settings SET setting_value = ?, updated_at = ? WHERE setting_key = ?');
            $upd->execute([$formatted, $utcNow, $key]);
            return;
        }
        $ins = $this->pdo->prepare('INSERT INTO app_settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)');
        $ins->execute([$key, $formatted, $utcNow]);
    }

    public function updateSiteGeocodeResult(
        int $siteId,
        bool $found,
        ?float $lat,
        ?float $lng,
        float $confidence,
        ?string $queryUsed,
        string $utcNow
    ): void {
        if ($found && $lat !== null && $lng !== null) {
            $stmt = $this->pdo->prepare(
                "UPDATE sites
                 SET latitude = ?, longitude = ?, location_status = 'UNVERIFIED',
                     geocode_confidence = ?, geocode_query = ?, geocode_status = 'GEOCODED', geocoded_at = ?
                 WHERE id = ?"
            );
            $stmt->execute([
                round($lat, 8),
                round($lng, 8),
                round($confidence, 3),
                $queryUsed !== null ? mb_substr($queryUsed, 0, 500) : null,
                $utcNow,
                $siteId,
            ]);
            return;
        }

        $stmt = $this->pdo->prepare(
            "UPDATE sites
             SET geocode_confidence = 0.000, geocode_query = ?, geocode_status = 'FAILED', geocoded_at = ?
             WHERE id = ?"
        );
        $stmt->execute([
            $queryUsed !== null ? mb_substr($queryUsed, 0, 500) : null,
            $utcNow,
            $siteId,
        ]);
    }

    /**
     * Enqueue sites into geocode_jobs cleanly without resetting active PENDING/PROCESSING jobs.
     *
     * @param list<int>|null $siteIds
     * @return array{queued: int, skipped_already_queued: int}
     */
    public function enqueueSites(?array $siteIds, bool $onlyMissing, string $utcNow): array
    {
        if ($siteIds !== null && $siteIds !== []) {
            $ids = array_values(array_unique(array_map('intval', $siteIds)));
            $ph = implode(',', array_fill(0, count($ids), '?'));
            $where = "id IN ({$ph})";
            if ($onlyMissing) {
                $where .= " AND (latitude IS NULL OR longitude IS NULL OR location_status = 'UNVERIFIED')";
            }
            $stmt = $this->pdo->prepare("SELECT id FROM sites WHERE {$where} ORDER BY id ASC");
            $stmt->execute($ids);
            $targetIds = array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
        } else {
            $where = $onlyMissing
                ? "(latitude IS NULL OR longitude IS NULL) AND status = 'ACTIVE'"
                : "status = 'ACTIVE' AND location_status = 'UNVERIFIED'";
            $stmt = $this->pdo->query("SELECT id FROM sites WHERE {$where} ORDER BY id ASC");
            $targetIds = $stmt !== false ? array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN)) : [];
        }

        $queued = 0;
        $skipped = 0;

        $checkStmt = $this->pdo->prepare('SELECT id, status FROM geocode_jobs WHERE site_id = ? LIMIT 1');
        $updJobStmt = $this->pdo->prepare(
            "UPDATE geocode_jobs SET status = 'PENDING', next_run_at = ?, last_error = NULL, updated_at = ? WHERE site_id = ?"
        );
        $insJobStmt = $this->pdo->prepare(
            "INSERT INTO geocode_jobs (site_id, status, attempts, next_run_at, created_at, updated_at)
             VALUES (?, 'PENDING', 0, ?, ?, ?)"
        );
        $markSiteQueued = $this->pdo->prepare("UPDATE sites SET geocode_status = 'QUEUED' WHERE id = ?");

        foreach ($targetIds as $sid) {
            $checkStmt->execute([$sid]);
            $existing = $checkStmt->fetch(PDO::FETCH_ASSOC);
            if ($existing && in_array((string)$existing['status'], ['PENDING', 'PROCESSING'], true)) {
                $skipped++;
                continue;
            }
            if ($existing) {
                $updJobStmt->execute([$utcNow, $utcNow, $sid]);
            } else {
                $insJobStmt->execute([$sid, $utcNow, $utcNow, $utcNow]);
            }
            $markSiteQueued->execute([$sid]);
            $queued++;
        }

        return [
            'queued' => $queued,
            'skipped_already_queued' => $skipped,
        ];
    }

    /**
     * Fetch due PENDING geocode jobs in deterministic FIFO order.
     *
     * @return list<array<string, mixed>>
     */
    public function listDueJobs(int $limit, string $utcNow): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT id, site_id, attempts
             FROM geocode_jobs
             WHERE status = 'PENDING' AND next_run_at <= ?
             ORDER BY next_run_at ASC, id ASC
             LIMIT ?"
        );
        $stmt->bindValue(1, $utcNow);
        $stmt->bindValue(2, $limit, PDO::PARAM_INT);
        $stmt->execute();
        return array_values($stmt->fetchAll(PDO::FETCH_ASSOC));
    }

    public function markJobProcessing(int $jobId, string $utcNow): void
    {
        $stmt = $this->pdo->prepare(
            "UPDATE geocode_jobs SET status = 'PROCESSING', attempts = attempts + 1, updated_at = ? WHERE id = ?"
        );
        $stmt->execute([$utcNow, $jobId]);
    }

    public function markJobCompleted(int $jobId, bool $success, ?string $error, string $utcNow): void
    {
        $status = $success ? 'DONE' : 'FAILED';
        $stmt = $this->pdo->prepare(
            'UPDATE geocode_jobs SET status = ?, last_error = ?, updated_at = ? WHERE id = ?'
        );
        $stmt->execute([$status, $error !== null ? mb_substr($error, 0, 500) : null, $utcNow, $jobId]);
    }

    public function rescheduleJob(int $jobId, string $error, string $nextRunAt, string $utcNow): void
    {
        $stmt = $this->pdo->prepare(
            "UPDATE geocode_jobs SET status = 'PENDING', last_error = ?, next_run_at = ?, updated_at = ? WHERE id = ?"
        );
        $stmt->execute([mb_substr($error, 0, 500), $nextRunAt, $utcNow, $jobId]);
    }

    public function purgeExpiredCache(string $utcNow): int
    {
        $stmt = $this->pdo->prepare('DELETE FROM geocode_cache WHERE expires_at <= ?');
        $stmt->execute([$utcNow]);
        return $stmt->rowCount();
    }

    public static function utcNow(?DateTimeImmutable $ref = null): string
    {
        return ($ref ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
    }
}
