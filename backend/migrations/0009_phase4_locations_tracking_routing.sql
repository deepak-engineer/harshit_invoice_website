-- 0009_phase4_locations_tracking_routing.sql
-- Phase 4 schema: site geocode metadata/cache/queue, open-shift location telemetry,
-- employee last location upsert table, server route cache, and retention settings.

-- 1. sites geocoding status & confidence metadata
SET @has_site_gconf := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sites' AND COLUMN_NAME = 'geocode_confidence'
);
SET @sql_site_gconf := IF(@has_site_gconf = 0,
    'ALTER TABLE `sites` ADD COLUMN `geocode_confidence` DECIMAL(4,3) NULL DEFAULT NULL AFTER `location_status`',
    'DO 0'
);
PREPARE p4_s1 FROM @sql_site_gconf; EXECUTE p4_s1; DEALLOCATE PREPARE p4_s1;

SET @has_site_gquery := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sites' AND COLUMN_NAME = 'geocode_query'
);
SET @sql_site_gquery := IF(@has_site_gquery = 0,
    'ALTER TABLE `sites` ADD COLUMN `geocode_query` VARCHAR(500) NULL DEFAULT NULL AFTER `geocode_confidence`',
    'DO 0'
);
PREPARE p4_s2 FROM @sql_site_gquery; EXECUTE p4_s2; DEALLOCATE PREPARE p4_s2;

SET @has_site_gstat := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sites' AND COLUMN_NAME = 'geocode_status'
);
SET @sql_site_gstat := IF(@has_site_gstat = 0,
    'ALTER TABLE `sites` ADD COLUMN `geocode_status` ENUM(''NONE'', ''QUEUED'', ''GEOCODED'', ''FAILED'') NOT NULL DEFAULT ''NONE'' AFTER `geocode_query`',
    'DO 0'
);
PREPARE p4_s3 FROM @sql_site_gstat; EXECUTE p4_s3; DEALLOCATE PREPARE p4_s3;

SET @has_site_gat := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sites' AND COLUMN_NAME = 'geocoded_at'
);
SET @sql_site_gat := IF(@has_site_gat = 0,
    'ALTER TABLE `sites` ADD COLUMN `geocoded_at` DATETIME NULL DEFAULT NULL AFTER `geocode_status`',
    'DO 0'
);
PREPARE p4_s4 FROM @sql_site_gat; EXECUTE p4_s4; DEALLOCATE PREPARE p4_s4;

-- 2. Persistent Nominatim query cache
CREATE TABLE IF NOT EXISTS `geocode_cache` (
    `query_hash` CHAR(64) NOT NULL PRIMARY KEY,
    `query_text` VARCHAR(500) NOT NULL,
    `provider` VARCHAR(32) NOT NULL DEFAULT 'nominatim',
    `found` TINYINT(1) NOT NULL DEFAULT 0,
    `lat` DECIMAL(10,8) NULL,
    `lng` DECIMAL(11,8) NULL,
    `display_name` VARCHAR(500) NULL,
    `confidence` DECIMAL(4,3) NOT NULL DEFAULT 0.000,
    `result_class` VARCHAR(64) NULL,
    `result_type` VARCHAR(64) NULL,
    `fetched_at` DATETIME NOT NULL,
    `expires_at` DATETIME NOT NULL,
    INDEX `idx_geocode_cache_expires` (`expires_at`)
);

-- 3. Persistent queue for rate-limited background site geocoding (<= 1 req/s)
CREATE TABLE IF NOT EXISTS `geocode_jobs` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `site_id` INT NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'DONE', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `attempts` INT NOT NULL DEFAULT 0,
    `last_error` VARCHAR(500) NULL,
    `next_run_at` DATETIME NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uniq_geocode_job_site` (`site_id`),
    INDEX `idx_geocode_jobs_due` (`status`, `next_run_at`)
);

-- 4. Time-series GPS pings collected strictly during OPEN attendance shifts
CREATE TABLE IF NOT EXISTS `location_pings` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `employee_id` INT NOT NULL,
    `attendance_id` INT NOT NULL,
    `client_uuid` CHAR(36) NOT NULL,
    `lat` DECIMAL(10,8) NOT NULL,
    `lng` DECIMAL(11,8) NOT NULL,
    `accuracy_m` DECIMAL(10,2) NOT NULL,
    `speed` DECIMAL(10,2) NULL DEFAULT NULL,
    `is_mock` TINYINT(1) NOT NULL DEFAULT 0,
    `captured_at` DATETIME NOT NULL,
    `received_at` DATETIME NOT NULL,
    UNIQUE KEY `uniq_location_ping_client_uuid` (`client_uuid`),
    INDEX `idx_location_pings_emp_cap` (`employee_id`, `captured_at`),
    INDEX `idx_location_pings_att_cap` (`attendance_id`, `captured_at`),
    INDEX `idx_location_pings_received` (`received_at`)
);

-- 5. Single small upsert table for live admin map overview
CREATE TABLE IF NOT EXISTS `employee_last_location` (
    `employee_id` INT NOT NULL PRIMARY KEY,
    `attendance_id` INT NULL,
    `site_id` INT NULL,
    `lat` DECIMAL(10,8) NOT NULL,
    `lng` DECIMAL(11,8) NOT NULL,
    `accuracy_m` DECIMAL(10,2) NOT NULL,
    `speed` DECIMAL(10,2) NULL DEFAULT NULL,
    `is_mock` TINYINT(1) NOT NULL DEFAULT 0,
    `captured_at` DATETIME NOT NULL,
    `received_at` DATETIME NOT NULL,
    `updated_at` DATETIME NOT NULL,
    INDEX `idx_emp_last_loc_captured` (`captured_at`)
);

-- 6. Server-side routing response cache (rounded 4-decimal coordinates, 24h TTL)
CREATE TABLE IF NOT EXISTS `route_cache` (
    `cache_key` CHAR(64) NOT NULL PRIMARY KEY,
    `provider` VARCHAR(32) NOT NULL,
    `distance_m` INT NOT NULL,
    `duration_s` INT NOT NULL,
    `encoded_polyline` MEDIUMTEXT NOT NULL,
    `is_fallback` TINYINT(1) NOT NULL DEFAULT 0,
    `created_at` DATETIME NOT NULL,
    `expires_at` DATETIME NOT NULL,
    INDEX `idx_route_cache_expires` (`expires_at`)
);

-- 7. Location retention setting (default 60 days, configurable via admin API & cron)
INSERT IGNORE INTO `app_settings` (`setting_key`, `setting_value`)
VALUES ('location_retention_days', '60');
