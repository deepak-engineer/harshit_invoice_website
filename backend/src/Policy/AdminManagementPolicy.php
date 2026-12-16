<?php

declare(strict_types=1);

namespace App\Policy;

use App\Auth\AuthContext;

final class AdminManagementPolicy
{
    public static function manageAdmins(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin() && $actor->isSuperAdmin) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Super Admin access required.');
    }

    public static function toggleEmployee(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin() && $actor->isSuperAdmin) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Super Admin access required.');
    }
}
