<?php

declare(strict_types=1);

namespace App\Policy;

use App\Auth\AuthContext;

final class SecurityFormPolicy
{
    public static function listForms(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        return PolicyDecision::allow();
    }

    public static function viewOrModify(AuthContext $actor, ?int $ownerEmployeeId): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        if ($actor->isEmployee() && $ownerEmployeeId !== null && $actor->userId === $ownerEmployeeId) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'You may only access security forms created by your account.');
    }
}
