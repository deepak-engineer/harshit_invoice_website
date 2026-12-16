<?php

declare(strict_types=1);

namespace App\Http;

use App\Auth\AuthContext;
use App\Security\HttpSecurity;

/**
 * Normalized immutable/enriched HTTP request abstraction for the /api/v1 router & middleware pipeline.
 */
final class Request
{
    private ?AuthContext $authContext = null;

    /**
     * @param array<string, string> $headers Normalized lowercase header keys
     * @param array<string, mixed> $query
     * @param array<string, mixed>|null $jsonBody
     * @param array<string, string> $routeParams
     */
    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query,
        public readonly ?array $jsonBody,
        public readonly string $rawBody,
        public readonly array $headers,
        public readonly string $clientIp,
        public array $routeParams = []
    ) {
    }

    public static function fromGlobals(): self
    {
        $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
        $rawUri = (string)($_SERVER['REQUEST_URI'] ?? '/');
        $rawPath = (string)(parse_url($rawUri, PHP_URL_PATH) ?: '/');
        $v1Path = self::extractV1Path($rawPath);

        $headers = [];
        foreach ($_SERVER as $key => $val) {
            if (!is_string($val)) {
                continue;
            }
            if (str_starts_with($key, 'HTTP_')) {
                $name = strtolower(str_replace('_', '-', substr($key, 5)));
                $headers[$name] = $val;
            } elseif (in_array($key, ['CONTENT_TYPE', 'CONTENT_LENGTH'], true)) {
                $name = strtolower(str_replace('_', '-', $key));
                $headers[$name] = $val;
            }
        }

        if (function_exists('getallheaders')) {
            foreach ((array)getallheaders() as $name => $val) {
                if (is_string($name) && is_string($val)) {
                    $headers[strtolower($name)] = $val;
                }
            }
        }

        $rawBody = (string)file_get_contents('php://input');
        $jsonBody = null;
        if (trim($rawBody) !== '') {
            $decoded = json_decode($rawBody, true);
            if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
                throw new ApiException(400, 'INVALID_JSON', 'Request body must be valid JSON object.');
            }
            $jsonBody = $decoded;
        }

        return new self(
            method: $method,
            path: $v1Path,
            query: $_GET,
            jsonBody: $jsonBody,
            rawBody: $rawBody,
            headers: $headers,
            clientIp: HttpSecurity::clientIp()
        );
    }

    public static function extractV1Path(string $urlPath): string
    {
        if (preg_match('#(?:^|/)(?:invoice_backend/)?api/v1(/.*)?$#', $urlPath, $matches)) {
            $sub = $matches[1] ?? '/';
            return '/' . ltrim($sub, '/');
        }
        return '/' . ltrim($urlPath, '/');
    }

    public function header(string $name): ?string
    {
        $key = strtolower($name);
        return $this->headers[$key] ?? null;
    }

    public function bearerToken(): ?string
    {
        $auth = $this->header('authorization');
        if ($auth === null) {
            return null;
        }
        if (preg_match('/^Bearer\s+(.+)$/i', trim($auth), $m)) {
            return trim($m[1]);
        }
        return null;
    }

    public function idempotencyKey(): ?string
    {
        $key = $this->header('idempotency-key');
        if ($key === null) {
            return null;
        }
        $trimmed = trim($key);
        return $trimmed === '' ? null : $trimmed;
    }

    /**
     * @return array<string, mixed>
     */
    public function body(): array
    {
        return $this->jsonBody ?? [];
    }

    public function withAuthContext(AuthContext $context): void
    {
        $this->authContext = $context;
    }

    public function auth(): AuthContext
    {
        return $this->authContext ?? AuthContext::anonymous();
    }

    /**
     * @return array{page: int, per_page: int, offset: int}
     */
    public function pagination(int $defaultPerPage = 20, int $maxPerPage = 100): array
    {
        $rawPage = $this->query['page'] ?? '1';
        $rawPerPage = $this->query['per_page'] ?? (string)$defaultPerPage;

        $page = filter_var($rawPage, FILTER_VALIDATE_INT);
        $perPage = filter_var($rawPerPage, FILTER_VALIDATE_INT);

        $fields = [];
        if ($page === false || $page < 1) {
            $fields['page'] = 'Page must be an integer >= 1.';
        }
        if ($perPage === false || $perPage < 1 || $perPage > $maxPerPage) {
            $fields['per_page'] = "Per-page limit must be between 1 and {$maxPerPage}.";
        }

        if ($fields !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid pagination parameters.', $fields);
        }

        return [
            'page' => (int)$page,
            'per_page' => (int)$perPage,
            'offset' => ((int)$page - 1) * (int)$perPage,
        ];
    }
}
