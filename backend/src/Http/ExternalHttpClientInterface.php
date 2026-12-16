<?php

declare(strict_types=1);

namespace App\Http;

/**
 * Outbound HTTP transport abstraction so external geo/routing APIs are cleanly testable offline.
 */
interface ExternalHttpClientInterface
{
    /**
     * @param array<string, string> $headers
     * @return array{status: int, body: string, headers: array<string, string>}
     */
    public function request(string $method, string $url, array $headers = [], ?string $jsonBody = null, int $timeoutSeconds = 10): array;
}
