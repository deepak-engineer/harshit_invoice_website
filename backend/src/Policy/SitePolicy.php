<?php

declare(strict_types=1);

namespace App\Policy;

use App\Auth\AuthContext;

final class SitePolicy
{
    public static function employeeAccess(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isEmployee()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Only field employees can access self-pick site routes.');
    }

    public static function manageSites(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Admin privileges required for site management.');
    }
}
