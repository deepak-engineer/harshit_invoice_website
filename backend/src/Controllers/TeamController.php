<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Services\TeamService;
use DateTimeImmutable;
use DateTimeZone;

/**
 * Thin v1 Teams controller (zero SQL).
 */
final class TeamController
{
    public function __construct(private readonly TeamService $service)
    {
    }

    public function listTeams(Request $request): Response
    {
        return Response::ok(['data' => $this->service->listTeams()]);
    }

    public function createTeam(Request $request): Response
    {
        $created = $this->service->createTeam($request->body(), (int)$request->auth()->userId);
        return Response::created($created);
    }

    public function getTeamDetail(Request $request): Response
    {
        $teamId = WorkforceController::positiveIntParam($request, 'id');
        $month = isset($request->query['month']) && $request->query['month'] !== ''
            ? trim((string)$request->query['month'])
            : (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m');

        return Response::ok($this->service->getTeamDetail($teamId, $month));
    }

    public function updateTeam(Request $request): Response
    {
        $teamId = WorkforceController::positiveIntParam($request, 'id');
        $updated = $this->service->updateTeam($teamId, $request->body(), (int)$request->auth()->userId);
        return Response::ok($updated);
    }

    public function deleteTeam(Request $request): Response
    {
        $teamId = WorkforceController::positiveIntParam($request, 'id');
        $this->service->deleteTeam($teamId, (int)$request->auth()->userId);
        return Response::ok(['success' => true]);
    }

    public function bulkUpdateMembers(Request $request): Response
    {
        $teamId = WorkforceController::positiveIntParam($request, 'id');
        $body = $request->body();
        $ids = [];
        foreach ($body['employee_ids'] as $idx => $rawId) {
            if (!is_int($rawId) || $rawId < 1) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid employee_ids element.', [
                    "employee_ids.{$idx}" => 'Must be an integer >= 1.',
                ]);
            }
            $ids[] = $rawId;
        }
        $detail = $this->service->bulkUpdateMembers(
            teamId: $teamId,
            action: (string)$body['action'],
            employeeIds: $ids,
            actorAdminId: (int)$request->auth()->userId
        );
        return Response::ok($detail);
    }
}
