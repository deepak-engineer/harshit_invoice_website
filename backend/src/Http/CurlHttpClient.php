<?php

declare(strict_types=1);

namespace App\Http;

use RuntimeException;

/**
 * Shared cURL HTTP transport for server-side external API providers (Nominatim, ORS, OSRM).
 */
final class CurlHttpClient implements ExternalHttpClientInterface
{
    public function request(
        string $method,
        string $url,
        array $headers = [],
        ?string $jsonBody = null,
        int $timeoutSeconds = 10
    ): array {
        if (!function_exists('curl_init')) {
            throw new RuntimeException('cURL extension is required for external HTTP calls.');
        }

        $ch = curl_init($url);
        if ($ch === false) {
            throw new RuntimeException('Failed to initialize HTTP request.');
        }

        $respHeaders = [];
        $formattedHeaders = [];
        foreach ($headers as $k => $v) {
            $formattedHeaders[] = "{$k}: {$v}";
        }

        $upperMethod = strtoupper(trim($method));
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $upperMethod !== '' ? $upperMethod : 'GET',
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => min(5, $timeoutSeconds),
            CURLOPT_TIMEOUT => $timeoutSeconds,
            CURLOPT_HTTPHEADER => $formattedHeaders,
            CURLOPT_HEADERFUNCTION => static function ($curl, string $line) use (&$respHeaders): int {
                $len = strlen($line);
                if (str_contains($line, ':')) {
                    [$hName, $hVal] = explode(':', $line, 2);
                    $respHeaders[strtolower(trim($hName))] = trim($hVal);
                }
                return $len;
            },
        ]);

        if ($jsonBody !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $jsonBody);
        }

        $body = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);

        if (!is_string($body)) {
            throw new RuntimeException('External HTTP error: ' . ($err !== '' ? $err : 'unknown failure'));
        }

        return [
            'status' => $status,
            'body' => $body,
            'headers' => $respHeaders,
        ];
    }
}
