<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Repositories\AttendanceRepository;
use App\Services\AttendanceService;
use DateTimeImmutable;
use DateTimeZone;

/**
 * Thin v1 Attendance controller (zero SQL).
 */
final class AttendanceController
{
    public function __construct(
        private readonly AttendanceService $service,
        private readonly AttendanceRepository $repo
    ) {
    }

    public function checkIn(Request $request): Response
    {
        $actor = $request->auth();
        $result = $this->service->checkIn((int)$actor->userId, $request->body());
        if (!empty($result['idempotent_replay'])) {
            return Response::ok($result);
        }
        return Response::created($result);
    }

    public function checkOut(Request $request): Response
    {
        $actor = $request->auth();
        $result = $this->service->checkOut((int)$actor->userId, $request->body());
        return Response::ok($result);
    }

    public function listAdminAttendance(Request $request): Response
    {
        $pg = $request->pagination();
        $month = isset($request->query['month']) ? trim((string)$request->query['month']) : null;
        $date = isset($request->query['date']) ? trim((string)$request->query['date']) : null;
        $empId = null;
        if (isset($request->query['employee_id']) && $request->query['employee_id'] !== '') {
            $parsed = filter_var($request->query['employee_id'], FILTER_VALIDATE_INT);
            if ($parsed === false || $parsed < 1) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid employee_id filter.');
            }
            $empId = (int)$parsed;
        }
        $status = isset($request->query['status']) ? trim((string)$request->query['status']) : null;

        if ($month === '' || $month === null) {
            if ($date === null || $date === '') {
                $month = (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m');
            } else {
                $month = null;
            }
        } elseif (preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month) !== 1) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'month must follow YYYY-MM.');
        }

        if ($date !== null && $date !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) !== 1) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'date must follow YYYY-MM-DD.');
        }

        $res = $this->repo->listAdminAttendance(
            $month,
            $date !== '' ? $date : null,
            $empId,
            $status !== '' ? $status : null,
            $pg['per_page'],
            $pg['offset']
        );

        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function listReviewQueue(Request $request): Response
    {
        $pg = $request->pagination();
        $month = isset($request->query['month']) && $request->query['month'] !== ''
            ? trim((string)$request->query['month'])
            : null;
        if ($month !== null && preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month) !== 1) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'month must follow YYYY-MM.');
        }

        $res = $this->repo->listAdminAttendance($month, null, null, 'PENDING_REVIEW', $pg['per_page'], $pg['offset']);
        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function reviewRecord(Request $request): Response
    {
        $id = WorkforceController::positiveIntParam($request, 'id');
        $body = $request->body();
        $updated = $this->service->reviewRecord(
            attendanceId: $id,
            status: (string)$body['status'],
            reason: (string)$body['reason'],
            actorAdminId: (int)$request->auth()->userId,
            approveDevice: (bool)($body['approve_device'] ?? false)
        );
        return Response::ok($updated);
    }

    public function overrideStatus(Request $request): Response
    {
        $body = $request->body();
        $saved = $this->service->overrideStatus(
            employeeId: (int)$body['employee_id'],
            date: (string)$body['date'],
            siteId: isset($body['site_id']) ? (int)$body['site_id'] : null,
            status: (string)$body['status'],
            reason: (string)$body['reason'],
            actorAdminId: (int)$request->auth()->userId
        );
        return Response::ok($saved);
    }

    public function deleteRecord(Request $request): Response
    {
        $id = WorkforceController::positiveIntParam($request, 'id');
        $this->service->deleteRecord($id, (int)$request->auth()->userId);
        return Response::ok(['success' => true]);
    }

    public function approveDevice(Request $request): Response
    {
        $empId = WorkforceController::positiveIntParam($request, 'id');
        $body = $request->body();
        $bound = $this->service->approveDevice(
            employeeId: $empId,
            explicitDeviceId: isset($body['device_id']) ? (string)$body['device_id'] : null,
            reason: (string)$body['reason'],
            actorAdminId: (int)$request->auth()->userId
        );
        return Response::ok([
            'success' => true,
            'message' => "Bound device updated to {$bound}.",
        ]);
    }
}
