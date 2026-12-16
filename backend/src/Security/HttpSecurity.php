<?php

declare(strict_types=1);

namespace App\Security;

/**
 * Security headers, strict CORS allowlist validation, HTTPS detection, and CSRF double-submit verification.
 */
final class HttpSecurity
{
    /**
     * @param array<string, mixed> $server
     */
    public static function isHttps(array $server = []): bool
    {
        $srv = $server ?: $_SERVER;
        $https = strtolower((string)($srv['HTTPS'] ?? ''));
        $proto = strtolower((string)($srv['HTTP_X_FORWARDED_PROTO'] ?? ''));
        $port = (int)($srv['SERVER_PORT'] ?? 0);

        return ($https !== '' && $https !== 'off') || $proto === 'https' || $port === 443;
    }

    /**
     * Parse allowed CORS origins from env/config plus safe defaults.
     *
     * @return list<string>
     */
    public static function getAllowedOrigins(?string $configuredCsv = null): array
    {
        $csv = $configuredCsv;
        if ($csv === null) {
            $csv = $_ENV['CORS_ALLOWED_ORIGINS']
                ?? $_SERVER['CORS_ALLOWED_ORIGINS']
                ?? getenv('CORS_ALLOWED_ORIGINS')
                ?: 'https://invoice.crons.online,https://crons.online,http://localhost:5173,http://127.0.0.1:5173';
        }

        $origins = [];
        foreach (explode(',', $csv) as $item) {
            $trimmed = rtrim(trim($item), '/');
            if ($trimmed !== '' && $trimmed !== '*') {
                $origins[] = $trimmed;
            }
        }

        return array_values(array_unique($origins));
    }

    /**
     * @param array<int, string>|null $allowedOrigins
     */
    public static function isOriginAllowed(string $origin, ?array $allowedOrigins = null): bool
    {
        $normalized = rtrim(trim($origin), '/');
        if ($normalized === '') {
            return true; // Same-origin or non-browser request without Origin header
        }

        $list = $allowedOrigins ?? self::getAllowedOrigins();
        foreach ($list as $allowed) {
            if (strcasecmp($normalized, rtrim($allowed, '/')) === 0) {
                return true;
            }
        }

        return false;
    }

    /**
     * Build security headers map (pure helper so unit tests can inspect exact headers).
     *
     * @return array<string, string>
     */
    public static function buildSecurityHeaders(bool $isHttps, bool $isApi = true): array
    {
        $headers = [
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => 'DENY',
            'Referrer-Policy' => 'strict-origin-when-cross-origin',
            'Permissions-Policy' => 'geolocation=(self)',
            'Content-Security-Policy' => $isApi
                ? "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
                : "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        ];

        if ($isHttps) {
            $headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
        }

        return $headers;
    }

    public static function emitSecurityHeaders(bool $isApi = true): void
    {
        foreach (self::buildSecurityHeaders(self::isHttps(), $isApi) as $name => $value) {
            header("{$name}: {$value}");
        }
    }

    /**
     * Apply strict CORS policy; rejects untrusted browser Origins on preflight or mutations.
     *
     * @param array<int, string>|null $allowedOrigins
     */
    public static function enforceCors(?array $allowedOrigins = null): void
    {
        $origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
        $hostOriginHttps = isset($_SERVER['HTTP_HOST']) ? 'https://' . $_SERVER['HTTP_HOST'] : '';
        $hostOriginHttp = isset($_SERVER['HTTP_HOST']) ? 'http://' . $_SERVER['HTTP_HOST'] : '';

        $effectiveAllowlist = $allowedOrigins ?? self::getAllowedOrigins();
        if ($hostOriginHttps !== '') {
            $effectiveAllowlist[] = $hostOriginHttps;
        }
        if ($hostOriginHttp !== '' && self::isLocalHost((string)($_SERVER['HTTP_HOST'] ?? ''))) {
            $effectiveAllowlist[] = $hostOriginHttp;
        }

        header('Vary: Origin');

        if ($origin !== '') {
            if (!self::isOriginAllowed($origin, $effectiveAllowlist)) {
                http_response_code(403);
                header('Content-Type: application/json');
                echo json_encode(['error' => 'Origin not allowed']);
                exit;
            }

            header("Access-Control-Allow-Origin: {$origin}");
            header('Access-Control-Allow-Credentials: true');
            header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
            header('Access-Control-Allow-Headers: Content-Type, Authorization, X-CSRF-Token, Idempotency-Key');
            header('Access-Control-Max-Age: 600');
        }

        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }

    public static function isLocalHost(string $httpHost): bool
    {
        $hostOnly = strtolower(explode(':', $httpHost)[0]);
        return in_array($hostOnly, ['localhost', '127.0.0.1', '::1'], true);
    }

    /**
     * Issue or return the active CSRF token stored in the session + XSRF-TOKEN cookie.
     */
    public static function ensureCsrfToken(bool $forceRotate = false): string
    {
        if ($forceRotate || empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }

        $token = $_SESSION['csrf_token'];

        if (PHP_SAPI !== 'cli' && !headers_sent()) {
            setcookie('XSRF-TOKEN', $token, [
                'expires' => 0,
                'path' => '/',
                'secure' => self::isHttps(),
                'httponly' => false, // Readable by same-origin React axios interceptor
                'samesite' => 'Lax',
            ]);
        }

        return $token;
    }

    /**
     * Validate CSRF token cleanly (safe methods exempt; header checked against session token and double-submit cookie).
     */
    public static function validateCsrfToken(
        string $method,
        ?string $headerToken,
        ?string $sessionToken,
        ?string $cookieToken = null,
        bool $isBearerAuth = false
    ): bool {
        if ($isBearerAuth) {
            return true;
        }

        $upper = strtoupper($method);
        if (in_array($upper, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return true;
        }

        if ($headerToken === null || $headerToken === '') {
            return false;
        }

        if ($sessionToken !== null && $sessionToken !== '') {
            return hash_equals($sessionToken, $headerToken);
        }

        if ($cookieToken !== null && $cookieToken !== '') {
            return hash_equals($cookieToken, $headerToken);
        }

        return false;
    }

    public static function enforceCsrfOnCookieSession(): void
    {
        $authHeader = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? '');
        $isBearer = stripos($authHeader, 'Bearer ') === 0;
        $method = (string)($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $headerToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? null;
        $sessionToken = $_SESSION['csrf_token'] ?? null;
        $cookieToken = $_COOKIE['XSRF-TOKEN'] ?? null;

        if (!self::validateCsrfToken($method, $headerToken, $sessionToken, $cookieToken, $isBearer)) {
            http_response_code(403);
            header('Content-Type: application/json');
            echo json_encode(['error' => 'Invalid or missing CSRF token']);
            exit;
        }
    }

    public static function clientIp(): string
    {
        // Only trust REMOTE_ADDR cleanly on shared hosting to avoid spoofed X-Forwarded-For bypass
        return (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    }
}
