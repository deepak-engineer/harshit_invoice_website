<?php

declare(strict_types=1);

namespace App\Services;

use App\Auth\SessionRepository;
use App\Http\ApiException;
use App\Repositories\SiteRepository;
use DateTimeImmutable;
use DateTimeZone;
use PDOException;
use Throwable;

/**
 * Authoritative Site & Claiming domain service:
 * race-safe claiming via unique active_site_key, team pool restriction, self-pick caps,
 * and deadlock-free chunked bulk assignment (chunks <= 200, ascending site_id locks).
 */
final class SiteService
{
    public const BULK_CHUNK_SIZE = 200;

    public function __construct(
        private readonly SiteRepository $siteRepo,
        private readonly SessionRepository $auditRepo
    ) {
    }

    /**
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function listMySites(
        int $employeeId,
        ?string $search,
        ?string $state,
        string $tab,
        int $limit,
        int $offset
    ): array {
        $emp = $this->siteRepo->findEmployeeMeta($employeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        return $this->siteRepo->listSitesForEmployee(
            employeeId: $employeeId,
            employeeTeamId: $emp['team_id'] !== null ? (int)$emp['team_id'] : null,
            canSelfPick: (int)$emp['can_self_pick_sites'] === 1,
            search: $search,
            state: $state,
            tab: $tab,
            limit: $limit,
            offset: $offset
        );
    }

    /**
     * Race-safe site claim backed by DB UNIQUE constraint on active_site_key.
     *
     * @return array{success: bool, message: string, site: array<string, mixed>}
     */
    public function claimSite(int $employeeId, int $siteId, ?DateTimeImmutable $nowUtc = null): array
    {
        $emp = $this->siteRepo->findEmployeeMeta($employeeId);
        if (!$emp || strtoupper((string)$emp['status']) !== 'ACTIVE' || (int)$emp['is_active'] !== 1) {
            throw new ApiException(403, 'EMPLOYEE_INACTIVE', 'Your account is not active.');
        }

        if ((int)$emp['can_self_pick_sites'] !== 1) {
            throw new ApiException(403, 'SELF_PICK_DISABLED', 'Self-picking sites is disabled for your profile.');
        }

        $empTeamId = $emp['team_id'] !== null ? (int)$emp['team_id'] : null;
        $site = $this->siteRepo->findSiteWithClaimContext($siteId, $employeeId, $empTeamId, true);
        if (!$site) {
            throw new ApiException(404, 'SITE_NOT_FOUND', 'Site not found.');
        }

        if (strtoupper((string)$site['status']) !== 'ACTIVE') {
            throw new ApiException(422, 'SITE_INACTIVE', 'Inactive sites cannot be claimed.');
        }

        if ($site['team_id'] !== null && (int)$site['team_id'] !== $empTeamId) {
            $tName = $site['team_name'] ? "'{$site['team_name']}'" : "#{$site['team_id']}";
            throw new ApiException(403, 'SITE_TEAM_RESTRICTED', "This site is reserved for team {$tName}.");
        }

        // Enforce configurable max_active_sites_per_employee limit when configured (> 0)
        $maxSites = $this->siteRepo->getMaxActiveSitesPerEmployee();
        if ($maxSites > 0) {
            $activeCount = $this->siteRepo->countActiveClaimsForEmployee($employeeId);
            if ($activeCount >= $maxSites) {
                throw new ApiException(
                    422,
                    'MAX_SITES_EXCEEDED',
                    "You have reached the maximum limit of {$maxSites} active claimed site(s)."
                );
            }
        }

        $utcNow = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');

        try {
            $this->siteRepo->insertClaim($employeeId, $siteId, $utcNow);
        } catch (PDOException $e) {
            $claimant = $this->siteRepo->findActiveClaimantForSite($siteId);
            $claimantName = $claimant ? (string)$claimant['claimant_name'] : null;

            if ($this->isUniqueOrLockRaceException($e) || $claimant !== null) {
                $displayClaimant = $claimantName ?? 'another engineer';
                throw new ApiException(
                    409,
                    'SITE_ALREADY_CLAIMED',
                    "Site is already claimed by {$displayClaimant}.",
                    $claimantName !== null ? ['claimed_by_name' => $claimantName] : []
                );
            }
            throw $e;
        }

        $this->auditRepo->recordAuditLog(
            $employeeId,
            'EMPLOYEE_SITE_CLAIMED',
            'SITE',
            $siteId,
            null,
            json_encode(['employee_id' => $employeeId, 'site_id' => $siteId]) ?: null
        );

        $updated = $this->siteRepo->findSiteWithClaimContext($siteId, $employeeId, $empTeamId, true);

        return [
            'success' => true,
            'message' => 'Site claimed successfully.',
            'site' => $updated ?: $site,
        ];
    }

    /**
     * Soft-release an active site claim (preserves audit trail cleanly).
     *
     * @return array{success: bool, message: string, site: array<string, mixed>}
     */
    public function releaseSite(int $employeeId, int $siteId, ?DateTimeImmutable $nowUtc = null): array
    {
        $emp = $this->siteRepo->findEmployeeMeta($employeeId);
        if (!$emp) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $empTeamId = $emp['team_id'] !== null ? (int)$emp['team_id'] : null;
        $canPick = (int)$emp['can_self_pick_sites'] === 1;
        $site = $this->siteRepo->findSiteWithClaimContext($siteId, $employeeId, $empTeamId, $canPick);
        if (!$site) {
            throw new ApiException(404, 'SITE_NOT_FOUND', 'Site not found.');
        }

        $utcNow = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
        $affected = $this->siteRepo->releaseClaim($employeeId, $siteId, $utcNow);

        if ($affected === 0) {
            if ($site['claimed_by_id'] !== null && (int)$site['claimed_by_id'] !== $employeeId) {
                throw new ApiException(403, 'FORBIDDEN', 'You cannot release a site claimed by another engineer.');
            }
            throw new ApiException(404, 'SITE_NOT_CLAIMED', 'You do not have an active claim on this site.');
        }

        $this->auditRepo->recordAuditLog(
            $employeeId,
            'EMPLOYEE_SITE_RELEASED',
            'SITE',
            $siteId,
            json_encode(['employee_id' => $employeeId, 'site_id' => $siteId]) ?: null,
            json_encode(['released_at' => $utcNow]) ?: null
        );

        $updated = $this->siteRepo->findSiteWithClaimContext($siteId, $employeeId, $empTeamId, $canPick);

        return [
            'success' => true,
            'message' => 'Site released.',
            'site' => $updated ?: $site,
        ];
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function createSite(array $input, int $actorAdminId): array
    {
        $code = trim((string)$input['code']);
        if ($this->siteRepo->siteCodeExists($code)) {
            throw new ApiException(409, 'DUPLICATE_SITE_CODE', "Branch code '{$code}' already exists.");
        }
        if (isset($input['team_id']) && $input['team_id'] !== null && !$this->siteRepo->teamExists((int)$input['team_id'])) {
            throw new ApiException(404, 'TEAM_NOT_FOUND', 'Target team not found.');
        }

        $id = $this->siteRepo->createSite($input);
        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'SITE_CREATED',
            'SITE',
            $id,
            null,
            json_encode(['code' => $code, 'name' => $input['name'], 'team_id' => $input['team_id'] ?? null]) ?: null
        );

        return $this->siteRepo->findSiteWithClaimContext($id) ?: [];
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function updateSite(int $siteId, array $input, int $actorAdminId): array
    {
        $before = $this->siteRepo->findSiteWithClaimContext($siteId);
        if (!$before) {
            throw new ApiException(404, 'SITE_NOT_FOUND', 'Site not found.');
        }

        $code = trim((string)$input['code']);
        if ($this->siteRepo->siteCodeExists($code, $siteId)) {
            throw new ApiException(409, 'DUPLICATE_SITE_CODE', "Branch code '{$code}' already exists.");
        }
        if (isset($input['team_id']) && $input['team_id'] !== null && !$this->siteRepo->teamExists((int)$input['team_id'])) {
            throw new ApiException(404, 'TEAM_NOT_FOUND', 'Target team not found.');
        }

        $this->siteRepo->updateSite($siteId, $input);
        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'SITE_UPDATED',
            'SITE',
            $siteId,
            json_encode(['code' => $before['code'], 'team_id' => $before['team_id']]) ?: null,
            json_encode(['code' => $code, 'name' => $input['name'], 'team_id' => $input['team_id'] ?? null]) ?: null
        );

        return $this->siteRepo->findSiteWithClaimContext($siteId) ?: [];
    }

    public function deleteSite(int $siteId, int $actorAdminId): void
    {
        $before = $this->siteRepo->findSiteWithClaimContext($siteId);
        if (!$before) {
            throw new ApiException(404, 'SITE_NOT_FOUND', 'Site not found.');
        }

        $this->siteRepo->releaseAllActiveClaimsForSite($siteId, SiteRepository::utcNow());
        $this->siteRepo->deleteSite($siteId);
        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'SITE_DELETED',
            'SITE',
            $siteId,
            json_encode(['code' => $before['code'], 'name' => $before['name']]) ?: null,
            null
        );
    }

    /**
     * Bulk assign sites in chunks <= 200, locking rows in ascending site_id order per transaction.
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function bulkAssign(
        array $input,
        int $actorAdminId,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $targetType = (string)$input['target_type'];
        $mode = (string)$input['mode'];
        $targetEmployeeId = isset($input['employee_id']) && $input['employee_id'] !== null ? (int)$input['employee_id'] : null;
        $targetTeamId = isset($input['team_id']) && $input['team_id'] !== null ? (int)$input['team_id'] : null;

        $targetEmployee = null;
        if ($targetType === 'employee') {
            if ($targetEmployeeId === null) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'employee_id is required when target_type is employee.');
            }
            $targetEmployee = $this->siteRepo->findEmployeeMeta($targetEmployeeId);
            if (!$targetEmployee) {
                throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Target employee not found.');
            }
        } elseif ($targetType === 'team') {
            if ($targetTeamId === null) {
                throw new ApiException(422, 'VALIDATION_ERROR', 'team_id is required when target_type is team.');
            }
            if (!$this->siteRepo->teamExists($targetTeamId)) {
                throw new ApiException(404, 'TEAM_NOT_FOUND', 'Target team not found.');
            }
        }

        $siteIds = isset($input['site_ids']) && is_array($input['site_ids']) ? $input['site_ids'] : [];
        $branchCodes = isset($input['branch_codes']) && is_array($input['branch_codes']) ? $input['branch_codes'] : [];
        $filter = isset($input['filter']) && is_array($input['filter']) ? $input['filter'] : null;

        if ($siteIds === [] && $branchCodes === [] && ($filter === null || $filter === [])) {
            throw new ApiException(
                422,
                'NO_SITES_SELECTED',
                'Provide site_ids, branch_codes, or a site filter.'
            );
        }

        $resolved = $this->siteRepo->resolveBulkAssignTargets($siteIds, $branchCodes, $filter);
        $sortedIds = $resolved['site_ids'];
        $failed = $resolved['failed'];
        $skipped = [];
        $assigned = 0;

        $chunks = array_chunk($sortedIds, self::BULK_CHUNK_SIZE);
        $pdo = $this->siteRepo->pdo();
        $utcNow = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
        $targetEmployeeTeamId = ($targetEmployee && $targetEmployee['team_id'] !== null)
            ? (int)$targetEmployee['team_id']
            : null;

        foreach ($chunks as $chunkIndex => $chunkIds) {
            $startedTx = !$pdo->inTransaction();
            if ($startedTx) {
                $pdo->beginTransaction();
            }

            $chunkAssignedIds = [];
            try {
                $lockedRows = $this->siteRepo->lockSitesChunkAscending($chunkIds);

                foreach ($lockedRows as $site) {
                    $sid = (int)$site['id'];
                    $siteLabel = ['site_id' => $sid, 'code' => $site['code'], 'name' => $site['name']];

                    if (strtoupper((string)$site['status']) !== 'ACTIVE') {
                        $skipped[] = $siteLabel + ['reason' => 'SITE_INACTIVE'];
                        continue;
                    }

                    if ($targetType === 'employee') {
                        $claimantId = $site['claimed_by_id'];

                        if ($claimantId !== null && $claimantId === $targetEmployeeId) {
                            $skipped[] = $siteLabel + ['reason' => 'ALREADY_ASSIGNED_TO_TARGET'];
                            continue;
                        }

                        if ($mode === 'ASSIGN_IF_FREE') {
                            if ($claimantId !== null) {
                                $skipped[] = $siteLabel + [
                                    'reason' => 'CLAIMED_BY_' . strtoupper(str_replace(' ', '_', (string)$site['claimed_by_name'])),
                                ];
                                continue;
                            }
                            if ($site['team_id'] !== null && $targetEmployeeTeamId !== (int)$site['team_id']) {
                                $skipped[] = $siteLabel + ['reason' => 'RESERVED_FOR_OTHER_TEAM'];
                                continue;
                            }
                        } else {
                            // REASSIGN: soft-release existing active claimant cleanly inside locked chunk
                            if ($claimantId !== null) {
                                $this->siteRepo->releaseAllActiveClaimsForSite($sid, $utcNow);
                            }
                        }

                        $this->siteRepo->insertClaim((int)$targetEmployeeId, $sid, $utcNow);
                        $assigned++;
                        $chunkAssignedIds[] = $sid;
                    } else {
                        // Target is a team reserved pool
                        $currentSiteTeam = $site['team_id'];
                        $claimantTeamId = $site['claimed_by_team_id'];

                        if ($currentSiteTeam === $targetTeamId) {
                            $skipped[] = $siteLabel + ['reason' => 'ALREADY_IN_TARGET_TEAM_POOL'];
                            continue;
                        }

                        if ($mode === 'ASSIGN_IF_FREE') {
                            if ($currentSiteTeam !== null) {
                                $skipped[] = $siteLabel + ['reason' => 'POOL_RESERVED_BY_OTHER_TEAM'];
                                continue;
                            }
                            if ($site['claimed_by_id'] !== null && $claimantTeamId !== $targetTeamId) {
                                $skipped[] = $siteLabel + ['reason' => 'CLAIMED_BY_NON_TEAM_MEMBER'];
                                continue;
                            }
                        } else {
                            // REASSIGN: release active claim if claimant does not belong to target team
                            if ($site['claimed_by_id'] !== null && $claimantTeamId !== $targetTeamId) {
                                $this->siteRepo->releaseAllActiveClaimsForSite($sid, $utcNow);
                            }
                        }

                        $this->siteRepo->updateSiteTeamPool($sid, $targetTeamId);
                        $assigned++;
                        $chunkAssignedIds[] = $sid;
                    }
                }

                $this->auditRepo->recordAuditLog(
                    $actorAdminId,
                    'SITES_BULK_ASSIGNED',
                    $targetType === 'employee' ? 'EMPLOYEE' : 'TEAM',
                    $targetType === 'employee' ? $targetEmployeeId : $targetTeamId,
                    null,
                    json_encode([
                        'chunk_index' => $chunkIndex,
                        'mode' => $mode,
                        'assigned_count' => count($chunkAssignedIds),
                        'assigned_site_ids_sample' => array_slice($chunkAssignedIds, 0, 25),
                    ]) ?: null
                );

                if ($startedTx) {
                    $pdo->commit();
                }
            } catch (Throwable $e) {
                if ($startedTx && $pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $e;
            }
        }

        return [
            'success' => true,
            'total_matched' => count($sortedIds),
            'chunks_processed' => count($chunks),
            'assigned' => $assigned,
            'skipped' => $skipped,
            'failed' => $failed,
        ];
    }

    /**
     * @return array{max_active_sites_per_employee: int, is_unlimited: bool}
     */
    public function getSitePickingSettings(): array
    {
        $max = $this->siteRepo->getMaxActiveSitesPerEmployee();
        return [
            'max_active_sites_per_employee' => $max,
            'is_unlimited' => $max === 0,
        ];
    }

    /**
     * @return array{max_active_sites_per_employee: int, is_unlimited: bool}
     */
    public function updateSitePickingSettings(int $max, int $actorAdminId): array
    {
        $before = $this->siteRepo->getMaxActiveSitesPerEmployee();
        $this->siteRepo->setMaxActiveSitesPerEmployee($max);
        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'SITE_PICKING_LIMIT_UPDATED',
            'APP_SETTINGS',
            0,
            json_encode(['max_active_sites_per_employee' => $before]) ?: null,
            json_encode(['max_active_sites_per_employee' => $max]) ?: null
        );

        return [
            'max_active_sites_per_employee' => $max,
            'is_unlimited' => $max === 0,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function updateEmployeeSitePicking(
        int $employeeId,
        ?string $designation,
        bool $canSelfPick,
        int $actorAdminId
    ): array {
        $before = $this->siteRepo->findEmployeeMeta($employeeId);
        if (!$before) {
            throw new ApiException(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
        }

        $cleanDesig = ($designation !== null && trim($designation) !== '') ? trim($designation) : null;
        $this->siteRepo->updateEmployeeSitePicking($employeeId, $cleanDesig, $canSelfPick);
        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'EMPLOYEE_SITE_PICKING_UPDATED',
            'EMPLOYEE',
            $employeeId,
            json_encode([
                'designation' => $before['designation'],
                'can_self_pick_sites' => (int)$before['can_self_pick_sites'] === 1,
            ]) ?: null,
            json_encode([
                'designation' => $cleanDesig,
                'can_self_pick_sites' => $canSelfPick,
            ]) ?: null
        );

        $after = $this->siteRepo->findEmployeeMeta($employeeId) ?: $before;
        $sitesRes = $this->siteRepo->listSitesForEmployee(
            $employeeId,
            $after['team_id'] !== null ? (int)$after['team_id'] : null,
            $canSelfPick,
            null,
            null,
            'mine',
            200,
            0
        );

        return $this->siteRepo->formatEmployeeProfile(
            $after,
            $sitesRes['items'],
            $this->siteRepo->getMaxActiveSitesPerEmployee()
        );
    }

    /**
     * Suggest the earliest non-mock employee check-in coordinates on this site for admin confirmation.
     *
     * @return array<string, mixed>
     */
    public function getSiteLocationSuggestion(int $siteId): array
    {
        $site = $this->siteRepo->findSiteWithClaimContext($siteId);
        if (!$site) {
            throw new ApiException(404, 'SITE_NOT_FOUND', 'Site not found.');
        }

        $suggestion = $this->siteRepo->findFirstValidCheckinForSite($siteId);
        if (!$suggestion) {
            return [
                'site_id' => $siteId,
                'has_suggestion' => false,
                'attendance_id' => null,
                'employee_id' => null,
                'employee_name' => null,
                'lat' => null,
                'lng' => null,
                'accuracy_m' => null,
                'captured_at' => null,
            ];
        }

        return [
            'site_id' => $siteId,
            'has_suggestion' => true,
        ] + $suggestion;
    }

    /**
     * Admin verifies a site's coordinates via dragged pin OR confirmed first check-in location.
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function verifySiteLocation(
        int $siteId,
        array $input,
        int $actorAdminId,
        ?DateTimeImmutable $nowUtc = null
    ): array {
        $before = $this->siteRepo->findSiteWithClaimContext($siteId);
        if (!$before) {
            throw new ApiException(404, 'SITE_NOT_FOUND', 'Site not found.');
        }

        $useFirstCheckin = !empty($input['use_first_checkin']);
        $radius = isset($input['geofence_radius']) && $input['geofence_radius'] !== null
            ? (int)$input['geofence_radius']
            : null;

        if ($useFirstCheckin) {
            $suggestion = $this->siteRepo->findFirstValidCheckinForSite($siteId);
            if (!$suggestion) {
                throw new ApiException(404, 'NO_CHECKIN_SUGGESTION', 'No valid employee check-in coordinates exist for this site.');
            }
            $lat = (float)$suggestion['lat'];
            $lng = (float)$suggestion['lng'];
            $verificationMethod = 'first_checkin';
        } else {
            if (!isset($input['latitude']) || $input['latitude'] === null || !isset($input['longitude']) || $input['longitude'] === null) {
                throw new ApiException(
                    422,
                    'VALIDATION_ERROR',
                    'Provide both latitude and longitude, or set use_first_checkin to true.'
                );
            }
            $lat = (float)$input['latitude'];
            $lng = (float)$input['longitude'];
            $verificationMethod = 'manual_pin';
        }

        $utcNow = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
        $this->siteRepo->updateVerifiedLocation($siteId, $lat, $lng, $radius, $utcNow);

        $this->auditRepo->recordAuditLog(
            $actorAdminId,
            'SITE_LOCATION_VERIFIED',
            'SITE',
            $siteId,
            json_encode([
                'location_status' => $before['location_status'],
                'geofence_radius' => $before['geofence_radius'],
            ]) ?: null,
            json_encode([
                'location_status' => 'VERIFIED',
                'method' => $verificationMethod,
                'geofence_radius' => $radius ?? $before['geofence_radius'],
            ]) ?: null
        );

        return $this->siteRepo->findSiteWithClaimContext($siteId) ?: $before;
    }

    /**
     * Bulk verify sites that already have valid coordinates (does not invent coordinates).
     *
     * @param list<int> $siteIds
     * @return array{success: bool, verified: int, skipped: list<array<string, mixed>>}
     */
    public function bulkVerifySiteLocations(array $siteIds, int $actorAdminId): array
    {
        $sorted = array_values(array_unique(array_map('intval', $siteIds)));
        sort($sorted, SORT_NUMERIC);
        if ($sorted === []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Provide at least one site_id.');
        }

        $pdo = $this->siteRepo->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        $verified = 0;
        $skipped = [];
        $verifiedIds = [];

        try {
            $locked = $this->siteRepo->lockSitesForVerifyAscending($sorted);
            $seenIds = [];
            foreach ($locked as $site) {
                $sid = (int)$site['id'];
                $seenIds[$sid] = true;
                $label = ['site_id' => $sid, 'code' => (string)$site['code'], 'name' => (string)$site['name']];

                if ($site['latitude'] === null || $site['longitude'] === null) {
                    $skipped[] = $label + ['reason' => 'MISSING_COORDINATES'];
                    continue;
                }
                if (strtoupper((string)$site['location_status']) === 'VERIFIED') {
                    $skipped[] = $label + ['reason' => 'ALREADY_VERIFIED'];
                    continue;
                }

                $this->siteRepo->markSiteLocationVerifiedInPlace($sid);
                $verified++;
                $verifiedIds[] = $sid;
            }

            foreach ($sorted as $sid) {
                if (!isset($seenIds[$sid])) {
                    $skipped[] = ['site_id' => $sid, 'code' => '', 'name' => '', 'reason' => 'SITE_NOT_FOUND'];
                }
            }

            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'SITES_BULK_LOCATION_VERIFIED',
                'SITE',
                null,
                null,
                json_encode(['verified_count' => $verified, 'site_ids_sample' => array_slice($verifiedIds, 0, 25)]) ?: null
            );

            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        return [
            'success' => true,
            'verified' => $verified,
            'skipped' => $skipped,
        ];
    }

    private function isUniqueOrLockRaceException(PDOException $e): bool
    {
        $sqlState = (string)$e->getCode();
        $driverCode = (int)($e->errorInfo[1] ?? 0);
        $msg = strtoupper($e->getMessage());

        return $sqlState === '23000'
            || $driverCode === 1062
            || $driverCode === 1213
            || $driverCode === 19
            || str_contains($msg, 'UNIQUE')
            || str_contains($msg, 'DUPLICATE')
            || str_contains($msg, 'DEADLOCK');
    }
}
