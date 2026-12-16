<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Services\LocationService;

/**
 * Thin v1 Tracking, Live Map Overview & Employee Trail controller (zero SQL).
 */
final class LocationController
{
    public function __construct(private readonly LocationService $service)
    {
    }

    public function submitBatch(Request $request): Response
    {
        $body = $request->body();
        $points = $body['points'] ?? null;
        if (!is_array($points) || $points === []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'points array is required.', [
                'points' => 'Provide between 1 and ' . LocationService::MAX_BATCH_SIZE . ' GPS points.',
            ]);
        }
        if (count($points) > LocationService::MAX_BATCH_SIZE) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Batch exceeds maximum 50 points.', [
                'points' => 'At most 50 points may be sent per batch.',
            ]);
        }

        $validatedPoints = [];
        foreach ($points as $idx => $pt) {
            if (!is_array($pt)) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid location point object.', [
                    "points.{$idx}" => 'Each item must be a JSON object.',
                ]);
            }
            $validatedPoints[] = self::validatePingObject($pt, $idx);
        }

        $res = $this->service->ingestBatch((int)$request->auth()->userId, $validatedPoints);
        return Response::ok($res);
    }

    public function getLiveLocations(Request $request): Response
    {
        $teamId = null;
        if (isset($request->query['team_id']) && $request->query['team_id'] !== '') {
            $parsed = filter_var($request->query['team_id'], FILTER_VALIDATE_INT);
            if ($parsed === false || $parsed < 1) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid team_id filter.');
            }
            $teamId = (int)$parsed;
        }

        $state = isset($request->query['state']) && trim((string)$request->query['state']) !== ''
            ? trim((string)$request->query['state'])
            : null;
        $status = isset($request->query['status']) && trim((string)$request->query['status']) !== ''
            ? strtoupper(trim((string)$request->query['status']))
            : null;
        if ($status !== null && !in_array($status, ['ALL', 'LIVE', 'STALE', 'OPEN'], true)) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'status must be ALL, LIVE, STALE, or OPEN.');
        }

        $res = $this->service->getLiveLocations(
            teamId: $teamId,
            state: $state,
            statusFilter: $status,
            ifNoneMatch: $request->header('if-none-match')
        );

        $headers = [
            'ETag' => $res['etag'],
            'Cache-Control' => 'private, no-cache',
        ];
        if ($res['not_modified']) {
            return Response::notModified($headers);
        }

        return Response::ok($res['payload'], $headers);
    }

    public function getEmployeeTrail(Request $request): Response
    {
        $empId = WorkforceController::positiveIntParam($request, 'id');
        $date = isset($request->query['date']) && trim((string)$request->query['date']) !== ''
            ? trim((string)$request->query['date'])
            : null;

        $trail = $this->service->getEmployeeTrail(
            employeeId: $empId,
            date: $date,
            actorAdminId: (int)$request->auth()->userId,
            clientIp: $request->clientIp
        );

        return Response::ok($trail);
    }

    public function getSettings(Request $request): Response
    {
        return Response::ok($this->service->getSettings());
    }

    public function updateSettings(Request $request): Response
    {
        $days = (int)$request->body()['location_retention_days'];
        return Response::ok($this->service->updateRetentionDays($days, (int)$request->auth()->userId));
    }

    /**
     * Strict schema enforcement for nested ping items inside `points[]`.
     *
     * @param array<string, mixed> $pt
     * @return array<string, mixed>
     */
    private static function validatePingObject(array $pt, int $idx): array
    {
        $allowed = ['client_uuid', 'lat', 'lng', 'accuracy_m', 'speed', 'is_mock', 'captured_at'];
        foreach ($pt as $k => $_) {
            if (!in_array((string)$k, $allowed, true)) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Unknown field in location point.', [
                    "points.{$idx}.{$k}" => 'Unknown field is not allowed by schema.',
                ]);
            }
        }
        foreach (['client_uuid', 'lat', 'lng', 'accuracy_m', 'is_mock', 'captured_at'] as $req) {
            if (!array_key_exists($req, $pt) || $pt[$req] === null || $pt[$req] === '') {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Missing required location point field.', [
                    "points.{$idx}.{$req}" => 'Field is required.',
                ]);
            }
        }

        $uuid = trim((string)$pt['client_uuid']);
        if (!is_string($pt['client_uuid']) || strlen($uuid) < 8 || strlen($uuid) > 64) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid client_uuid.', [
                "points.{$idx}.client_uuid" => 'Must be 8-64 character UUID string.',
            ]);
        }

        if ((!is_int($pt['lat']) && !is_float($pt['lat'])) || (float)$pt['lat'] < -90.0 || (float)$pt['lat'] > 90.0) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid latitude.', [
                "points.{$idx}.lat" => 'Must be between -90 and 90.',
            ]);
        }
        if ((!is_int($pt['lng']) && !is_float($pt['lng'])) || (float)$pt['lng'] < -180.0 || (float)$pt['lng'] > 180.0) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid longitude.', [
                "points.{$idx}.lng" => 'Must be between -180 and 180.',
            ]);
        }
        if ((!is_int($pt['accuracy_m']) && !is_float($pt['accuracy_m'])) || (float)$pt['accuracy_m'] < 0.0) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid accuracy_m.', [
                "points.{$idx}.accuracy_m" => 'Must be >= 0.',
            ]);
        }

        $speed = null;
        if (array_key_exists('speed', $pt) && $pt['speed'] !== null) {
            if ((!is_int($pt['speed']) && !is_float($pt['speed'])) || (float)$pt['speed'] < 0.0 || (float)$pt['speed'] > 500.0) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid speed.', [
                    "points.{$idx}.speed" => 'Must be between 0 and 500 m/s.',
                ]);
            }
            $speed = (float)$pt['speed'];
        }

        if (!is_bool($pt['is_mock'])) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid is_mock.', [
                "points.{$idx}.is_mock" => 'Must be a boolean.',
            ]);
        }

        if (!is_string($pt['captured_at']) || strlen(trim($pt['captured_at'])) < 10 || strlen(trim($pt['captured_at'])) > 64) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid captured_at.', [
                "points.{$idx}.captured_at" => 'Must be valid timestamp string.',
            ]);
        }

        return [
            'client_uuid' => $uuid,
            'lat' => (float)$pt['lat'],
            'lng' => (float)$pt['lng'],
            'accuracy_m' => (float)$pt['accuracy_m'],
            'speed' => $speed,
            'is_mock' => $pt['is_mock'],
            'captured_at' => trim($pt['captured_at']),
        ];
    }
}
