-- 0004_phase1_v1_foundation.sql
-- Phase 1 tables: per-platform admin sessions, mobile device refresh sessions + reuse history,
-- daily OTP send quota, idempotency keys, and runtime app_settings.

CREATE TABLE IF NOT EXISTS `admin_sessions` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `admin_id` INT NOT NULL,
    `platform` ENUM('web', 'mobile') NOT NULL,
    `session_token_hash` CHAR(64) NOT NULL,
    `device_id` VARCHAR(191) NULL,
    `app_version` VARCHAR(32) NULL,
    `last_used_at` DATETIME NULL,
    `expires_at` DATETIME NULL,
    `revoked_at` DATETIME NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uniq_admin_platform` (`admin_id`, `platform`),
    KEY `idx_admin_sessions_token` (`session_token_hash`),
    KEY `idx_admin_sessions_revoked` (`revoked_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `device_sessions` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `principal_type` ENUM('employee', 'admin') NOT NULL,
    `principal_id` INT NOT NULL,
    `platform` ENUM('web', 'mobile') NOT NULL DEFAULT 'mobile',
    `device_id` VARCHAR(191) NOT NULL,
    `app_version` VARCHAR(32) NULL,
    `token_family_id` CHAR(36) NOT NULL,
    `refresh_token_hash` CHAR(64) NOT NULL,
    `refresh_expires_at` DATETIME NOT NULL,
    `last_used_at` DATETIME NULL,
    `revoked_at` DATETIME NULL,
    `revoked_reason` VARCHAR(100) NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uniq_device_refresh_hash` (`refresh_token_hash`),
    KEY `idx_device_principal` (`principal_type`, `principal_id`, `device_id`),
    KEY `idx_device_family` (`token_family_id`),
    KEY `idx_device_revoked` (`revoked_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `refresh_token_history` (
    `token_hash` CHAR(64) NOT NULL PRIMARY KEY,
    `session_id` BIGINT UNSIGNED NOT NULL,
    `used_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_refresh_history_session` (`session_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `otp_daily_quota` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `email_hash` CHAR(64) NOT NULL,
    `ist_date` DATE NOT NULL,
    `send_count` INT UNSIGNED NOT NULL DEFAULT 0,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uniq_otp_daily_quota` (`email_hash`, `ist_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `idempotency_keys` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `actor_key` VARCHAR(128) NOT NULL,
    `method` VARCHAR(10) NOT NULL,
    `route_path` VARCHAR(255) NOT NULL,
    `idempotency_key` VARCHAR(128) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `response_status` SMALLINT UNSIGNED NULL,
    `response_body` LONGTEXT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `expires_at` DATETIME NOT NULL,
    UNIQUE KEY `uniq_idempotency_actor_route` (`actor_key`, `method`, `route_path`, `idempotency_key`),
    KEY `idx_idempotency_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_settings` (
    `setting_key` VARCHAR(100) NOT NULL PRIMARY KEY,
    `setting_value` VARCHAR(500) NOT NULL,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `app_settings` (`setting_key`, `setting_value`) VALUES
    ('min_app_version', '1.0.0'),
    ('maintenance', 'false'),
    ('maintenance_message', '');
