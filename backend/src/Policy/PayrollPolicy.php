<?php

declare(strict_types=1);

namespace App\Policy;

use App\Auth\AuthContext;

final class PayrollPolicy
{
    public static function viewEmployeeSalary(AuthContext $actor, int $targetEmployeeId): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        if ($actor->isEmployee() && $actor->userId === $targetEmployeeId) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'You may not inspect another employee salary.');
    }

    public static function managePayroll(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Admin access required for payroll management.');
    }

    public static function unlockPeriod(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin() && $actor->isSuperAdmin) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Only a Super Admin can unlock a locked payroll period.');
    }
}
