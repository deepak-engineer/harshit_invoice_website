<?php

declare(strict_types=1);

namespace App\Policy;

use App\Http\ApiException;

/**
 * Immutable authorization decision object returned by central Policy classes.
 */
final class PolicyDecision
{
    public function __construct(
        public readonly bool $allowed,
        public readonly string $code = 'OK',
        public readonly string $message = 'Allowed',
        public readonly int $statusCode = 200
    ) {
    }

    public static function allow(): self
    {
        return new self(true);
    }

    public static function deny(
        string $code = 'FORBIDDEN',
        string $message = 'You do not have permission to perform this action.',
        int $statusCode = 403
    ): self {
        return new self(false, $code, $message, $statusCode);
    }

    public function requireAllowed(): void
    {
        if (!$this->allowed) {
            throw new ApiException($this->statusCode, $this->code, $this->message);
        }
    }
}
