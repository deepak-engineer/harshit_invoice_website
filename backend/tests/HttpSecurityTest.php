<?php

declare(strict_types=1);

namespace Tests;

use App\Security\HttpSecurity;
use PHPUnit\Framework\TestCase;

final class HttpSecurityTest extends TestCase
{
    public function testSecurityHeadersContainRequiredDirectives(): void
    {
        $httpsHeaders = HttpSecurity::buildSecurityHeaders(true, false);

        $this->assertSame('nosniff', $httpsHeaders['X-Content-Type-Options']);
        $this->assertSame('DENY', $httpsHeaders['X-Frame-Options']);
        $this->assertSame('strict-origin-when-cross-origin', $httpsHeaders['Referrer-Policy']);
        $this->assertSame('geolocation=(self)', $httpsHeaders['Permissions-Policy']);
        $this->assertSame('max-age=31536000; includeSubDomains', $httpsHeaders['Strict-Transport-Security']);
        $this->assertStringContainsString("frame-ancestors 'none'", $httpsHeaders['Content-Security-Policy']);

        $httpHeaders = HttpSecurity::buildSecurityHeaders(false, true);
        $this->assertArrayNotHasKey('Strict-Transport-Security', $httpHeaders);
        $this->assertSame("default-src 'none'; frame-ancestors 'none'; base-uri 'none'", $httpHeaders['Content-Security-Policy']);
    }

    public function testCorsAllowlistRejectsWildcardAndUntrustedOrigins(): void
    {
        $allowed = HttpSecurity::getAllowedOrigins('https://invoice.crons.online, *, http://localhost:5173/');
        $this->assertSame(['https://invoice.crons.online', 'http://localhost:5173'], $allowed);

        $this->assertTrue(HttpSecurity::isOriginAllowed('https://invoice.crons.online', $allowed));
        $this->assertTrue(HttpSecurity::isOriginAllowed('', $allowed));
        $this->assertFalse(HttpSecurity::isOriginAllowed('https://attacker.example.com', $allowed));
    }

    public function testCsrfValidationEnforcesMutationsForCookieSessions(): void
    {
        $sessionToken = bin2hex(random_bytes(16));

        // Safe HTTP methods are exempt
        $this->assertTrue(HttpSecurity::validateCsrfToken('GET', null, $sessionToken));
        $this->assertTrue(HttpSecurity::validateCsrfToken('HEAD', null, $sessionToken));
        $this->assertTrue(HttpSecurity::validateCsrfToken('OPTIONS', null, $sessionToken));

        // Mutations require matching header token
        $this->assertFalse(HttpSecurity::validateCsrfToken('POST', null, $sessionToken));
        $this->assertFalse(HttpSecurity::validateCsrfToken('POST', 'wrong-token', $sessionToken));
        $this->assertFalse(HttpSecurity::validateCsrfToken('DELETE', '', $sessionToken));
        $this->assertTrue(HttpSecurity::validateCsrfToken('POST', $sessionToken, $sessionToken));
        $this->assertTrue(HttpSecurity::validateCsrfToken('PUT', $sessionToken, null, $sessionToken));

        // Bearer-authenticated API clients are exempt from cookie CSRF
        $this->assertTrue(HttpSecurity::validateCsrfToken('POST', null, $sessionToken, null, true));
    }
}
