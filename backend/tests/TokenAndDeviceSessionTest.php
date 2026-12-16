<?php

declare(strict_types=1);

namespace Tests;

use App\Auth\AuthService;
use App\Auth\TokenService;
use App\Http\Request;
use App\Http\V1Application;
use App\Security\PasswordHasher;
use PDO;
use PHPUnit\Framework\TestCase;
use Tests\Support\TestV1Database;

final class TokenAndDeviceSessionTest extends TestCase
{
    private const TEST_SECRET = 'phase1-test-hmac-secret-at-least-32-chars-long!';

    private PDO $pdo;
    private TokenService $tokens;
    private V1Application $app;
    private string $lastOtp = '';

    protected function setUp(): void
    {
        $this->pdo = TestV1Database::createSqliteSchema();
        $this->tokens = new TokenService(self::TEST_SECRET);

        $captureOtp = function (string $email, string $name, string $otp): void {
            $this->lastOtp = $otp;
        };

        $authService = new AuthService($this->pdo, $this->tokens, $captureOtp);
        $this->app = new V1Application($this->pdo, $authService, false);

        // Seed active employee and admin
        $this->pdo->prepare(
            "INSERT INTO employees (emp_id, name, email, daily_salary, status, is_active) VALUES ('E01', 'Ravi Kumar', 'ravi@crons.test', 800.00, 'ACTIVE', 1)"
        )->execute();

        $hash = PasswordHasher::hash('AdminStrongPass!1');
        $this->pdo->prepare(
            "INSERT INTO admin_users (username, password_hash, is_super_admin, is_active, must_change_password) VALUES ('super1', ?, 1, 1, 0)"
        )->execute([$hash]);
    }

    public function testMobileEmployeeOtpIssues15MinAccessAnd60DayHashedRefreshWithReuseDetection(): void
    {
        // 1. Request OTP
        $reqOtp = new Request('POST', '/auth/otp/request', [], ['email' => 'ravi@crons.test'], '', [], '10.0.0.1');
        $resOtp = $this->app->handle($reqOtp);
        $this->assertSame(200, $resOtp->statusCode);
        $this->assertMatchesRegularExpression('/^\d{6}$/', $this->lastOtp);

        // 2. Verify OTP on mobile -> 15m access + 60d refresh token stored hashed in device_sessions
        $verifyRes = $this->app->handle(new Request('POST', '/auth/otp/verify', [], [
            'email' => 'ravi@crons.test',
            'otp' => $this->lastOtp,
            'platform' => 'mobile',
            'device_id' => 'android-pixel-001',
            'app_version' => '1.0.0',
        ], '', [], '10.0.0.1'));

        $this->assertSame(200, $verifyRes->statusCode);
        $tokens1 = $verifyRes->payload['tokens'];
        $this->assertSame(900, $tokens1['expires_in']);
        $this->assertSame(5184000, $tokens1['refresh_expires_in']);

        $storedStmt = $this->pdo->query('SELECT * FROM device_sessions');
        $this->assertNotFalse($storedStmt);
        $storedRow = $storedStmt->fetch();
        $this->assertSame('android-pixel-001', $storedRow['device_id']);
        $this->assertSame('1.0.0', $storedRow['app_version']);
        $this->assertNotSame($tokens1['refresh_token'], $storedRow['refresh_token_hash']);
        $this->assertSame(hash('sha256', $tokens1['refresh_token']), $storedRow['refresh_token_hash']);

        // 3. Access protected endpoint using Bearer token
        $meRes = $this->app->handle(new Request('GET', '/me', [], null, '', [
            'authorization' => 'Bearer ' . $tokens1['access_token'],
        ], '10.0.0.1'));
        $this->assertSame(200, $meRes->statusCode);
        $this->assertSame(80000, $meRes->payload['daily_salary_paise']);

        // 4. Refresh token rotation issues a brand-new refresh token
        $refreshRes = $this->app->handle(new Request('POST', '/auth/refresh', [], [
            'refresh_token' => $tokens1['refresh_token'],
            'device_id' => 'android-pixel-001',
            'app_version' => '1.0.1',
        ], '', [], '10.0.0.1'));
        $this->assertSame(200, $refreshRes->statusCode);
        $tokens2 = $refreshRes->payload;
        $this->assertNotSame($tokens1['refresh_token'], $tokens2['refresh_token']);

        // 5. Reusing old token1 triggers REUSE DETECTION and revokes ALL sessions for that device
        $reuseRes = $this->app->handle(new Request('POST', '/auth/refresh', [], [
            'refresh_token' => $tokens1['refresh_token'],
            'device_id' => 'android-pixel-001',
        ], '', [], '10.0.0.1'));
        $this->assertSame(401, $reuseRes->statusCode);
        $this->assertSame('REFRESH_TOKEN_REUSED', $reuseRes->payload['error']['code']);

        // Even rotated tokens2 + active access token MUST now be rejected immediately!
        $meAfterReuse = $this->app->handle(new Request('GET', '/me', [], null, '', [
            'authorization' => 'Bearer ' . $tokens2['access_token'],
        ], '10.0.0.1'));
        $this->assertSame(401, $meAfterReuse->statusCode);
        $this->assertSame('SESSION_REVOKED', $meAfterReuse->payload['error']['code']);

        $refreshAfterReuse = $this->app->handle(new Request('POST', '/auth/refresh', [], [
            'refresh_token' => $tokens2['refresh_token'],
        ], '', [], '10.0.0.1'));
        $this->assertSame(401, $refreshAfterReuse->statusCode);

        $auditStmt = $this->pdo->query("SELECT COUNT(*) FROM audit_logs WHERE action = 'AUTH_REFRESH_REUSE_DETECTED'");
        $this->assertNotFalse($auditStmt);
        $auditCount = (int)$auditStmt->fetchColumn();
        $this->assertSame(1, $auditCount);
    }

    public function testPerPlatformAdminSessionsAndBlockingRevokesAllSessionsImmediately(): void
    {
        // Admin signs into mobile AND web concurrently without evicting each other
        $mobLogin = $this->app->handle(new Request('POST', '/auth/login', [], [
            'username' => 'super1',
            'password' => 'AdminStrongPass!1',
            'platform' => 'mobile',
            'device_id' => 'admin-phone-1',
        ], '', [], '10.0.0.2'));
        $this->assertSame(200, $mobLogin->statusCode);
        $mobToken1 = $mobLogin->payload['tokens']['access_token'];

        $webLogin = $this->app->handle(new Request('POST', '/auth/login', [], [
            'username' => 'super1',
            'password' => 'AdminStrongPass!1',
            'platform' => 'web',
        ], '', [], '10.0.0.2'));
        $this->assertSame(200, $webLogin->statusCode);

        // Mobile Bearer token must still work after web login!
        $sessCheck1 = $this->app->handle(new Request('GET', '/auth/session', [], null, '', [
            'authorization' => 'Bearer ' . $mobToken1,
        ], '10.0.0.2'));
        $this->assertSame(200, $sessCheck1->statusCode);

        // Two platform rows exist in admin_sessions (1 web + 1 mobile)
        $platformStmt = $this->pdo->query("SELECT platform FROM admin_sessions WHERE admin_id = 1 AND revoked_at IS NULL ORDER BY platform");
        $this->assertNotFalse($platformStmt);
        $platforms = $platformStmt->fetchAll(PDO::FETCH_COLUMN);
        $this->assertSame(['mobile', 'web'], $platforms);

        // Second mobile login replaces mobile token 1 while keeping web session active
        $mobLogin2 = $this->app->handle(new Request('POST', '/auth/login', [], [
            'username' => 'super1',
            'password' => 'AdminStrongPass!1',
            'platform' => 'mobile',
            'device_id' => 'admin-phone-2',
        ], '', [], '10.0.0.2'));
        $this->assertSame(200, $mobLogin2->statusCode);
        $mobToken2 = $mobLogin2->payload['tokens']['access_token'];

        $oldMobCheck = $this->app->handle(new Request('GET', '/auth/session', [], null, '', [
            'authorization' => 'Bearer ' . $mobToken1,
        ], '10.0.0.2'));
        $this->assertSame(401, $oldMobCheck->statusCode);

        $webActiveStmt = $this->pdo->query("SELECT COUNT(*) FROM admin_sessions WHERE admin_id = 1 AND platform = 'web' AND revoked_at IS NULL");
        $this->assertNotFalse($webActiveStmt);
        $webActive = $webActiveStmt->fetchColumn();
        $this->assertSame(1, (int)$webActive);

        // Blocking employee revokes all device_sessions and rejects active Bearer access token immediately
        $this->app->handle(new Request('POST', '/auth/otp/request', [], ['email' => 'ravi@crons.test'], '', [], '10.0.0.3'));
        $empVerify = $this->app->handle(new Request('POST', '/auth/otp/verify', [], [
            'email' => 'ravi@crons.test',
            'otp' => $this->lastOtp,
            'platform' => 'mobile',
            'device_id' => 'emp-device-99',
        ], '', [], '10.0.0.3'));
        $empAccess = $empVerify->payload['tokens']['access_token'];

        $toggleRes = $this->app->handle(new Request('PUT', '/employees/1/toggle', [], ['is_active' => false], '', [
            'authorization' => 'Bearer ' . $mobToken2,
        ], '10.0.0.2'));
        // Verify route is /admin/employees/1/toggle cleanly:
        $this->assertSame(404, $toggleRes->statusCode);

        $toggleReal = $this->app->handle(new Request('PUT', '/admin/employees/1/toggle', [], ['is_active' => false], '', [
            'authorization' => 'Bearer ' . $mobToken2,
        ], '10.0.0.2'));
        $this->assertSame(200, $toggleReal->statusCode);

        $empAfterBlock = $this->app->handle(new Request('GET', '/me', [], null, '', [
            'authorization' => 'Bearer ' . $empAccess,
        ], '10.0.0.3'));
        $this->assertSame(401, $empAfterBlock->statusCode);
    }

    public function testOtpDailyQuotaCapsPerEmailPerDay(): void
    {
        $_ENV['OTP_MAX_PER_EMAIL_PER_DAY'] = '3';
        putenv('OTP_MAX_PER_EMAIL_PER_DAY=3');

        try {
            // 3 distinct IPs sending OTP for same email -> allowed 3 times, blocked on 4th regardless of IP rotation
            for ($i = 1; $i <= 3; $i++) {
                $res = $this->app->handle(new Request('POST', '/auth/otp/request', [], ['email' => 'ravi@crons.test'], '', [], "198.51.100.{$i}"));
                $this->assertSame(200, $res->statusCode, "Attempt {$i} should succeed");
            }

            $blocked = $this->app->handle(new Request('POST', '/auth/otp/request', [], ['email' => 'ravi@crons.test'], '', [], '198.51.100.4'));
            $this->assertSame(429, $blocked->statusCode);
            $this->assertSame('OTP_DAILY_CAP_EXCEEDED', $blocked->payload['error']['code']);
        } finally {
            putenv('OTP_MAX_PER_EMAIL_PER_DAY');
            unset($_ENV['OTP_MAX_PER_EMAIL_PER_DAY']);
        }
    }
}
