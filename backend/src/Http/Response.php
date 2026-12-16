<?php

declare(strict_types=1);

namespace App\Http;

/**
 * Standardized v1 response & error envelope builder.
 */
final class Response
{
    /**
     * @param array<string, string> $headers
     */
    public function __construct(
        public readonly int $statusCode,
        public readonly mixed $payload,
        public readonly array $headers = [],
        public readonly bool $isRaw = false
    ) {
    }

    /**
     * @param array<string, string> $headers
     */
    public static function ok(mixed $data, array $headers = []): self
    {
        return new self(200, $data, $headers);
    }

    /**
     * Binary / CSV / XLSX / PDF response passing cleanly through the v1 Router pipeline.
     *
     * @param array<string, string> $headers
     */
    public static function binary(int $statusCode, string $rawContent, array $headers = []): self
    {
        return new self($statusCode, $rawContent, $headers, true);
    }

    /**
     * @param array<string, string> $headers
     */
    public static function created(mixed $data, array $headers = []): self
    {
        return new self(201, $data, $headers);
    }

    /**
     * @param array<string, string> $headers
     */
    public static function notModified(array $headers = []): self
    {
        return new self(304, null, $headers);
    }

    /**
     * @param list<mixed> $items
     */
    public static function paginated(array $items, int $total, int $page, int $perPage): self
    {
        $totalPages = $total === 0 ? 0 : (int)ceil($total / $perPage);
        return new self(200, [
            'data' => $items,
            'meta' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => $totalPages,
            ],
        ]);
    }

    /**
     * @param array<string, string> $fields
     * @param array<string, string> $headers
     */
    public static function error(
        int $statusCode,
        string $code,
        string $message,
        array $fields = [],
        array $headers = []
    ): self {
        $detail = [
            'code' => $code,
            'message' => $message,
        ];
        if ($fields !== []) {
            $detail['fields'] = $fields;
        }
        return new self($statusCode, ['error' => $detail], $headers);
    }

    public static function fromException(ApiException $e): self
    {
        return self::error($e->statusCode, $e->errorCode, $e->getMessage(), $e->fields, $e->headers);
    }

    public function send(): void
    {
        if (!headers_sent()) {
            http_response_code($this->statusCode);
            foreach ($this->headers as $name => $value) {
                header("{$name}: {$value}");
            }
            if (!$this->isRaw && $this->statusCode !== 304 && $this->statusCode !== 204) {
                header('Content-Type: application/json; charset=utf-8');
            }
        }
        if ($this->statusCode === 304 || $this->statusCode === 204) {
            return;
        }
        if ($this->isRaw) {
            echo (string)$this->payload;
            return;
        }
        echo json_encode($this->payload, JSON_UNESCAPED_SLASHES);
    }
}
