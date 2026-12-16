<?php

declare(strict_types=1);

namespace Tests;

use App\Auth\AuthService;
use App\Auth\TokenService;
use App\Http\Request;
use App\Http\V1Application;
use PDO;
use PHPUnit\Framework\TestCase;
use Tests\Support\TestV1Database;

/**
 * Validates v1 contract guarantees: error envelope, OpenAPI parity, strict unknown-field rejection,
 * pagination metadata, Idempotency-Key replay & conflict detection, and GET /v1/app/config.
 */
final class ContractAndPipelineTest extends TestCase
{
    private const SECRET = 'phase1-contract-secret-at-least-32-chars-long!';

    private PDO $pdo;
    private V1Application $app;
    private string $empToken;

    protected function setUp(): void
    {
        $this->pdo = TestV1Database::createSqliteSchema();
        $tokens = new TokenService(self::SECRET);
        $this->app = new V1Application($this->pdo, new AuthService($this->pdo, $tokens), false);

        $this->pdo->exec("INSERT INTO employees (id, emp_id, name, email, daily_salary, status, is_active) VALUES (1, 'E1', 'Emp One', 'e1@crons.test', 800.00, 'ACTIVE', 1)");
        $expUtc = gmdate('Y-m-d H:i:s', time() + 86400);
        $this->pdo->prepare("INSERT INTO device_sessions (id, principal_type, principal_id, platform, device_id, token_family_id, refresh_token_hash, refresh_expires_at) VALUES (1, 'employee', 1, 'mobile', 'dev-1', 'fam-1', ?, ?)")
            ->execute([hash('sha256', 'r1'), $expUtc]);
        $this->empToken = $tokens->issueAccessToken(1, 'employee', 1, false)['token'];
    }

    public function testPublicAppConfigReturnsVersionMaintenanceAndUtcClock(): void
    {
        $res = $this->app->handle(new Request('GET', '/app/config', [], null, '', [], '127.0.0.1'));
        $this->assertSame(200, $res->statusCode);
        $this->assertSame('1.0.0', $res->payload['min_app_version']);
        $this->assertFalse($res->payload['maintenance']);
        $this->assertSame('', $res->payload['maintenance_message']);
        $this->assertNotEmpty($res->payload['server_time']);
    }

    public function testRejectsUnknownFieldsWithStandardErrorEnvelope(): void
    {
        $res = $this->app->handle(new Request('POST', '/me/expenses', [], [
            'category' => 'Travel',
            'amount_paise' => 25000,
            'expense_date' => '2026-12-16',
            'emp_id' => 999,
        ], '', ['authorization' => "Bearer {$this->empToken}"], '127.0.0.1'));

        $this->assertSame(422, $res->statusCode);
        $this->assertSame('VALIDATION_ERROR', $res->payload['error']['code']);
        $this->assertArrayHasKey('emp_id', $res->payload['error']['fields']);
    }

    public function testIdempotencyKeyReplaysSafeRetriesAndRejectsMismatchedPayloads(): void
    {
        $headers = [
            'authorization' => "Bearer {$this->empToken}",
            'idempotency-key' => 'idem-expense-create-001',
        ];
        $payload = [
            'category' => 'Travel',
            'amount_paise' => 45050,
            'description' => 'Metro card topup',
            'expense_date' => '2026-12-16',
        ];

        $first = $this->app->handle(new Request('POST', '/me/expenses', [], $payload, '', $headers, '127.0.0.1'));
        $this->assertSame(201, $first->statusCode);
        $this->assertSame(45050, $first->payload['amount_paise']);

        // Replay exact same payload + key -> 201 replay with ZERO second DB row
        $replay = $this->app->handle(new Request('POST', '/me/expenses', [], $payload, '', $headers, '127.0.0.1'));
        $this->assertSame(201, $replay->statusCode);
        $this->assertSame('true', $replay->headers['X-Idempotent-Replay'] ?? null);
        $this->assertSame($first->payload['id'], $replay->payload['id']);
        $stmt = $this->pdo->query('SELECT COUNT(*) FROM expenses');
        $this->assertNotFalse($stmt);
        $count = (int)$stmt->fetchColumn();
        $this->assertSame(1, $count);

        // Reuse same key with DIFFERENT payload -> 409 IDEMPOTENCY_CONFLICT
        $modified = $payload;
        $modified['amount_paise'] = 99900;
        $conflict = $this->app->handle(new Request('POST', '/me/expenses', [], $modified, '', $headers, '127.0.0.1'));
        $this->assertSame(409, $conflict->statusCode);
        $this->assertSame('IDEMPOTENCY_CONFLICT', $conflict->payload['error']['code']);
    }

    public function testPaginationEnvelopeAnd404StandardErrorEnvelope(): void
    {
        for ($i = 1; $i <= 3; $i++) {
            $this->pdo->exec("INSERT INTO expenses (emp_id, category, amount, description, expense_date, status) VALUES (1, 'Travel', 100.00, 'Trip {$i}', '2026-12-1{$i}', 'PENDING')");
        }

        $res = $this->app->handle(new Request('GET', '/me/expenses', ['page' => '1', 'per_page' => '2'], null, '', [
            'authorization' => "Bearer {$this->empToken}",
        ], '127.0.0.1'));

        $this->assertSame(200, $res->statusCode);
        $this->assertCount(2, $res->payload['data']);
        $this->assertSame(['page' => 1, 'per_page' => 2, 'total' => 3, 'total_pages' => 2], $res->payload['meta']);

        $notFound = $this->app->handle(new Request('GET', '/non-existent-endpoint', [], null, '', [], '127.0.0.1'));
        $this->assertSame(404, $notFound->statusCode);
        $this->assertSame('NOT_FOUND', $notFound->payload['error']['code']);
    }

    public function testCookieSessionMutationsRequireCsrfWhileCookielessMobileAuthProceeds(): void
    {
        // Request sending browser Cookie without X-CSRF-Token fails with 403 CSRF_INVALID
        $csrfFail = $this->app->handle(
            new Request('POST', '/auth/login', [], [
                'username' => 'x',
                'password' => 'y',
                'platform' => 'web',
            ], '', ['cookie' => 'PHPSESSID=abc123'], '127.0.0.1'),
            true
        );
        $this->assertSame(403, $csrfFail->statusCode);
        $this->assertSame('CSRF_INVALID', $csrfFail->payload['error']['code']);

        // Native cookieless/originless mobile login reaches auth validation cleanly (401 on wrong user, not 403 CSRF)
        $nativeTry = $this->app->handle(
            new Request('POST', '/auth/login', [], [
                'username' => 'x',
                'password' => 'y',
                'platform' => 'mobile',
                'device_id' => 'pixel-test-1',
            ], '', [], '127.0.0.1'),
            true
        );
        $this->assertSame(401, $nativeTry->statusCode);
        $this->assertSame('INVALID_CREDENTIALS', $nativeTry->payload['error']['code']);
    }

    public function testOpenApiYamlDeclaresEveryRegisteredV1Route(): void
    {
        $yaml = file_get_contents(__DIR__ . '/../../docs/openapi.yaml');
        $appPhp = file_get_contents(__DIR__ . '/../src/Http/V1Application.php');
        $this->assertNotFalse($yaml);
        $this->assertNotFalse($appPhp);

        preg_match_all("/->add\('[A-Z]+',\s*'([^']+)'/", $appPhp, $m);
        $registeredPaths = array_unique($m[1]);
        $this->assertNotEmpty($registeredPaths);

        foreach ($registeredPaths as $path) {
            $this->assertStringContainsString("  {$path}:", $yaml, "Undocumented route {$path} missing from docs/openapi.yaml");
        }
    }
}
