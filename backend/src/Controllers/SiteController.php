<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Repositories\SiteRepository;
use App\Services\GeocodingService;
use App\Services\SiteService;

/**
 * Thin v1 Site, Claiming & Location Verification controller (zero SQL).
 */
final class SiteController
{
    public function __construct(
        private readonly SiteService $service,
        private readonly SiteRepository $repo,
        private readonly ?GeocodingService $geocoder = null
    ) {
    }

    public function listMySites(Request $request): Response
    {
        $pg = $request->pagination();
        $search = isset($request->query['search']) ? trim((string)$request->query['search']) : null;
        $state = isset($request->query['state']) ? trim((string)$request->query['state']) : null;
        $tab = isset($request->query['tab']) && $request->query['tab'] !== '' ? trim((string)$request->query['tab']) : 'all';

        if (!in_array(strtolower($tab), ['all', 'free', 'mine', 'locked'], true)) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'tab must be one of: all, free, mine, locked.');
        }

        $res = $this->service->listMySites(
            employeeId: (int)$request->auth()->userId,
            search: $search,
            state: $state,
            tab: $tab,
            limit: $pg['per_page'],
            offset: $pg['offset']
        );

        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function claimSite(Request $request): Response
    {
        $siteId = WorkforceController::positiveIntParam($request, 'id');
        $res = $this->service->claimSite((int)$request->auth()->userId, $siteId);
        return Response::created($res);
    }

    public function releaseSite(Request $request): Response
    {
        $siteId = WorkforceController::positiveIntParam($request, 'id');
        $res = $this->service->releaseSite((int)$request->auth()->userId, $siteId);
        return Response::ok($res);
    }

    public function listAdminSites(Request $request): Response
    {
        $pg = $request->pagination();
        $search = isset($request->query['search']) ? trim((string)$request->query['search']) : null;
        $state = isset($request->query['state']) ? trim((string)$request->query['state']) : null;
        $status = isset($request->query['status']) ? trim((string)$request->query['status']) : null;
        $opStatus = isset($request->query['operational_status']) ? trim((string)$request->query['operational_status']) : null;

        $teamId = null;
        if (isset($request->query['team_id']) && $request->query['team_id'] !== '') {
            $parsed = filter_var($request->query['team_id'], FILTER_VALIDATE_INT);
            if ($parsed === false || $parsed < 1) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid team_id filter.');
            }
            $teamId = (int)$parsed;
        }
        $onlyFree = isset($request->query['only_free']) && in_array(strtolower((string)$request->query['only_free']), ['1', 'true'], true);

        $res = $this->repo->listAdminSites(
            search: $search,
            state: $state,
            status: $status,
            opStatus: $opStatus,
            teamId: $teamId,
            onlyFree: $onlyFree,
            limit: $pg['per_page'],
            offset: $pg['offset']
        );

        return Response::paginated($res['items'], $res['total'], $pg['page'], $pg['per_page']);
    }

    public function createAdminSite(Request $request): Response
    {
        $created = $this->service->createSite($request->body(), (int)$request->auth()->userId);
        return Response::created($created);
    }

    public function updateAdminSite(Request $request): Response
    {
        $id = WorkforceController::positiveIntParam($request, 'id');
        $updated = $this->service->updateSite($id, $request->body(), (int)$request->auth()->userId);
        return Response::ok($updated);
    }

    public function deleteAdminSite(Request $request): Response
    {
        $id = WorkforceController::positiveIntParam($request, 'id');
        $this->service->deleteSite($id, (int)$request->auth()->userId);
        return Response::ok(['success' => true]);
    }

    public function bulkAssign(Request $request): Response
    {
        $body = $request->body();
        if (isset($body['filter']) && is_array($body['filter'])) {
            $allowedFilterKeys = ['state', 'search', 'status', 'team_id', 'only_free'];
            foreach ($body['filter'] as $k => $_) {
                if (!in_array((string)$k, $allowedFilterKeys, true)) {
                    throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid filter field.', [
                        "filter.{$k}" => 'Unknown field is not allowed by schema.',
                    ]);
                }
            }
        }
        if (isset($body['site_ids']) && is_array($body['site_ids'])) {
            foreach ($body['site_ids'] as $idx => $sid) {
                if (!is_int($sid) || $sid < 1) {
                    throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid site_ids element.', [
                        "site_ids.{$idx}" => 'Must be an integer >= 1.',
                    ]);
                }
            }
        }
        $result = $this->service->bulkAssign($body, (int)$request->auth()->userId);
        return Response::ok($result);
    }

    public function getSitePickingSettings(Request $request): Response
    {
        return Response::ok($this->service->getSitePickingSettings());
    }

    public function updateSitePickingSettings(Request $request): Response
    {
        $max = (int)$request->body()['max_active_sites_per_employee'];
        $res = $this->service->updateSitePickingSettings($max, (int)$request->auth()->userId);
        return Response::ok($res);
    }

    public function updateEmployeeSitePicking(Request $request): Response
    {
        $empId = WorkforceController::positiveIntParam($request, 'id');
        $body = $request->body();
        $res = $this->service->updateEmployeeSitePicking(
            employeeId: $empId,
            designation: isset($body['designation']) ? (string)$body['designation'] : null,
            canSelfPick: (bool)$body['can_self_pick_sites'],
            actorAdminId: (int)$request->auth()->userId
        );
        return Response::ok($res);
    }

    public function geocodeSite(Request $request): Response
    {
        if (!$this->geocoder) {
            throw new ApiException(500, 'SERVICE_UNAVAILABLE', 'Geocoding service is not initialized.');
        }
        $siteId = WorkforceController::positiveIntParam($request, 'id');
        return Response::ok($this->geocoder->geocodeSite($siteId, (int)$request->auth()->userId));
    }

    public function queueSitesGeocode(Request $request): Response
    {
        if (!$this->geocoder) {
            throw new ApiException(500, 'SERVICE_UNAVAILABLE', 'Geocoding service is not initialized.');
        }
        $body = $request->body();
        $siteIds = null;
        if (isset($body['site_ids']) && is_array($body['site_ids'])) {
            $siteIds = [];
            foreach ($body['site_ids'] as $idx => $sid) {
                if (!is_int($sid) || $sid < 1) {
                    throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid site_ids element.', [
                        "site_ids.{$idx}" => 'Must be an integer >= 1.',
                    ]);
                }
                $siteIds[] = $sid;
            }
        }
        $onlyMissing = (bool)($body['only_missing'] ?? true);

        return Response::ok($this->geocoder->enqueueSites($siteIds, $onlyMissing, (int)$request->auth()->userId));
    }

    public function getSiteLocationSuggestion(Request $request): Response
    {
        $siteId = WorkforceController::positiveIntParam($request, 'id');
        return Response::ok($this->service->getSiteLocationSuggestion($siteId));
    }

    public function verifySiteLocation(Request $request): Response
    {
        $siteId = WorkforceController::positiveIntParam($request, 'id');
        return Response::ok($this->service->verifySiteLocation(
            $siteId,
            $request->body(),
            (int)$request->auth()->userId
        ));
    }

    public function bulkVerifySiteLocations(Request $request): Response
    {
        $body = $request->body();
        $ids = [];
        foreach ($body['site_ids'] as $idx => $sid) {
            if (!is_int($sid) || $sid < 1) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'Invalid site_ids element.', [
                    "site_ids.{$idx}" => 'Must be an integer >= 1.',
                ]);
            }
            $ids[] = $sid;
        }
        return Response::ok($this->service->bulkVerifySiteLocations($ids, (int)$request->auth()->userId));
    }
}
