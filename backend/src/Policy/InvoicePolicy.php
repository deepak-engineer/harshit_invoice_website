<?php

declare(strict_types=1);

namespace App\Policy;

use App\Auth\AuthContext;

final class InvoicePolicy
{
    public static function manage(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Only admins can access invoices.');
    }
}
