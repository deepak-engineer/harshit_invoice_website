<?php

declare(strict_types=1);

namespace Tests;

use App\Security\RateLimiter;
use DateTimeImmutable;
use DateTimeZone;
use PDO;
use PHPUnit\Framework\TestCase;

final class RateLimiterTest extends TestCase
{
    private PDO $pdo;

    protected function setUp(): void
    {
        $this->pdo = new PDO('sqlite::memory:');
        $this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $this->pdo->exec(
            'CREATE TABLE auth_rate_limits (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scope_key VARCHAR(191) NOT NULL UNIQUE,
                attempts INTEGER NOT NULL DEFAULT 0,
                window_started_at DATETIME NOT NULL,
                locked_until DATETIME NULL
            )'
        );
    }

    public function testLocksOutAtThresholdAndUnlocksAfterCooldown(): void
    {
        $limiter = new RateLimiter($this->pdo);
        $scope = RateLimiter::scopeKey('login_ip', '203.0.113.10');
        $t0 = new DateTimeImmutable('2026-12-16 10:00:00', new DateTimeZone('UTC'));

        $this->assertTrue($limiter->hit($scope, 3, 900, 600, $t0)['allowed']);
        $this->assertTrue($limiter->hit($scope, 3, 900, 600, $t0->modify('+10 seconds'))['allowed']);

        // 3rd attempt hits maxAttempts = 3 and triggers 600s lockout
        $third = $limiter->hit($scope, 3, 900, 600, $t0->modify('+20 seconds'));
        $this->assertFalse($third['allowed']);
        $this->assertGreaterThan(0, $third['retry_after']);

        // Still locked 599s later
        $checkLocked = $limiter->check($scope, $t0->modify('+619 seconds'));
        $this->assertFalse($checkLocked['allowed']);

        // Unlocked after lockout expires (+621s from t0)
        $checkUnlocked = $limiter->check($scope, $t0->modify('+621 seconds'));
        $this->assertTrue($checkUnlocked['allowed']);

        // Subsequent hit resets cleanly and allows again
        $afterReset = $limiter->hit($scope, 3, 900, 600, $t0->modify('+621 seconds'));
        $this->assertTrue($afterReset['allowed']);
        $this->assertSame(1, $afterReset['attempts']);
    }

    public function testClearRemovesLock(): void
    {
        $limiter = new RateLimiter($this->pdo);
        $scope = RateLimiter::scopeKey('login_user', 'Alice@Example.com');
        $t0 = new DateTimeImmutable('2026-12-16 10:00:00', new DateTimeZone('UTC'));

        $limiter->hit($scope, 1, 900, 600, $t0);
        $this->assertFalse($limiter->check($scope, $t0->modify('+5 seconds'))['allowed']);

        $limiter->clear($scope);
        $this->assertTrue($limiter->check($scope, $t0->modify('+5 seconds'))['allowed']);
    }
}
