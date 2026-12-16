<?php

declare(strict_types=1);

namespace App\Auth;

/**
 * Immutable authenticated actor resolved from PHP session cookie or Bearer token.
 */
final class AuthContext
{
    public function __construct(
        public readonly bool $isAuthenticated,
        public readonly ?string $role,
        public readonly ?int $userId,
        public readonly bool $isSuperAdmin,
        public readonly string $platform,
        public readonly string $authMethod,
        public readonly ?int $sessionId,
        public readonly bool $mustChangePassword,
        public readonly ?string $deviceId = null
    ) {
    }

    public static function anonymous(): self
    {
        return new self(
            isAuthenticated: false,
            role: null,
            userId: null,
            isSuperAdmin: false,
            platform: 'web',
            authMethod: 'none',
            sessionId: null,
            mustChangePassword: false,
            deviceId: null
        );
    }

    public function isAdmin(): bool
    {
        return $this->isAuthenticated && $this->role === 'admin';
    }

    public function isEmployee(): bool
    {
        return $this->isAuthenticated && $this->role === 'employee';
    }

    public function actorKey(): string
    {
        if (!$this->isAuthenticated || $this->role === null || $this->userId === null) {
            return 'anon';
        }
        return $this->role . ':' . $this->userId;
    }
}
