<?php

declare(strict_types=1);

namespace App\Auth;

use App\Config\EnvLoader;
use RuntimeException;

/**
 * Stateless HMAC-SHA256 access tokens (15 min) paired with opaque hashed refresh tokens (60 days).
 */
final class TokenService
{
    public const ACCESS_TTL_SECONDS = 900;      // 15 minutes
    public const REFRESH_TTL_SECONDS = 5184000; // 60 days

    private ?string $secretOverride;

    public function __construct(?string $secretOverride = null)
    {
        $this->secretOverride = $secretOverride;
    }

    public function isConfigured(): bool
    {
        return $this->trySecret() !== null;
    }

    private function trySecret(): ?string
    {
        $secret = $this->secretOverride ?? EnvLoader::get('AUTH_TOKEN_SECRET');
        if ($secret === null || strlen($secret) < 32) {
            return null;
        }
        return $secret;
    }

    private function requireSecret(): string
    {
        $secret = $this->trySecret();
        if ($secret === null) {
            throw new RuntimeException('AUTH_TOKEN_SECRET must be set to at least 32 characters for Bearer token auth.');
        }
        return $secret;
    }

    /**
     * Issue a signed 15-minute HMAC-SHA256 access token bound to a server session row.
     *
     * @return array{token: string, expires_in: int}
     */
    public function issueAccessToken(
        int $sessionId,
        string $role,
        int $userId,
        bool $isSuperAdmin,
        string $platform = 'mobile',
        bool $mustChangePassword = false,
        ?string $deviceId = null,
        ?int $nowTimestamp = null
    ): array {
        $now = $nowTimestamp ?? time();
        $exp = $now + self::ACCESS_TTL_SECONDS;

        $header = self::base64UrlEncode((string)json_encode([
            'alg' => 'HS256',
            'typ' => 'JWT',
        ]));

        $payload = self::base64UrlEncode((string)json_encode([
            'sid' => $sessionId,
            'role' => $role,
            'sub' => $userId,
            'sa' => $isSuperAdmin,
            'plat' => $platform,
            'mcp' => $mustChangePassword,
            'did' => $deviceId,
            'iat' => $now,
            'exp' => $exp,
        ], JSON_UNESCAPED_SLASHES));

        $sig = self::base64UrlEncode(hash_hmac('sha256', "{$header}.{$payload}", $this->requireSecret(), true));

        return [
            'token' => "{$header}.{$payload}.{$sig}",
            'expires_in' => self::ACCESS_TTL_SECONDS,
        ];
    }

    /**
     * Verify HMAC signature and expiry on an incoming Bearer token.
     *
     * @return array<string, mixed>|null
     */
    public function verifyAccessToken(string $jwt, ?int $nowTimestamp = null): ?array
    {
        $parts = explode('.', trim($jwt));
        if (count($parts) !== 3) {
            return null;
        }

        [$headerB64, $payloadB64, $sigB64] = $parts;
        $secret = $this->trySecret();
        if ($secret === null) {
            return null;
        }

        $expectedSig = self::base64UrlEncode(hash_hmac('sha256', "{$headerB64}.{$payloadB64}", $secret, true));
        if (!hash_equals($expectedSig, $sigB64)) {
            return null;
        }

        $payloadJson = self::base64UrlDecode($payloadB64);
        if ($payloadJson === null) {
            return null;
        }

        $claims = json_decode($payloadJson, true);
        if (!is_array($claims)) {
            return null;
        }

        $now = $nowTimestamp ?? time();
        if (!isset($claims['exp']) || !is_int($claims['exp']) || $claims['exp'] <= $now) {
            return null;
        }

        if (!isset($claims['sid'], $claims['sub'], $claims['role'])) {
            return null;
        }

        return $claims;
    }

    /**
     * @return array{raw: string, hash: string, expires_in: int}
     */
    public function generateOpaqueRefreshToken(): array
    {
        $raw = bin2hex(random_bytes(32));
        return [
            'raw' => $raw,
            'hash' => self::hashToken($raw),
            'expires_in' => self::REFRESH_TTL_SECONDS,
        ];
    }

    public static function hashToken(string $rawToken): string
    {
        return hash('sha256', $rawToken);
    }

    public static function generateUuidV4(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }

    private static function base64UrlEncode(string $binary): string
    {
        return rtrim(strtr(base64_encode($binary), '+/', '-_'), '=');
    }

    private static function base64UrlDecode(string $encoded): ?string
    {
        $padded = strtr($encoded, '-_', '+/');
        $rem = strlen($padded) % 4;
        if ($rem > 0) {
            $padded .= str_repeat('=', 4 - $rem);
        }
        $decoded = base64_decode($padded, true);
        return $decoded === false ? null : $decoded;
    }
}
