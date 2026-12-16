<?php

declare(strict_types=1);

namespace App\Policy;

use App\Auth\AuthContext;

final class AttendancePolicy
{
    public static function viewEmployeeAttendance(AuthContext $actor, int $targetEmployeeId): PolicyDecision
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
        return PolicyDecision::deny('FORBIDDEN', 'You may not view another employee attendance.');
    }

    public static function viewRecord(AuthContext $actor, int $recordEmployeeId): PolicyDecision
    {
        return self::viewEmployeeAttendance($actor, $recordEmployeeId);
    }

    public static function modifyStatus(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isAdmin()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Only admins can override or delete attendance records.');
    }

    public static function checkInOut(AuthContext $actor): PolicyDecision
    {
        if (!$actor->isAuthenticated) {
            return PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401);
        }
        if ($actor->isEmployee()) {
            return PolicyDecision::allow();
        }
        return PolicyDecision::deny('FORBIDDEN', 'Only field employees can submit check-in or check-out events.');
    }
}
