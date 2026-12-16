<?php

declare(strict_types=1);

namespace App\Policy;

use App\Auth\AuthContext;

final class ExpensePolicy
{
    public static function listAll(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Admin access required to view all company expenses.');
    }

    public static function create(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isEmployee()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Employee account required to submit an expense.');
    }

    public static function view(AuthContext $actor, int $ownerEmployeeId): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        if ($actor->isEmployee() && $actor->userId === $ownerEmployeeId) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'You may not view another employee expense.');
    }

    public static function reviewOrDelete(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Only admins can approve, reject, or delete expenses.');
    }
}
