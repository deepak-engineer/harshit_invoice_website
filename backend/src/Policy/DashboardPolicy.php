<?php

declare(strict_types=1);

namespace App\Policy;

use App\Auth\AuthContext;

final class DashboardPolicy
{
    public static function viewOverview(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Admin access required for executive dashboard overview.');
    }
}
