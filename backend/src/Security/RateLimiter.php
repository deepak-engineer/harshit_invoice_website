<?php

declare(strict_types=1);

namespace App\Security;

use DateTimeImmutable;
use DateTimeZone;
use PDO;
use PDOException;

/**
 * Persistent PDO-backed rate limiter per IP + identifier for login and OTP endpoints.
 * Uses UTC timestamps cleanly across both MySQL/MariaDB and SQLite.
 */
final class RateLimiter
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public static function normalizeIdentifier(string $identifier): string
    {
        return strtolower(trim($identifier));
    }

    /**
     * Build normalized scope key (hashed suffix keeps length bounded <= 191 chars cleanly).
     */
    public static function scopeKey(string $bucket, string $value): string
    {
        return $bucket . ':' . hash('sha256', strtolower(trim($value)));
    }

    /**
     * Check whether a scope is currently locked out without incrementing attempts.
     *
     * @return array{allowed: bool, retry_after: int}
     */
    public function check(string $scopeKey, ?DateTimeImmutable $now = null): array
    {
        $nowUtc = ($now ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('UTC'));

        try {
            $stmt = $this->pdo->prepare('SELECT locked_until FROM auth_rate_limits WHERE scope_key = ?');
            $stmt->execute([$scopeKey]);
            $lockedUntilStr = $stmt->fetchColumn();
        } catch (PDOException $e) {
            return ['allowed' => true, 'retry_after' => 0];
        }

        if (!$lockedUntilStr) {
            return ['allowed' => true, 'retry_after' => 0];
        }

        $lockedUntil = new DateTimeImmutable((string)$lockedUntilStr, new DateTimeZone('UTC'));
        $diff = $lockedUntil->getTimestamp() - $nowUtc->getTimestamp();
        if ($diff > 0) {
            return ['allowed' => false, 'retry_after' => $diff];
        }

        return ['allowed' => true, 'retry_after' => 0];
    }

    /**
     * Record a failed attempt or OTP dispatch and lock out if threshold is reached.
     *
     * @return array{allowed: bool, attempts: int, retry_after: int}
     */
    public function hit(
        string $scopeKey,
        int $maxAttempts,
        int $windowSeconds,
        int $lockoutSeconds,
        ?DateTimeImmutable $now = null
    ): array {
        $nowUtc = ($now ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('UTC'));
        $nowStr = $nowUtc->format('Y-m-d H:i:s');

        try {
            $status = $this->check($scopeKey, $nowUtc);
            if (!$status['allowed']) {
                return [
                    'allowed' => false,
                    'attempts' => $maxAttempts,
                    'retry_after' => $status['retry_after'],
                ];
            }

            $stmt = $this->pdo->prepare(
                'SELECT id, attempts, window_started_at, locked_until FROM auth_rate_limits WHERE scope_key = ?'
            );
            $stmt->execute([$scopeKey]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$row) {
                $newAttempts = 1;
                $lockedUntil = $newAttempts >= $maxAttempts
                    ? $nowUtc->modify("+{$lockoutSeconds} seconds")->format('Y-m-d H:i:s')
                    : null;

                $ins = $this->pdo->prepare(
                    'INSERT INTO auth_rate_limits (scope_key, attempts, window_started_at, locked_until) VALUES (?, ?, ?, ?)'
                );
                $ins->execute([$scopeKey, $newAttempts, $nowStr, $lockedUntil]);

                return [
                    'allowed' => $lockedUntil === null,
                    'attempts' => $newAttempts,
                    'retry_after' => $lockedUntil === null ? 0 : $lockoutSeconds,
                ];
            }

            $windowStart = new DateTimeImmutable((string)$row['window_started_at'], new DateTimeZone('UTC'));
            $elapsed = $nowUtc->getTimestamp() - $windowStart->getTimestamp();
            $wasLocked = !empty($row['locked_until']);

            if ($elapsed >= $windowSeconds || $wasLocked) {
                $newAttempts = 1;
                $newWindowStart = $nowStr;
            } else {
                $newAttempts = ((int)$row['attempts']) + 1;
                $newWindowStart = $windowStart->format('Y-m-d H:i:s');
            }

            $lockedUntil = $newAttempts >= $maxAttempts
                ? $nowUtc->modify("+{$lockoutSeconds} seconds")->format('Y-m-d H:i:s')
                : null;

            $upd = $this->pdo->prepare(
                'UPDATE auth_rate_limits SET attempts = ?, window_started_at = ?, locked_until = ? WHERE id = ?'
            );
            $upd->execute([$newAttempts, $newWindowStart, $lockedUntil, $row['id']]);

            return [
                'allowed' => $lockedUntil === null,
                'attempts' => $newAttempts,
                'retry_after' => $lockedUntil === null ? 0 : $lockoutSeconds,
            ];
        } catch (PDOException $e) {
            return ['allowed' => true, 'attempts' => 0, 'retry_after' => 0];
        }
    }

    public function clear(string $scopeKey): void
    {
        try {
            $stmt = $this->pdo->prepare('DELETE FROM auth_rate_limits WHERE scope_key = ?');
            $stmt->execute([$scopeKey]);
        } catch (PDOException $e) {
            // No-op if rate limit table does not yet exist
        }
    }
}
