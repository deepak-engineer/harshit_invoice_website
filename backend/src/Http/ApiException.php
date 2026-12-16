<?php

declare(strict_types=1);

namespace App\Http;

use RuntimeException;

/**
 * Typed domain/HTTP error serialized to the canonical v1 {error:{code,message,fields}} envelope.
 */
final class ApiException extends RuntimeException
{
    /**
     * @param array<string, string> $fields
     * @param array<string, string> $headers
     */
    public function __construct(
        public readonly int $statusCode,
        public readonly string $errorCode,
        string $message,
        public readonly array $fields = [],
        public readonly array $headers = []
    ) {
        parent::__construct($message, $statusCode);
    }
}
