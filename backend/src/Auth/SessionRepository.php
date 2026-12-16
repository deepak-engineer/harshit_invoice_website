<?php

declare(strict_types=1);

namespace App\Auth;

use DateTimeImmutable;
use DateTimeZone;
use PDO;

/**
 * PDO prepared-statement repository for per-platform admin sessions, mobile device sessions,
 * OTP daily quotas, and account/session revocation.
 */
final class SessionRepository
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

    public static function istToday(): string
    {
        return (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m-d');
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findAdminByUsername(string $username): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, username, password_hash, is_super_admin, is_active, COALESCE(must_change_password, 0) AS must_change_password
             FROM admin_users WHERE username = ?'
        );
        $stmt->execute([$username]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findAdminById(int $adminId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, username, password_hash, is_super_admin, is_active, COALESCE(must_change_password, 0) AS must_change_password, created_at
             FROM admin_users WHERE id = ?'
        );
        $stmt->execute([$adminId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findEmployeeByEmail(string $email): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, emp_id, name, email, status, COALESCE(is_active, 1) AS is_active
             FROM employees WHERE LOWER(email) = LOWER(?)'
        );
        $stmt->execute([$email]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findEmployeeById(int $employeeId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, emp_id, name, email, status, COALESCE(is_active, 1) AS is_active
             FROM employees WHERE id = ?'
        );
        $stmt->execute([$employeeId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * Upsert per-platform (1 web + 1 mobile) admin session row and return its session ID.
     */
    public function upsertAdminPlatformSession(
        int $adminId,
        string $platform,
        string $tokenHash,
        ?string $deviceId,
        ?string $appVersion,
        string $expiresAtUtc
    ): int {
        $now = self::utcNow();
        $driver = (string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);

        if ($driver === 'sqlite') {
            $sql = 'INSERT INTO admin_sessions (admin_id, platform, session_token_hash, device_id, app_version, last_used_at, expires_at, revoked_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
                    ON CONFLICT(admin_id, platform) DO UPDATE SET
                        session_token_hash = excluded.session_token_hash,
                        device_id = excluded.device_id,
                        app_version = excluded.app_version,
                        last_used_at = excluded.last_used_at,
                        expires_at = excluded.expires_at,
                        revoked_at = NULL';
        } else {
            $sql = 'INSERT INTO admin_sessions (admin_id, platform, session_token_hash, device_id, app_version, last_used_at, expires_at, revoked_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
                    ON DUPLICATE KEY UPDATE
                        session_token_hash = VALUES(session_token_hash),
                        device_id = VALUES(device_id),
                        app_version = VALUES(app_version),
                        last_used_at = VALUES(last_used_at),
                        expires_at = VALUES(expires_at),
                        revoked_at = NULL';
        }

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute([$adminId, $platform, $tokenHash, $deviceId, $appVersion, $now, $expiresAtUtc]);

        $sel = $this->pdo->prepare('SELECT id FROM admin_sessions WHERE admin_id = ? AND platform = ?');
        $sel->execute([$adminId, $platform]);
        return (int)$sel->fetchColumn();
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findActiveAdminSession(int $adminId, string $platform): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, admin_id, platform, session_token_hash, device_id, last_used_at, expires_at, revoked_at
             FROM admin_sessions
             WHERE admin_id = ? AND platform = ? AND revoked_at IS NULL'
        );
        $stmt->execute([$adminId, $platform]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return null;
        }
        if ($row['expires_at'] !== null && (string)$row['expires_at'] <= self::utcNow()) {
            return null;
        }
        return $row;
    }

    public function revokeAdminPlatformSession(int $adminId, string $platform): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE admin_sessions SET revoked_at = ? WHERE admin_id = ? AND platform = ? AND revoked_at IS NULL'
        );
        $stmt->execute([self::utcNow(), $adminId, $platform]);
    }

    public function revokeAllAdminSessions(int $adminId, string $reason = 'ADMIN_REVOKED'): void
    {
        $now = self::utcNow();
        $this->pdo->prepare('UPDATE admin_sessions SET revoked_at = ? WHERE admin_id = ? AND revoked_at IS NULL')
            ->execute([$now, $adminId]);
        $this->pdo->prepare("UPDATE device_sessions SET revoked_at = ?, revoked_reason = ? WHERE principal_type = 'admin' AND principal_id = ? AND revoked_at IS NULL")
            ->execute([$now, $reason, $adminId]);
    }

    public function revokeAllEmployeeSessions(int $employeeId, string $reason = 'EMPLOYEE_BLOCKED'): void
    {
        $stmt = $this->pdo->prepare(
            "UPDATE device_sessions SET revoked_at = ?, revoked_reason = ? WHERE principal_type = 'employee' AND principal_id = ? AND revoked_at IS NULL"
        );
        $stmt->execute([self::utcNow(), $reason, $employeeId]);
    }

    public function createDeviceSession(
        string $principalType,
        int $principalId,
        string $platform,
        string $deviceId,
        ?string $appVersion,
        string $tokenFamilyId,
        string $refreshTokenHash,
        string $refreshExpiresAtUtc
    ): int {
        $now = self::utcNow();
        // If creating a mobile admin session, ensure at most 1 active mobile session row per admin
        if ($principalType === 'admin' && $platform === 'mobile') {
            $this->pdo->prepare(
                "UPDATE device_sessions SET revoked_at = ?, revoked_reason = 'REPLACED_BY_NEW_MOBILE_LOGIN'
                 WHERE principal_type = 'admin' AND principal_id = ? AND platform = 'mobile' AND revoked_at IS NULL"
            )->execute([$now, $principalId]);
        }

        $stmt = $this->pdo->prepare(
            'INSERT INTO device_sessions
             (principal_type, principal_id, platform, device_id, app_version, token_family_id, refresh_token_hash, refresh_expires_at, last_used_at, revoked_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)'
        );
        $stmt->execute([
            $principalType,
            $principalId,
            $platform,
            $deviceId,
            $appVersion,
            $tokenFamilyId,
            $refreshTokenHash,
            $refreshExpiresAtUtc,
            $now,
            $now,
        ]);

        return (int)$this->pdo->lastInsertId();
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findDeviceSessionById(int $sessionId): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM device_sessions WHERE id = ?');
        $stmt->execute([$sessionId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findDeviceSessionByRefreshHash(string $refreshTokenHash): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM device_sessions WHERE refresh_token_hash = ?');
        $stmt->execute([$refreshTokenHash]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findUsedRefreshHistory(string $refreshTokenHash): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT h.token_hash, h.session_id, ds.principal_type, ds.principal_id, ds.device_id
             FROM refresh_token_history h
             JOIN device_sessions ds ON ds.id = h.session_id
             WHERE h.token_hash = ?'
        );
        $stmt->execute([$refreshTokenHash]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function rotateDeviceRefreshToken(
        int $sessionId,
        string $oldRefreshHash,
        string $newRefreshHash,
        string $newExpiresAtUtc,
        ?string $appVersion
    ): void {
        $now = self::utcNow();
        $this->pdo->prepare(
            'INSERT INTO refresh_token_history (token_hash, session_id, used_at) VALUES (?, ?, ?)'
        )->execute([$oldRefreshHash, $sessionId, $now]);

        $this->pdo->prepare(
            'UPDATE device_sessions
             SET refresh_token_hash = ?, refresh_expires_at = ?, last_used_at = ?, app_version = COALESCE(?, app_version)
             WHERE id = ? AND revoked_at IS NULL'
        )->execute([$newRefreshHash, $newExpiresAtUtc, $now, $appVersion, $sessionId]);
    }

    public function revokeDeviceSessionsForDevice(string $principalType, int $principalId, string $deviceId, string $reason): void
    {
        $this->pdo->prepare(
            'UPDATE device_sessions SET revoked_at = ?, revoked_reason = ?
             WHERE principal_type = ? AND principal_id = ? AND device_id = ? AND revoked_at IS NULL'
        )->execute([self::utcNow(), $reason, $principalType, $principalId, $deviceId]);

        if ($principalType === 'admin') {
            $this->pdo->prepare("UPDATE admin_sessions SET revoked_at = ? WHERE admin_id = ? AND platform = 'mobile' AND revoked_at IS NULL")
                ->execute([self::utcNow(), $principalId]);
        }
    }

    public function revokeDeviceSessionById(int $sessionId, string $reason = 'LOGOUT'): void
    {
        $this->pdo->prepare(
            'UPDATE device_sessions SET revoked_at = ?, revoked_reason = ? WHERE id = ? AND revoked_at IS NULL'
        )->execute([self::utcNow(), $reason, $sessionId]);
    }

    public function touchDeviceSession(int $sessionId): void
    {
        $this->pdo->prepare('UPDATE device_sessions SET last_used_at = ? WHERE id = ?')
            ->execute([self::utcNow(), $sessionId]);
    }

    public function touchAdminSession(int $adminId, string $platform): void
    {
        $this->pdo->prepare('UPDATE admin_sessions SET last_used_at = ? WHERE admin_id = ? AND platform = ?')
            ->execute([self::utcNow(), $adminId, $platform]);
    }

    /**
     * Check and increment IST daily OTP count atomically; returns false if quota exceeded.
     */
    public function checkAndIncrementDailyOtpQuota(string $email, int $dailyCap, ?string $istDateOverride = null): bool
    {
        $emailHash = hash('sha256', strtolower(trim($email)));
        $istDate = $istDateOverride ?? self::istToday();
        $now = self::utcNow();

        $sel = $this->pdo->prepare('SELECT id, send_count FROM otp_daily_quota WHERE email_hash = ? AND ist_date = ?');
        $sel->execute([$emailHash, $istDate]);
        $row = $sel->fetch(PDO::FETCH_ASSOC);

        if (!$row) {
            if ($dailyCap <= 0) {
                return false;
            }
            $this->pdo->prepare(
                'INSERT INTO otp_daily_quota (email_hash, ist_date, send_count, updated_at) VALUES (?, ?, 1, ?)'
            )->execute([$emailHash, $istDate, $now]);
            return true;
        }

        if ((int)$row['send_count'] >= $dailyCap) {
            return false;
        }

        $this->pdo->prepare('UPDATE otp_daily_quota SET send_count = send_count + 1, updated_at = ? WHERE id = ?')
            ->execute([$now, $row['id']]);
        return true;
    }

    public function recordAuditLog(
        int $actorAdminId,
        string $action,
        string $targetType,
        ?int $targetId,
        ?string $oldValue = null,
        ?string $newValue = null,
        ?string $ipAddress = null
    ): void {
        $stmt = $this->pdo->prepare(
            'INSERT INTO audit_logs (admin_id, action, target_type, target_id, old_value, new_value, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([$actorAdminId, $action, $targetType, $targetId, $oldValue, $newValue, $ipAddress]);
    }

    /**
     * Bind mobile device on first login; flag subsequent device changes as pending admin approval.
     */
    public function recordEmployeeLoginDevice(int $employeeId, string $deviceId): void
    {
        $stmt = $this->pdo->prepare('SELECT bound_device_id FROM employees WHERE id = ?');
        $stmt->execute([$employeeId]);
        $bound = $stmt->fetchColumn();

        if ($bound === false || $bound === null || trim((string)$bound) === '') {
            $upd = $this->pdo->prepare(
                'UPDATE employees SET bound_device_id = ?, bound_device_at = ?, pending_device_id = NULL WHERE id = ?'
            );
            $upd->execute([$deviceId, self::utcNow(), $employeeId]);
            return;
        }

        if (!hash_equals((string)$bound, $deviceId)) {
            $upd = $this->pdo->prepare('UPDATE employees SET pending_device_id = ? WHERE id = ?');
            $upd->execute([$deviceId, $employeeId]);
        }
    }
}
