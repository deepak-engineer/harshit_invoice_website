<?php

declare(strict_types=1);

namespace App\Repositories;

use App\Money\PaiseConverter;
use DateTimeImmutable;
use DateTimeZone;
use PDO;

/**
 * Prepared-statement repository for site directories, race-safe claiming (released_at + unique active_site_key),
 * chunked deadlock-free bulk assignment, and site-picking limits.
 */
final class SiteRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    public static function utcNow(): string
    {
        return (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
    }

    public function getMaxActiveSitesPerEmployee(): int
    {
        $stmt = $this->pdo->prepare(
            "SELECT setting_value FROM app_settings WHERE setting_key = 'max_active_sites_per_employee' LIMIT 1"
        );
        $stmt->execute();
        $val = $stmt->fetchColumn();
        if ($val === false || $val === null || $val === '') {
            return 0;
        }
        return max(0, (int)$val);
    }

    public function setMaxActiveSitesPerEmployee(int $max): void
    {
        $now = self::utcNow();
        $find = $this->pdo->prepare(
            "SELECT setting_key FROM app_settings WHERE setting_key = 'max_active_sites_per_employee' LIMIT 1"
        );
        $find->execute();
        if ($find->fetchColumn() !== false) {
            $upd = $this->pdo->prepare(
                "UPDATE app_settings SET setting_value = ?, updated_at = ? WHERE setting_key = 'max_active_sites_per_employee'"
            );
            $upd->execute([(string)$max, $now]);
            return;
        }

        $ins = $this->pdo->prepare(
            "INSERT INTO app_settings (setting_key, setting_value, updated_at) VALUES ('max_active_sites_per_employee', ?, ?)"
        );
        $ins->execute([(string)$max, $now]);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findEmployeeMeta(int $employeeId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, emp_id, name, email, phone, state, city, role, designation,
                    COALESCE(can_self_pick_sites, 1) AS can_self_pick_sites,
                    daily_salary, status, COALESCE(is_active, 1) AS is_active,
                    joined_on, exited_on, holiday_state_code, bound_device_id, pending_device_id,
                    site_id, team_id
             FROM employees WHERE id = ? LIMIT 1'
        );
        $stmt->execute([$employeeId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function updateEmployeeSitePicking(int $employeeId, ?string $designation, bool $canSelfPick): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE employees SET designation = ?, can_self_pick_sites = ? WHERE id = ?'
        );
        $stmt->execute([$designation, $canSelfPick ? 1 : 0, $employeeId]);
    }

    public function countActiveClaimsForEmployee(int $employeeId): int
    {
        $stmt = $this->pdo->prepare(
            'SELECT COUNT(*) FROM employee_sites WHERE employee_id = ? AND released_at IS NULL'
        );
        $stmt->execute([$employeeId]);
        return (int)$stmt->fetchColumn();
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findActiveClaimantForSite(int $siteId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT es.id, es.employee_id, es.created_at AS claimed_at, e.name AS claimant_name, e.emp_id AS claimant_emp_id, e.team_id AS claimant_team_id
             FROM employee_sites es
             JOIN employees e ON e.id = es.employee_id
             WHERE es.site_id = ? AND es.released_at IS NULL
             LIMIT 1'
        );
        $stmt->execute([$siteId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function insertClaim(int $employeeId, int $siteId, string $utcNow): void
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO employee_sites (employee_id, site_id, created_at, released_at) VALUES (?, ?, ?, NULL)'
        );
        $stmt->execute([$employeeId, $siteId, $utcNow]);
    }

    public function releaseClaim(int $employeeId, int $siteId, string $utcNow): int
    {
        $stmt = $this->pdo->prepare(
            'UPDATE employee_sites SET released_at = ? WHERE employee_id = ? AND site_id = ? AND released_at IS NULL'
        );
        $stmt->execute([$utcNow, $employeeId, $siteId]);
        return $stmt->rowCount();
    }

    public function releaseAllActiveClaimsForSite(int $siteId, string $utcNow): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE employee_sites SET released_at = ? WHERE site_id = ? AND released_at IS NULL'
        );
        $stmt->execute([$utcNow, $siteId]);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findSiteWithClaimContext(
        int $siteId,
        ?int $actingEmployeeId = null,
        ?int $actingTeamId = null,
        bool $canSelfPick = true
    ): ?array {
        $stmt = $this->pdo->prepare(
            'SELECT s.id, s.name, s.code, s.address, s.state, s.city, s.operational_status, s.status,
                    s.latitude, s.longitude, s.geofence_radius,
                    COALESCE(s.location_status, \'UNVERIFIED\') AS location_status,
                    s.geocode_confidence, COALESCE(s.geocode_status, \'NONE\') AS geocode_status, s.geocoded_at,
                    s.team_id, t.name AS team_name,
                    es.employee_id AS claimed_by_id, e.name AS claimed_by_name, es.created_at AS claimed_at
             FROM sites s
             LEFT JOIN teams t ON t.id = s.team_id
             LEFT JOIN employee_sites es ON es.site_id = s.id AND es.released_at IS NULL
             LEFT JOIN employees e ON e.id = es.employee_id
             WHERE s.id = ?
             LIMIT 1'
        );
        $stmt->execute([$siteId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }

        return self::formatSiteRow($row, $actingEmployeeId, $actingTeamId, $canSelfPick);
    }

    /**
     * Search & tab-filtered employee sites list (Free / Mine / Locked / All).
     *
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function listSitesForEmployee(
        int $employeeId,
        ?int $employeeTeamId,
        bool $canSelfPick,
        ?string $search,
        ?string $state,
        string $tab,
        int $limit,
        int $offset
    ): array {
        $where = ["s.status = 'ACTIVE'"];
        $params = [];

        if ($search !== null && trim($search) !== '') {
            $like = '%' . strtolower(trim($search)) . '%';
            $where[] = '(LOWER(s.name) LIKE ? OR LOWER(s.code) LIKE ?)';
            $params[] = $like;
            $params[] = $like;
        }

        if ($state !== null && trim($state) !== '') {
            $where[] = 's.state = ?';
            $params[] = trim($state);
        }

        $tabLower = strtolower(trim($tab));
        if ($tabLower === 'mine') {
            $where[] = 'es.employee_id = ?';
            $params[] = $employeeId;
        } elseif ($tabLower === 'free') {
            if (!$canSelfPick) {
                return ['items' => [], 'total' => 0];
            }
            $where[] = 'es.id IS NULL';
            if ($employeeTeamId !== null) {
                $where[] = '(s.team_id IS NULL OR s.team_id = ?)';
                $params[] = $employeeTeamId;
            } else {
                $where[] = 's.team_id IS NULL';
            }
        } elseif ($tabLower === 'locked') {
            if (!$canSelfPick) {
                $where[] = '(es.employee_id IS NULL OR es.employee_id != ?)';
                $params[] = $employeeId;
            } elseif ($employeeTeamId !== null) {
                $where[] = '((es.id IS NOT NULL AND es.employee_id != ?) OR (es.id IS NULL AND s.team_id IS NOT NULL AND s.team_id != ?))';
                $params[] = $employeeId;
                $params[] = $employeeTeamId;
            } else {
                $where[] = '((es.id IS NOT NULL AND es.employee_id != ?) OR (es.id IS NULL AND s.team_id IS NOT NULL))';
                $params[] = $employeeId;
            }
        }

        $whereSql = implode(' AND ', $where);
        $fromSql = 'FROM sites s
                    LEFT JOIN teams t ON t.id = s.team_id
                    LEFT JOIN employee_sites es ON es.site_id = s.id AND es.released_at IS NULL
                    LEFT JOIN employees e ON e.id = es.employee_id';

        $cnt = $this->pdo->prepare("SELECT COUNT(*) {$fromSql} WHERE {$whereSql}");
        $cnt->execute($params);
        $total = (int)$cnt->fetchColumn();

        $sql = "SELECT s.id, s.name, s.code, s.address, s.state, s.city, s.operational_status, s.status,
                       s.latitude, s.longitude, s.geofence_radius,
                       COALESCE(s.location_status, 'UNVERIFIED') AS location_status,
                       s.geocode_confidence, COALESCE(s.geocode_status, 'NONE') AS geocode_status, s.geocoded_at,
                       s.team_id, t.name AS team_name,
                       es.employee_id AS claimed_by_id, e.name AS claimed_by_name, es.created_at AS claimed_at
                {$fromSql}
                WHERE {$whereSql}
                ORDER BY s.name ASC, s.id ASC
                LIMIT ? OFFSET ?";

        $stmt = $this->pdo->prepare($sql);
        $i = 1;
        foreach ($params as $p) {
            $stmt->bindValue($i++, $p);
        }
        $stmt->bindValue($i++, $limit, PDO::PARAM_INT);
        $stmt->bindValue($i++, $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = self::formatSiteRow($row, $employeeId, $employeeTeamId, $canSelfPick);
        }

        return ['items' => $items, 'total' => $total];
    }

    /**
     * @return array{items: list<array<string, mixed>>, total: int}
     */
    public function listAdminSites(
        ?string $search,
        ?string $state,
        ?string $status,
        ?string $opStatus,
        ?int $teamId,
        bool $onlyFree,
        int $limit,
        int $offset
    ): array {
        $built = self::buildSiteFilterSql([
            'search' => $search,
            'state' => $state,
            'status' => $status,
            'operational_status' => $opStatus,
            'team_id' => $teamId,
            'only_free' => $onlyFree,
        ]);

        $fromSql = 'FROM sites s
                    LEFT JOIN teams t ON t.id = s.team_id
                    LEFT JOIN employee_sites es ON es.site_id = s.id AND es.released_at IS NULL
                    LEFT JOIN employees e ON e.id = es.employee_id';

        $cnt = $this->pdo->prepare("SELECT COUNT(*) {$fromSql} WHERE {$built['where']}");
        $cnt->execute($built['params']);
        $total = (int)$cnt->fetchColumn();

        $sql = "SELECT s.id, s.name, s.code, s.address, s.state, s.city, s.operational_status, s.status,
                       s.latitude, s.longitude, s.geofence_radius,
                       COALESCE(s.location_status, 'UNVERIFIED') AS location_status,
                       s.geocode_confidence, COALESCE(s.geocode_status, 'NONE') AS geocode_status, s.geocoded_at,
                       s.team_id, t.name AS team_name,
                       es.employee_id AS claimed_by_id, e.name AS claimed_by_name, es.created_at AS claimed_at
                {$fromSql}
                WHERE {$built['where']}
                ORDER BY s.name ASC, s.id ASC
                LIMIT ? OFFSET ?";

        $stmt = $this->pdo->prepare($sql);
        $i = 1;
        foreach ($built['params'] as $p) {
            $stmt->bindValue($i++, $p);
        }
        $stmt->bindValue($i++, $limit, PDO::PARAM_INT);
        $stmt->bindValue($i++, $offset, PDO::PARAM_INT);
        $stmt->execute();

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = self::formatSiteRow($row, null, null, true);
        }

        return ['items' => $items, 'total' => $total];
    }

    public function siteCodeExists(string $code, ?int $excludeSiteId = null): bool
    {
        if ($excludeSiteId !== null) {
            $stmt = $this->pdo->prepare('SELECT id FROM sites WHERE LOWER(code) = LOWER(?) AND id != ? LIMIT 1');
            $stmt->execute([$code, $excludeSiteId]);
        } else {
            $stmt = $this->pdo->prepare('SELECT id FROM sites WHERE LOWER(code) = LOWER(?) LIMIT 1');
            $stmt->execute([$code]);
        }
        return $stmt->fetchColumn() !== false;
    }

    /**
     * @param array<string, mixed> $data
     */
    public function createSite(array $data): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO sites (
                name, code, address, state, city, operational_status, status,
                latitude, longitude, geofence_radius, location_status, team_id
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $data['name'],
            $data['code'],
            $data['address'] ?? null,
            $data['state'] ?? null,
            $data['city'] ?? null,
            $data['operational_status'] ?? 'N/A',
            $data['status'] ?? 'ACTIVE',
            $data['latitude'] ?? null,
            $data['longitude'] ?? null,
            $data['geofence_radius'] ?? 150,
            $data['location_status'] ?? 'UNVERIFIED',
            $data['team_id'] ?? null,
        ]);

        return (int)$this->pdo->lastInsertId();
    }

    /**
     * @param array<string, mixed> $data
     */
    public function updateSite(int $id, array $data): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE sites SET
                name = ?, code = ?, address = ?, state = ?, city = ?, operational_status = ?, status = ?,
                latitude = ?, longitude = ?, geofence_radius = ?, location_status = ?, team_id = ?
             WHERE id = ?'
        );
        $stmt->execute([
            $data['name'],
            $data['code'],
            $data['address'] ?? null,
            $data['state'] ?? null,
            $data['city'] ?? null,
            $data['operational_status'] ?? 'N/A',
            $data['status'] ?? 'ACTIVE',
            $data['latitude'] ?? null,
            $data['longitude'] ?? null,
            $data['geofence_radius'] ?? 150,
            $data['location_status'] ?? 'UNVERIFIED',
            $data['team_id'] ?? null,
            $id,
        ]);
    }

    public function deleteSite(int $id): void
    {
        $stmt = $this->pdo->prepare('DELETE FROM sites WHERE id = ?');
        $stmt->execute([$id]);
    }

    public function updateSiteTeamPool(int $siteId, ?int $teamId): void
    {
        $stmt = $this->pdo->prepare('UPDATE sites SET team_id = ? WHERE id = ?');
        $stmt->execute([$teamId, $siteId]);
    }

    /**
     * Find earliest valid non-mock check-in coordinates on a site for one-click admin pin confirmation.
     *
     * @return array{attendance_id: int, employee_id: int, employee_name: string, lat: float, lng: float, accuracy_m: ?float, captured_at: ?string}|null
     */
    public function findFirstValidCheckinForSite(int $siteId): ?array
    {
        $stmt = $this->pdo->prepare(
            "SELECT a.id AS attendance_id, a.employee_id, e.name AS employee_name,
                    a.check_in_lat, a.check_in_lng,
                    COALESCE(a.gps_accuracy_m, a.check_in_acc) AS accuracy_m,
                    COALESCE(a.captured_at, a.check_in_time) AS captured_at
             FROM attendance a
             JOIN employees e ON e.id = a.employee_id
             WHERE a.site_id = ?
               AND a.check_in_lat IS NOT NULL
               AND a.check_in_lng IS NOT NULL
               AND COALESCE(a.is_mock_location, 0) = 0
               AND a.status != 'REJECTED'
             ORDER BY COALESCE(a.check_in_time, a.captured_at) ASC, a.id ASC
             LIMIT 1"
        );
        $stmt->execute([$siteId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }

        return [
            'attendance_id' => (int)$row['attendance_id'],
            'employee_id' => (int)$row['employee_id'],
            'employee_name' => (string)$row['employee_name'],
            'lat' => (float)$row['check_in_lat'],
            'lng' => (float)$row['check_in_lng'],
            'accuracy_m' => $row['accuracy_m'] !== null ? (float)$row['accuracy_m'] : null,
            'captured_at' => $row['captured_at'] !== null ? (string)$row['captured_at'] : null,
        ];
    }

    public function updateVerifiedLocation(
        int $siteId,
        float $latitude,
        float $longitude,
        ?int $geofenceRadius,
        string $utcNow
    ): void {
        if ($geofenceRadius !== null) {
            $stmt = $this->pdo->prepare(
                "UPDATE sites
                 SET latitude = ?, longitude = ?, geofence_radius = ?,
                     location_status = 'VERIFIED', geocode_confidence = 1.000, geocoded_at = COALESCE(geocoded_at, ?)
                 WHERE id = ?"
            );
            $stmt->execute([round($latitude, 8), round($longitude, 8), $geofenceRadius, $utcNow, $siteId]);
            return;
        }

        $stmt = $this->pdo->prepare(
            "UPDATE sites
             SET latitude = ?, longitude = ?,
                 location_status = 'VERIFIED', geocode_confidence = 1.000, geocoded_at = COALESCE(geocoded_at, ?)
             WHERE id = ?"
        );
        $stmt->execute([round($latitude, 8), round($longitude, 8), $utcNow, $siteId]);
    }

    /**
     * Mark existing coordinate-holding sites as VERIFIED in ascending site_id order.
     *
     * @param list<int> $sortedSiteIds
     * @return list<array<string, mixed>>
     */
    public function lockSitesForVerifyAscending(array $sortedSiteIds): array
    {
        if ($sortedSiteIds === []) {
            return [];
        }
        sort($sortedSiteIds, SORT_NUMERIC);
        $ph = implode(',', array_fill(0, count($sortedSiteIds), '?'));
        $driver = (string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $lockSuffix = $driver === 'sqlite' ? '' : ' FOR UPDATE';

        $stmt = $this->pdo->prepare(
            "SELECT id, code, name, latitude, longitude, COALESCE(location_status, 'UNVERIFIED') AS location_status
             FROM sites
             WHERE id IN ({$ph})
             ORDER BY id ASC{$lockSuffix}"
        );
        $stmt->execute($sortedSiteIds);
        return array_values($stmt->fetchAll(PDO::FETCH_ASSOC));
    }

    public function markSiteLocationVerifiedInPlace(int $siteId): void
    {
        $stmt = $this->pdo->prepare(
            "UPDATE sites SET location_status = 'VERIFIED' WHERE id = ?"
        );
        $stmt->execute([$siteId]);
    }

    public function teamExists(int $teamId): bool
    {
        $stmt = $this->pdo->prepare('SELECT id FROM teams WHERE id = ? LIMIT 1');
        $stmt->execute([$teamId]);
        return $stmt->fetchColumn() !== false;
    }

    /**
     * Resolve site IDs from explicit IDs, pasted branch codes, and/or filter object.
     * Returns ascending sorted deduplicated site IDs + missing identifier failures.
     *
     * @param list<int> $siteIds
     * @param list<string> $branchCodes
     * @param array<string, mixed>|null $filter
     * @return array{site_ids: list<int>, failed: list<array{identifier: string, reason: string}>}
     */
    public function resolveBulkAssignTargets(array $siteIds, array $branchCodes, ?array $filter): array
    {
        $resolvedIds = [];
        $failed = [];

        if ($siteIds !== []) {
            $cleanIds = array_values(array_unique(array_map('intval', $siteIds)));
            foreach (array_chunk($cleanIds, 200) as $idChunk) {
                $ph = implode(',', array_fill(0, count($idChunk), '?'));
                $stmt = $this->pdo->prepare("SELECT id FROM sites WHERE id IN ({$ph})");
                $stmt->execute($idChunk);
                $foundMap = [];
                foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $fid) {
                    $foundMap[(int)$fid] = true;
                    $resolvedIds[] = (int)$fid;
                }
                foreach ($idChunk as $requestedId) {
                    if (!isset($foundMap[$requestedId])) {
                        $failed[] = ['identifier' => "site_id:{$requestedId}", 'reason' => 'Site ID not found.'];
                    }
                }
            }
        }

        if ($branchCodes !== []) {
            $cleanCodes = [];
            foreach ($branchCodes as $rawCode) {
                $trimmed = trim((string)$rawCode);
                if ($trimmed !== '') {
                    $cleanCodes[] = $trimmed;
                }
            }
            $cleanCodes = array_values(array_unique($cleanCodes));
            foreach (array_chunk($cleanCodes, 200) as $codeChunk) {
                $lowerCodes = array_map('strtolower', $codeChunk);
                $ph = implode(',', array_fill(0, count($lowerCodes), '?'));
                $stmt = $this->pdo->prepare("SELECT id, LOWER(code) AS lcode FROM sites WHERE LOWER(code) IN ({$ph})");
                $stmt->execute($lowerCodes);
                $codeMap = [];
                foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
                    $codeMap[(string)$row['lcode']] = (int)$row['id'];
                    $resolvedIds[] = (int)$row['id'];
                }
                foreach ($codeChunk as $origCode) {
                    if (!isset($codeMap[strtolower($origCode)])) {
                        $failed[] = ['identifier' => $origCode, 'reason' => 'Branch code not found.'];
                    }
                }
            }
        }

        if ($filter !== null && $filter !== []) {
            $built = self::buildSiteFilterSql($filter);
            $fromSql = 'FROM sites s
                        LEFT JOIN employee_sites es ON es.site_id = s.id AND es.released_at IS NULL';
            $stmt = $this->pdo->prepare("SELECT s.id {$fromSql} WHERE {$built['where']} ORDER BY s.id ASC");
            $stmt->execute($built['params']);
            foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $fid) {
                $resolvedIds[] = (int)$fid;
            }
        }

        $resolvedIds = array_values(array_unique($resolvedIds));
        sort($resolvedIds, SORT_NUMERIC);

        return ['site_ids' => $resolvedIds, 'failed' => $failed];
    }

    /**
     * Lock sites & active claims in strictly ascending site_id order within a chunk transaction (deadlock-free).
     *
     * @param list<int> $sortedSiteIds
     * @return list<array<string, mixed>>
     */
    public function lockSitesChunkAscending(array $sortedSiteIds): array
    {
        if ($sortedSiteIds === []) {
            return [];
        }

        sort($sortedSiteIds, SORT_NUMERIC);
        $ph = implode(',', array_fill(0, count($sortedSiteIds), '?'));
        $driver = (string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $lockSuffix = $driver === 'sqlite' ? '' : ' FOR UPDATE';

        $siteStmt = $this->pdo->prepare(
            "SELECT s.id, s.code, s.name, s.status, s.team_id
             FROM sites s
             WHERE s.id IN ({$ph})
             ORDER BY s.id ASC{$lockSuffix}"
        );
        $siteStmt->execute($sortedSiteIds);
        $sites = $siteStmt->fetchAll(PDO::FETCH_ASSOC);

        $claimStmt = $this->pdo->prepare(
            "SELECT es.id, es.site_id, es.employee_id, e.name AS claimant_name, e.team_id AS claimant_team_id
             FROM employee_sites es
             JOIN employees e ON e.id = es.employee_id
             WHERE es.site_id IN ({$ph}) AND es.released_at IS NULL
             ORDER BY es.site_id ASC{$lockSuffix}"
        );
        $claimStmt->execute($sortedSiteIds);

        $claimsBySite = [];
        foreach ($claimStmt->fetchAll(PDO::FETCH_ASSOC) as $c) {
            $claimsBySite[(int)$c['site_id']] = $c;
        }

        $result = [];
        foreach ($sites as $s) {
            $sid = (int)$s['id'];
            $claim = $claimsBySite[$sid] ?? null;
            $result[] = [
                'id' => $sid,
                'code' => (string)$s['code'],
                'name' => (string)$s['name'],
                'status' => (string)$s['status'],
                'team_id' => $s['team_id'] !== null ? (int)$s['team_id'] : null,
                'claim_id' => $claim ? (int)$claim['id'] : null,
                'claimed_by_id' => $claim ? (int)$claim['employee_id'] : null,
                'claimed_by_name' => $claim ? (string)$claim['claimant_name'] : null,
                'claimed_by_team_id' => ($claim && $claim['claimant_team_id'] !== null) ? (int)$claim['claimant_team_id'] : null,
            ];
        }

        return $result;
    }

    /**
     * @param array<string, mixed> $filters
     * @return array{where: string, params: list<mixed>}
     */
    private static function buildSiteFilterSql(array $filters): array
    {
        $where = ['1=1'];
        $params = [];

        if (!empty($filters['search'])) {
            $like = '%' . strtolower(trim((string)$filters['search'])) . '%';
            $where[] = '(LOWER(s.name) LIKE ? OR LOWER(s.code) LIKE ?)';
            $params[] = $like;
            $params[] = $like;
        }
        if (!empty($filters['state'])) {
            $where[] = 's.state = ?';
            $params[] = trim((string)$filters['state']);
        }
        if (!empty($filters['status'])) {
            $where[] = 's.status = ?';
            $params[] = strtoupper(trim((string)$filters['status']));
        }
        if (!empty($filters['operational_status']) && strtoupper((string)$filters['operational_status']) !== 'ALL') {
            $where[] = 's.operational_status = ?';
            $params[] = trim((string)$filters['operational_status']);
        }
        if (array_key_exists('team_id', $filters) && $filters['team_id'] !== null && $filters['team_id'] !== '') {
            $where[] = 's.team_id = ?';
            $params[] = (int)$filters['team_id'];
        }
        if (!empty($filters['only_free'])) {
            $where[] = 'es.id IS NULL';
        }

        return ['where' => implode(' AND ', $where), 'params' => $params];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function formatSiteRow(
        array $row,
        ?int $actingEmployeeId,
        ?int $actingTeamId,
        bool $canSelfPick
    ): array {
        $claimedById = $row['claimed_by_id'] !== null ? (int)$row['claimed_by_id'] : null;
        $siteTeamId = $row['team_id'] !== null ? (int)$row['team_id'] : null;
        $teamName = $row['team_name'] !== null ? (string)$row['team_name'] : null;

        $isMine = ($actingEmployeeId !== null && $claimedById === $actingEmployeeId);
        $isLocked = false;
        $lockReason = null;

        if ($actingEmployeeId !== null && !$isMine) {
            if ($claimedById !== null) {
                $isLocked = true;
                $lockReason = 'Claimed by ' . ($row['claimed_by_name'] ?? 'another engineer');
            } elseif (!$canSelfPick) {
                $isLocked = true;
                $lockReason = 'Self-pick disabled for your profile';
            } elseif ($siteTeamId !== null && $actingTeamId !== $siteTeamId) {
                $isLocked = true;
                $lockReason = 'Reserved for team ' . ($teamName ?? "#{$siteTeamId}");
            }
        }

        return [
            'id' => (int)$row['id'],
            'name' => (string)$row['name'],
            'code' => (string)$row['code'],
            'address' => $row['address'],
            'state' => $row['state'],
            'city' => $row['city'],
            'operational_status' => (string)($row['operational_status'] ?? 'N/A'),
            'status' => (string)($row['status'] ?? 'ACTIVE'),
            'latitude' => $row['latitude'] !== null ? (float)$row['latitude'] : null,
            'longitude' => $row['longitude'] !== null ? (float)$row['longitude'] : null,
            'geofence_radius' => $row['geofence_radius'] !== null ? (int)$row['geofence_radius'] : null,
            'location_status' => (string)($row['location_status'] ?? 'UNVERIFIED'),
            'geocode_confidence' => isset($row['geocode_confidence'])
                ? round((float)$row['geocode_confidence'], 3)
                : null,
            'geocode_status' => (string)($row['geocode_status'] ?? 'NONE'),
            'geocoded_at' => $row['geocoded_at'] ?? null,
            'team_id' => $siteTeamId,
            'team_name' => $teamName,
            'claimed_by_id' => $claimedById,
            'claimed_by_name' => $row['claimed_by_name'] ?? null,
            'claimed_at' => $row['claimed_at'] ?? null,
            'is_claimed_by_me' => $isMine,
            'is_locked_for_me' => $isLocked,
            'lock_reason' => $lockReason,
        ];
    }

    /**
     * Update an employee's effective picking eligibility cleanly using Money conversion compatibility.
     *
     * @param array<string, mixed> $empRow
     * @param list<array<string, mixed>> $sites
     * @return array<string, mixed>
     */
    public function formatEmployeeProfile(array $empRow, array $sites, int $maxActiveSites): array
    {
        return [
            'id' => (int)$empRow['id'],
            'emp_id' => (string)$empRow['emp_id'],
            'name' => (string)$empRow['name'],
            'email' => $empRow['email'],
            'phone' => $empRow['phone'],
            'state' => $empRow['state'],
            'city' => $empRow['city'],
            'role' => (string)($empRow['role'] ?? 'TECHNICIAN'),
            'designation' => $empRow['designation'] ?: null,
            'can_self_pick_sites' => (int)$empRow['can_self_pick_sites'] === 1,
            'max_active_sites' => $maxActiveSites,
            'daily_salary_paise' => PaiseConverter::fromDecimalString((string)$empRow['daily_salary']),
            'status' => (string)$empRow['status'],
            'is_active' => (int)$empRow['is_active'] === 1,
            'joined_on' => $empRow['joined_on'] ?: null,
            'exited_on' => $empRow['exited_on'] ?: null,
            'holiday_state_code' => $empRow['holiday_state_code'] ?: null,
            'bound_device_id' => $empRow['bound_device_id'] ?: null,
            'pending_device_id' => $empRow['pending_device_id'] ?: null,
            'site_id' => $empRow['site_id'] !== null ? (int)$empRow['site_id'] : null,
            'team_id' => $empRow['team_id'] !== null ? (int)$empRow['team_id'] : null,
            'sites' => $sites,
        ];
    }
}
