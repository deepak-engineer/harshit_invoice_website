<?php

declare(strict_types=1);

namespace App\Auth;

use App\Config\EnvLoader;
use App\Http\ApiException;
use App\Http\Request;
use App\Security\HttpSecurity;
use App\Security\PasswordHasher;
use App\Security\RateLimiter;
use DateTimeImmutable;
use DateTimeZone;
use PDO;

/**
 * Unified v1 & legacy authentication service: cookie + Bearer auth, per-platform admin sessions,
 * mobile OTP access+refresh rotation with reuse detection, daily OTP quota, and session revocation.
 */
final class AuthService
{
    public const DEFAULT_DAILY_OTP_CAP = 10;

    private SessionRepository $repo;
    private RateLimiter $rateLimiter;
    private TokenService $tokens;
    /** @var callable|null */
    private $mailer;

    public function __construct(
        PDO $pdo,
        ?TokenService $tokens = null,
        ?callable $mailer = null
    ) {
        $this->repo = new SessionRepository($pdo);
        $this->rateLimiter = new RateLimiter($pdo);
        $this->tokens = $tokens ?? new TokenService();
        $this->mailer = $mailer;
    }

    public function repository(): SessionRepository
    {
        return $this->repo;
    }

    public function authenticateRequest(Request $request): AuthContext
    {
        $bearer = $request->bearerToken();
        if ($bearer !== null) {
            return $this->authenticateBearer($bearer);
        }

        return $this->authenticateCookieSession();
    }

    public function authenticateBearer(string $jwt): AuthContext
    {
        $claims = $this->tokens->verifyAccessToken($jwt);
        if ($claims === null) {
            throw new ApiException(401, 'INVALID_ACCESS_TOKEN', 'Access token is invalid or expired.');
        }

        $sessionId = (int)$claims['sid'];
        $userId = (int)$claims['sub'];
        $role = (string)$claims['role'];
        $deviceSession = $this->repo->findDeviceSessionById($sessionId);

        if (
            !$deviceSession
            || $deviceSession['revoked_at'] !== null
            || (string)$deviceSession['principal_type'] !== $role
            || (int)$deviceSession['principal_id'] !== $userId
            || (string)$deviceSession['refresh_expires_at'] <= SessionRepository::utcNow()
        ) {
            throw new ApiException(401, 'SESSION_REVOKED', 'Session has been revoked or expired.');
        }

        if ($role === 'admin') {
            $admin = $this->repo->findAdminById($userId);
            if (!$admin || (int)$admin['is_active'] !== 1) {
                $this->repo->revokeAllAdminSessions($userId, 'ACCOUNT_DISABLED');
                throw new ApiException(401, 'ACCOUNT_DISABLED', 'Account is disabled.');
            }
            $platformSession = $this->repo->findActiveAdminSession($userId, (string)$deviceSession['platform']);
            if (!$platformSession) {
                throw new ApiException(401, 'SESSION_REVOKED', 'Session invalidated.');
            }

            $this->repo->touchDeviceSession($sessionId);
            $this->repo->touchAdminSession($userId, (string)$deviceSession['platform']);

            return new AuthContext(
                isAuthenticated: true,
                role: 'admin',
                userId: $userId,
                isSuperAdmin: (int)$admin['is_super_admin'] === 1,
                platform: (string)$deviceSession['platform'],
                authMethod: 'bearer',
                sessionId: $sessionId,
                mustChangePassword: (int)$admin['must_change_password'] === 1,
                deviceId: (string)$deviceSession['device_id']
            );
        }

        if ($role === 'employee') {
            $emp = $this->repo->findEmployeeById($userId);
            if (!$emp || ($emp['status'] ?? '') !== 'ACTIVE' || (int)$emp['is_active'] !== 1) {
                $this->repo->revokeAllEmployeeSessions($userId, 'ACCOUNT_DISABLED');
                throw new ApiException(401, 'ACCOUNT_DISABLED', 'Account is disabled.');
            }

            $this->repo->touchDeviceSession($sessionId);

            return new AuthContext(
                isAuthenticated: true,
                role: 'employee',
                userId: $userId,
                isSuperAdmin: false,
                platform: (string)$deviceSession['platform'],
                authMethod: 'bearer',
                sessionId: $sessionId,
                mustChangePassword: false,
                deviceId: (string)$deviceSession['device_id']
            );
        }

        throw new ApiException(401, 'INVALID_ACCESS_TOKEN', 'Unsupported principal role.');
    }

    public function authenticateCookieSession(): AuthContext
    {
        if (!isset($_SESSION['user_id'], $_SESSION['role'])) {
            return AuthContext::anonymous();
        }

        if (isset($_SESSION['last_activity']) && (time() - (int)$_SESSION['last_activity'] > 86400)) {
            $this->destroyWebSession();
            return AuthContext::anonymous();
        }
        $_SESSION['last_activity'] = time();

        $userId = (int)$_SESSION['user_id'];
        $role = (string)$_SESSION['role'];

        if ($role === 'admin') {
            $admin = $this->repo->findAdminById($userId);
            $rawToken = isset($_SESSION['session_token']) ? (string)$_SESSION['session_token'] : '';
            $activeSession = $this->repo->findActiveAdminSession($userId, 'web');

            if (
                !$admin
                || (int)$admin['is_active'] !== 1
                || $rawToken === ''
                || !$activeSession
                || !hash_equals((string)$activeSession['session_token_hash'], TokenService::hashToken($rawToken))
            ) {
                $this->destroyWebSession();
                return AuthContext::anonymous();
            }

            $_SESSION['must_change_password'] = (int)$admin['must_change_password'];
            $this->repo->touchAdminSession($userId, 'web');

            return new AuthContext(
                isAuthenticated: true,
                role: 'admin',
                userId: $userId,
                isSuperAdmin: (int)$admin['is_super_admin'] === 1,
                platform: 'web',
                authMethod: 'cookie',
                sessionId: (int)$activeSession['id'],
                mustChangePassword: (int)$admin['must_change_password'] === 1
            );
        }

        if ($role === 'employee') {
            $emp = $this->repo->findEmployeeById($userId);
            if (!$emp || ($emp['status'] ?? '') !== 'ACTIVE' || (int)$emp['is_active'] !== 1) {
                $this->destroyWebSession();
                return AuthContext::anonymous();
            }

            return new AuthContext(
                isAuthenticated: true,
                role: 'employee',
                userId: $userId,
                isSuperAdmin: false,
                platform: 'web',
                authMethod: 'cookie',
                sessionId: null,
                mustChangePassword: false
            );
        }

        return AuthContext::anonymous();
    }

    /**
     * @return array<string, mixed>
     */
    public function loginAdmin(
        string $username,
        string $password,
        string $platform,
        ?string $deviceId,
        ?string $appVersion,
        string $clientIp,
        bool $bindCookie = true
    ): array {
        if ($platform === 'mobile' && ($deviceId === null || trim($deviceId) === '')) {
            throw new ApiException(
                422,
                'VALIDATION_ERROR',
                'Mobile sign-in requires device_id.',
                ['device_id' => 'Required when platform is mobile.']
            );
        }

        $ipScope = RateLimiter::scopeKey('login_ip', $clientIp);
        $userScope = RateLimiter::scopeKey('login_user', $username !== '' ? $username : '__empty__');

        $ipCheck = $this->rateLimiter->check($ipScope);
        $userCheck = $this->rateLimiter->check($userScope);
        if (!$ipCheck['allowed'] || !$userCheck['allowed']) {
            $retryAfter = max($ipCheck['retry_after'], $userCheck['retry_after']);
            throw new ApiException(
                429,
                'RATE_LIMITED',
                'Too many login attempts. Please try again later.',
                [],
                ['Retry-After' => (string)$retryAfter]
            );
        }

        $admin = $this->repo->findAdminByUsername($username);
        $storedHash = $admin['password_hash'] ?? null;

        if ($admin && !PasswordHasher::isRecognizedHash($storedHash)) {
            $this->repo->pdo()->prepare('UPDATE admin_users SET password_hash = ?, must_change_password = 1 WHERE id = ?')
                ->execute(['!LOCKED_RESET_REQUIRED!', $admin['id']]);
            $this->repo->revokeAllAdminSessions((int)$admin['id'], 'NON_HASH_LOCKED');
        }

        $passwordValid = $admin && PasswordHasher::verify($password, $storedHash);
        $isActive = $admin && (int)$admin['is_active'] === 1;

        if (!$passwordValid || !$isActive) {
            $this->rateLimiter->hit($ipScope, 20, 900, 900);
            $this->rateLimiter->hit($userScope, 8, 900, 900);
            throw new ApiException(401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
        }

        if (PasswordHasher::needsRehash((string)$storedHash)) {
            $upgradedHash = PasswordHasher::hash($password);
            $this->repo->pdo()->prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?')
                ->execute([$upgradedHash, $admin['id']]);
        }

        $this->rateLimiter->clear($userScope);

        $adminId = (int)$admin['id'];
        $isSuper = (int)$admin['is_super_admin'] === 1;
        $mustChange = (int)$admin['must_change_password'] === 1;
        $nowUtc = new DateTimeImmutable('now', new DateTimeZone('UTC'));

        if ($platform === 'mobile') {
            $refresh = $this->tokens->generateOpaqueRefreshToken();
            $refreshExpires = $nowUtc->modify('+' . TokenService::REFRESH_TTL_SECONDS . ' seconds')->format('Y-m-d H:i:s');
            $this->repo->upsertAdminPlatformSession($adminId, 'mobile', $refresh['hash'], $deviceId, $appVersion, $refreshExpires);
            $deviceSessionId = $this->repo->createDeviceSession(
                'admin',
                $adminId,
                'mobile',
                (string)$deviceId,
                $appVersion,
                TokenService::generateUuidV4(),
                $refresh['hash'],
                $refreshExpires
            );
            $access = $this->tokens->issueAccessToken(
                $deviceSessionId,
                'admin',
                $adminId,
                $isSuper,
                'mobile',
                $mustChange,
                $deviceId
            );

            return [
                'authenticated' => true,
                'role' => 'admin',
                'user_id' => $adminId,
                'is_super_admin' => $isSuper,
                'must_change_password' => $mustChange,
                'platform' => 'mobile',
                'tokens' => [
                    'access_token' => $access['token'],
                    'refresh_token' => $refresh['raw'],
                    'token_type' => 'Bearer',
                    'expires_in' => $access['expires_in'],
                    'refresh_expires_in' => $refresh['expires_in'],
                ],
            ];
        }

        // Web cookie session (1 active web slot in admin_sessions)
        $rawSessionToken = bin2hex(random_bytes(32));
        $webExpires = $nowUtc->modify('+86400 seconds')->format('Y-m-d H:i:s');
        $this->repo->upsertAdminPlatformSession(
            $adminId,
            'web',
            TokenService::hashToken($rawSessionToken),
            null,
            null,
            $webExpires
        );

        if ($bindCookie) {
            if (PHP_SAPI !== 'cli' && session_status() === PHP_SESSION_ACTIVE) {
                session_regenerate_id(true);
            }
            $_SESSION['session_token'] = $rawSessionToken;
            $_SESSION['user_id'] = $adminId;
            $_SESSION['role'] = 'admin';
            $_SESSION['is_super_admin'] = $isSuper ? 1 : 0;
            $_SESSION['must_change_password'] = $mustChange ? 1 : 0;
            $_SESSION['last_activity'] = time();
        }

        $csrf = HttpSecurity::ensureCsrfToken(true);

        return [
            'authenticated' => true,
            'role' => 'admin',
            'user_id' => $adminId,
            'is_super_admin' => $isSuper,
            'must_change_password' => $mustChange,
            'platform' => 'web',
            'csrf_token' => $csrf,
        ];
    }

    /**
     * Request passwordless employee OTP with IP limit, email limit, and daily IST cap.
     *
     * @return array<string, mixed>
     */
    public function requestEmployeeOtp(string $rawEmail, string $clientIp): array
    {
        $email = strtolower(trim($rawEmail));

        $ipScope = RateLimiter::scopeKey('otp_send_ip', $clientIp);
        $emailScope = RateLimiter::scopeKey('otp_send_email', $email);

        $ipCheck = $this->rateLimiter->check($ipScope);
        $emailCheck = $this->rateLimiter->check($emailScope);
        if (!$ipCheck['allowed'] || !$emailCheck['allowed']) {
            $retryAfter = max($ipCheck['retry_after'], $emailCheck['retry_after']);
            throw new ApiException(
                429,
                'RATE_LIMITED',
                'Too many OTP requests. Please try again later.',
                [],
                ['Retry-After' => (string)$retryAfter]
            );
        }

        $dailyCap = (int)(EnvLoader::get('OTP_MAX_PER_EMAIL_PER_DAY') ?? self::DEFAULT_DAILY_OTP_CAP);
        if ($dailyCap < 1) {
            $dailyCap = self::DEFAULT_DAILY_OTP_CAP;
        }

        if (!$this->repo->checkAndIncrementDailyOtpQuota($email, $dailyCap)) {
            throw new ApiException(
                429,
                'OTP_DAILY_CAP_EXCEEDED',
                'Daily OTP send limit reached for this email address. Please try again tomorrow.'
            );
        }

        $this->rateLimiter->hit($ipScope, 15, 900, 900);
        $this->rateLimiter->hit($emailScope, 5, 900, 900);

        $emp = $this->repo->findEmployeeByEmail($email);
        if ($emp && ($emp['status'] ?? '') === 'ACTIVE' && (int)$emp['is_active'] === 1) {
            $empId = (int)$emp['id'];
            $recentStmt = $this->repo->pdo()->prepare(
                'SELECT created_at FROM email_verifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 1'
            );
            $recentStmt->execute([$empId]);
            $lastCreated = $recentStmt->fetchColumn();
            $cooldownPassed = !$lastCreated || ((time() - (int)strtotime((string)$lastCreated . ' UTC')) >= 60);

            if ($cooldownPassed) {
                $otp = (string)random_int(100000, 999999);
                $otpHash = PasswordHasher::hash($otp);
                $expiresAt = gmdate('Y-m-d H:i:s', time() + 600);
                $createdAt = gmdate('Y-m-d H:i:s');

                $this->repo->pdo()->prepare(
                    'INSERT INTO email_verifications (user_id, email, otp_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
                )->execute([$empId, $email, $otpHash, $expiresAt, $createdAt]);

                if ($this->mailer !== null) {
                    ($this->mailer)($email, (string)($emp['name'] ?? ''), $otp);
                }
            }
        }

        return [
            'success' => true,
            'requires_otp' => true,
            'message' => 'If an eligible account matches that email, a verification code has been sent.',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function verifyEmployeeOtp(
        string $rawEmail,
        string $otp,
        string $platform,
        ?string $deviceId,
        ?string $appVersion,
        string $clientIp,
        bool $bindCookie = true
    ): array {
        $email = strtolower(trim($rawEmail));
        if ($platform === 'mobile' && ($deviceId === null || trim($deviceId) === '')) {
            throw new ApiException(
                422,
                'VALIDATION_ERROR',
                'Mobile verification requires device_id.',
                ['device_id' => 'Required when platform is mobile.']
            );
        }

        $ipScope = RateLimiter::scopeKey('otp_verify_ip', $clientIp);
        $emailScope = RateLimiter::scopeKey('otp_verify_email', $email);

        $ipCheck = $this->rateLimiter->check($ipScope);
        $emailCheck = $this->rateLimiter->check($emailScope);
        if (!$ipCheck['allowed'] || !$emailCheck['allowed']) {
            $retryAfter = max($ipCheck['retry_after'], $emailCheck['retry_after']);
            throw new ApiException(
                429,
                'RATE_LIMITED',
                'Too many verification attempts. Please try again later.',
                [],
                ['Retry-After' => (string)$retryAfter]
            );
        }

        $emp = $this->repo->findEmployeeByEmail($email);
        if (!$emp || ($emp['status'] ?? '') !== 'ACTIVE' || (int)$emp['is_active'] !== 1) {
            $this->rateLimiter->hit($ipScope, 20, 900, 900);
            $this->rateLimiter->hit($emailScope, 8, 900, 900);
            throw new ApiException(401, 'INVALID_OTP', 'Invalid or expired verification code.');
        }

        $empId = (int)$emp['id'];
        $vStmt = $this->repo->pdo()->prepare(
            'SELECT * FROM email_verifications WHERE user_id = ? AND verified_at IS NULL ORDER BY created_at DESC LIMIT 1'
        );
        $vStmt->execute([$empId]);
        $verification = $vStmt->fetch(PDO::FETCH_ASSOC);

        if (
            !$verification
            || (int)$verification['attempts'] >= 5
            || strtotime((string)$verification['expires_at'] . ' UTC') < time()
            || !PasswordHasher::verify($otp, (string)$verification['otp_hash'])
        ) {
            if ($verification) {
                $this->repo->pdo()->prepare('UPDATE email_verifications SET attempts = attempts + 1 WHERE id = ?')
                    ->execute([$verification['id']]);
            }
            $this->rateLimiter->hit($ipScope, 20, 900, 900);
            $this->rateLimiter->hit($emailScope, 8, 900, 900);
            throw new ApiException(401, 'INVALID_OTP', 'Invalid or expired verification code.');
        }

        $this->repo->pdo()->prepare('UPDATE email_verifications SET verified_at = ? WHERE id = ?')
            ->execute([gmdate('Y-m-d H:i:s'), $verification['id']]);
        $this->repo->pdo()->prepare('UPDATE employees SET email_verified = 1 WHERE id = ?')
            ->execute([$empId]);
        $this->rateLimiter->clear($emailScope);

        if ($platform === 'mobile') {
            $trimmedDevice = trim($deviceId);
            $this->repo->recordEmployeeLoginDevice($empId, $trimmedDevice);
            $nowUtc = new DateTimeImmutable('now', new DateTimeZone('UTC'));
            $refresh = $this->tokens->generateOpaqueRefreshToken();
            $refreshExpires = $nowUtc->modify('+' . TokenService::REFRESH_TTL_SECONDS . ' seconds')->format('Y-m-d H:i:s');
            $sessionId = $this->repo->createDeviceSession(
                'employee',
                $empId,
                'mobile',
                $trimmedDevice,
                $appVersion,
                TokenService::generateUuidV4(),
                $refresh['hash'],
                $refreshExpires
            );
            $access = $this->tokens->issueAccessToken(
                $sessionId,
                'employee',
                $empId,
                false,
                'mobile',
                false,
                $deviceId
            );

            return [
                'authenticated' => true,
                'role' => 'employee',
                'user_id' => $empId,
                'is_super_admin' => false,
                'must_change_password' => false,
                'platform' => 'mobile',
                'tokens' => [
                    'access_token' => $access['token'],
                    'refresh_token' => $refresh['raw'],
                    'token_type' => 'Bearer',
                    'expires_in' => $access['expires_in'],
                    'refresh_expires_in' => $refresh['expires_in'],
                ],
            ];
        }

        if ($bindCookie) {
            if (PHP_SAPI !== 'cli' && session_status() === PHP_SESSION_ACTIVE) {
                session_regenerate_id(true);
            }
            $_SESSION['user_id'] = $empId;
            $_SESSION['role'] = 'employee';
            $_SESSION['is_super_admin'] = 0;
            $_SESSION['must_change_password'] = 0;
            $_SESSION['last_activity'] = time();
        }
        $csrf = HttpSecurity::ensureCsrfToken(true);

        return [
            'authenticated' => true,
            'role' => 'employee',
            'user_id' => $empId,
            'is_super_admin' => false,
            'must_change_password' => false,
            'platform' => 'web',
            'csrf_token' => $csrf,
        ];
    }

    /**
     * Rotate refresh token; if an already-used token is presented, revoke all sessions for that device.
     *
     * @return array<string, mixed>
     */
    public function refreshTokens(string $rawRefreshToken, ?string $deviceId, ?string $appVersion): array
    {
        $hash = TokenService::hashToken($rawRefreshToken);
        $pdo = $this->repo->pdo();

        $session = $this->repo->findDeviceSessionByRefreshHash($hash);
        if (!$session) {
            $used = $this->repo->findUsedRefreshHistory($hash);
            if ($used) {
                $this->repo->revokeDeviceSessionsForDevice(
                    (string)$used['principal_type'],
                    (int)$used['principal_id'],
                    (string)$used['device_id'],
                    'REFRESH_REUSE_DETECTED'
                );
                $this->repo->recordAuditLog(
                    0,
                    'AUTH_REFRESH_REUSE_DETECTED',
                    strtoupper((string)$used['principal_type']),
                    (int)$used['principal_id'],
                    null,
                    json_encode(['device_id' => $used['device_id']]) ?: null
                );
                throw new ApiException(401, 'REFRESH_TOKEN_REUSED', 'Refresh token reuse detected. All device sessions revoked.');
            }
            throw new ApiException(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token.');
        }

        if ($session['revoked_at'] !== null) {
            $this->repo->revokeDeviceSessionsForDevice(
                (string)$session['principal_type'],
                (int)$session['principal_id'],
                (string)$session['device_id'],
                'REVOKED_TOKEN_REUSE'
            );
            throw new ApiException(401, 'TOKEN_REVOKED', 'Session has been revoked.');
        }

        if ((string)$session['refresh_expires_at'] <= SessionRepository::utcNow()) {
            $this->repo->revokeDeviceSessionById((int)$session['id'], 'REFRESH_EXPIRED');
            throw new ApiException(401, 'REFRESH_EXPIRED', 'Refresh token expired.');
        }

        if ($deviceId !== null && trim($deviceId) !== '' && (string)$session['device_id'] !== trim($deviceId)) {
            $this->repo->revokeDeviceSessionsForDevice(
                (string)$session['principal_type'],
                (int)$session['principal_id'],
                (string)$session['device_id'],
                'DEVICE_ID_MISMATCH'
            );
            throw new ApiException(401, 'DEVICE_MISMATCH', 'Device identifier mismatch. Session revoked.');
        }

        $role = (string)$session['principal_type'];
        $userId = (int)$session['principal_id'];
        $isSuperAdmin = false;
        $mustChange = false;

        if ($role === 'employee') {
            $emp = $this->repo->findEmployeeById($userId);
            if (!$emp || ($emp['status'] ?? '') !== 'ACTIVE' || (int)$emp['is_active'] !== 1) {
                $this->repo->revokeAllEmployeeSessions($userId, 'ACCOUNT_DISABLED');
                throw new ApiException(401, 'ACCOUNT_DISABLED', 'Account is disabled.');
            }
        } else {
            $admin = $this->repo->findAdminById($userId);
            if (!$admin || (int)$admin['is_active'] !== 1) {
                $this->repo->revokeAllAdminSessions($userId, 'ACCOUNT_DISABLED');
                throw new ApiException(401, 'ACCOUNT_DISABLED', 'Account is disabled.');
            }
            $isSuperAdmin = (int)$admin['is_super_admin'] === 1;
            $mustChange = (int)$admin['must_change_password'] === 1;
        }

        $nowUtc = new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $nextRefresh = $this->tokens->generateOpaqueRefreshToken();
        $nextExpires = $nowUtc->modify('+' . TokenService::REFRESH_TTL_SECONDS . ' seconds')->format('Y-m-d H:i:s');

        $pdo->beginTransaction();
        try {
            $this->repo->rotateDeviceRefreshToken(
                (int)$session['id'],
                $hash,
                $nextRefresh['hash'],
                $nextExpires,
                $appVersion
            );

            if ($role === 'admin') {
                $this->repo->upsertAdminPlatformSession(
                    $userId,
                    'mobile',
                    $nextRefresh['hash'],
                    (string)$session['device_id'],
                    $appVersion,
                    $nextExpires
                );
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $access = $this->tokens->issueAccessToken(
            (int)$session['id'],
            $role,
            $userId,
            $isSuperAdmin,
            (string)$session['platform'],
            $mustChange,
            (string)$session['device_id']
        );

        return [
            'access_token' => $access['token'],
            'refresh_token' => $nextRefresh['raw'],
            'token_type' => 'Bearer',
            'expires_in' => $access['expires_in'],
            'refresh_expires_in' => $nextRefresh['expires_in'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function changeAdminPassword(AuthContext $actor, string $currentPassword, string $newPassword): array
    {
        if (!$actor->isAdmin() || $actor->userId === null) {
            throw new ApiException(403, 'FORBIDDEN', 'Admin authentication required.');
        }

        if ($newPassword === $currentPassword) {
            throw new ApiException(400, 'INVALID_PASSWORD_CHANGE', 'New password must be different from current password.');
        }

        $admin = $this->repo->findAdminById($actor->userId);
        if (!$admin || !PasswordHasher::verify($currentPassword, (string)$admin['password_hash'])) {
            throw new ApiException(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
        }

        $newHash = PasswordHasher::hash($newPassword);
        $now = SessionRepository::utcNow();
        $this->repo->pdo()->prepare(
            'UPDATE admin_users SET password_hash = ?, must_change_password = 0, password_updated_at = ? WHERE id = ?'
        )->execute([$newHash, $now, $actor->userId]);

        $this->repo->recordAuditLog(
            $actor->userId,
            'ADMIN_PASSWORD_CHANGED',
            'ADMIN_USER',
            $actor->userId,
            null,
            null,
            HttpSecurity::clientIp()
        );

        $csrf = '';
        if ($actor->authMethod === 'cookie') {
            $rawToken = bin2hex(random_bytes(32));
            $expires = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->modify('+86400 seconds')->format('Y-m-d H:i:s');
            $this->repo->upsertAdminPlatformSession($actor->userId, 'web', TokenService::hashToken($rawToken), null, null, $expires);
            if (PHP_SAPI !== 'cli' && session_status() === PHP_SESSION_ACTIVE) {
                session_regenerate_id(true);
            }
            $_SESSION['session_token'] = $rawToken;
            $_SESSION['must_change_password'] = 0;
            $csrf = HttpSecurity::ensureCsrfToken(true);
        }

        $result = ['success' => true, 'message' => 'Password changed successfully.'];
        if ($csrf !== '') {
            $result['csrf_token'] = $csrf;
        }
        return $result;
    }

    public function logout(AuthContext $actor): void
    {
        if ($actor->authMethod === 'bearer' && $actor->sessionId !== null) {
            $this->repo->revokeDeviceSessionById($actor->sessionId, 'LOGOUT');
            if ($actor->isAdmin() && $actor->userId !== null) {
                $this->repo->revokeAdminPlatformSession($actor->userId, 'mobile');
            }
            return;
        }

        if ($actor->isAdmin() && $actor->userId !== null) {
            $this->repo->revokeAdminPlatformSession($actor->userId, 'web');
        }
        $this->destroyWebSession();
    }

    public function setAdminActiveStatus(AuthContext $actor, int $targetAdminId, bool $active, string $ip): void
    {
        if ($actor->userId === $targetAdminId) {
            throw new ApiException(400, 'SELF_TOGGLE_FORBIDDEN', 'Cannot block or unblock your own account.');
        }

        $target = $this->repo->findAdminById($targetAdminId);
        if (!$target) {
            throw new ApiException(404, 'ADMIN_NOT_FOUND', 'Admin account not found.');
        }

        $oldActive = (int)$target['is_active'];
        $newActive = $active ? 1 : 0;

        $this->repo->pdo()->prepare('UPDATE admin_users SET is_active = ? WHERE id = ?')
            ->execute([$newActive, $targetAdminId]);

        if (!$active) {
            $this->repo->revokeAllAdminSessions($targetAdminId, 'ADMIN_BLOCKED');
        }

        $this->repo->recordAuditLog(
            (int)$actor->userId,
            $active ? 'ADMIN_ENABLED' : 'ADMIN_DISABLED',
            'ADMIN_USER',
            $targetAdminId,
            (string)$oldActive,
            (string)$newActive,
            $ip
        );
    }

    public function setEmployeeActiveStatus(AuthContext $actor, int $targetEmployeeId, bool $active, string $ip): void
    {
        $emp = $this->repo->findEmployeeById($targetEmployeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $oldState = json_encode(['status' => $emp['status'], 'is_active' => (int)$emp['is_active']]) ?: null;
        $newStatus = $active ? 'ACTIVE' : 'INACTIVE';
        $newActive = $active ? 1 : 0;

        $this->repo->pdo()->prepare('UPDATE employees SET status = ?, is_active = ? WHERE id = ?')
            ->execute([$newStatus, $newActive, $targetEmployeeId]);

        if (!$active) {
            $this->repo->revokeAllEmployeeSessions($targetEmployeeId, 'EMPLOYEE_BLOCKED');
        }

        $this->repo->recordAuditLog(
            (int)$actor->userId,
            $active ? 'EMPLOYEE_ENABLED' : 'EMPLOYEE_DISABLED',
            'EMPLOYEE',
            $targetEmployeeId,
            $oldState,
            json_encode(['status' => $newStatus, 'is_active' => $newActive]) ?: null,
            $ip
        );
    }

    private function destroyWebSession(): void
    {
        if (isset($_SESSION)) {
            $_SESSION = [];
        }
        if (PHP_SAPI !== 'cli' && session_status() === PHP_SESSION_ACTIVE) {
            session_unset();
            session_destroy();
        }
    }
}
