-- 0006_phase2_attendance_payroll.sql
-- Phase 2 schema: Attendance geofence/device/client metadata, site location verification status,
-- employee lifecycle & device binding, salary history, state holidays, payroll settings,
-- adjustments, payroll periods & lock snapshots.

-- 1. sites.location_status (UNVERIFIED | VERIFIED)
SET @has_site_loc := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sites' AND COLUMN_NAME = 'location_status'
);
SET @sql_site_loc := IF(@has_site_loc = 0,
    'ALTER TABLE `sites` ADD COLUMN `location_status` ENUM(''UNVERIFIED'', ''VERIFIED'') NOT NULL DEFAULT ''UNVERIFIED'' AFTER `geofence_radius`',
    'DO 0'
);
PREPARE stmt_site_loc FROM @sql_site_loc;
EXECUTE stmt_site_loc;
DEALLOCATE PREPARE stmt_site_loc;

-- 2. employees: joined_on, exited_on, holiday_state_code, bound_device_id, bound_device_at, pending_device_id
SET @has_emp_join := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'joined_on');
SET @sql_emp_join := IF(@has_emp_join = 0, 'ALTER TABLE `employees` ADD COLUMN `joined_on` DATE NULL AFTER `is_active`', 'DO 0');
PREPARE s1 FROM @sql_emp_join; EXECUTE s1; DEALLOCATE PREPARE s1;

SET @has_emp_exit := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'exited_on');
SET @sql_emp_exit := IF(@has_emp_exit = 0, 'ALTER TABLE `employees` ADD COLUMN `exited_on` DATE NULL AFTER `joined_on`', 'DO 0');
PREPARE s2 FROM @sql_emp_exit; EXECUTE s2; DEALLOCATE PREPARE s2;

SET @has_emp_hstate := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'holiday_state_code');
SET @sql_emp_hstate := IF(@has_emp_hstate = 0, 'ALTER TABLE `employees` ADD COLUMN `holiday_state_code` VARCHAR(100) NULL AFTER `exited_on`', 'DO 0');
PREPARE s3 FROM @sql_emp_hstate; EXECUTE s3; DEALLOCATE PREPARE s3;

SET @has_emp_bdev := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'bound_device_id');
SET @sql_emp_bdev := IF(@has_emp_bdev = 0, 'ALTER TABLE `employees` ADD COLUMN `bound_device_id` VARCHAR(191) NULL AFTER `holiday_state_code`', 'DO 0');
PREPARE s4 FROM @sql_emp_bdev; EXECUTE s4; DEALLOCATE PREPARE s4;

SET @has_emp_bdev_at := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'bound_device_at');
SET @sql_emp_bdev_at := IF(@has_emp_bdev_at = 0, 'ALTER TABLE `employees` ADD COLUMN `bound_device_at` DATETIME NULL AFTER `bound_device_id`', 'DO 0');
PREPARE s5 FROM @sql_emp_bdev_at; EXECUTE s5; DEALLOCATE PREPARE s5;

SET @has_emp_pdev := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'pending_device_id');
SET @sql_emp_pdev := IF(@has_emp_pdev = 0, 'ALTER TABLE `employees` ADD COLUMN `pending_device_id` VARCHAR(191) NULL AFTER `bound_device_at`', 'DO 0');
PREPARE s6 FROM @sql_emp_pdev; EXECUTE s6; DEALLOCATE PREPARE s6;

-- Backfill employee joined_on & holiday_state_code non-destructively
UPDATE `employees`
SET `joined_on` = COALESCE(`joined_on`, DATE(`created_at`), CURRENT_DATE())
WHERE `joined_on` IS NULL;

UPDATE `employees`
SET `holiday_state_code` = COALESCE(NULLIF(`state`, ''), NULLIF(`city`, ''))
WHERE `holiday_state_code` IS NULL AND (NULLIF(`state`, '') IS NOT NULL OR NULLIF(`city`, '') IS NOT NULL);

-- 3. attendance: Phase 2 columns + status enum expansion
ALTER TABLE `attendance`
    MODIFY COLUMN `status` ENUM('OPEN', 'PRESENT', 'HALF_DAY', 'ABSENT', 'PENDING_REVIEW', 'WORKING', 'REJECTED') NOT NULL DEFAULT 'OPEN';

SET @has_att_uuid := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'client_uuid');
SET @sql_att_uuid := IF(@has_att_uuid = 0, 'ALTER TABLE `attendance` ADD COLUMN `client_uuid` CHAR(36) NULL AFTER `status`, ADD UNIQUE KEY `uniq_attendance_client_uuid` (`client_uuid`)', 'DO 0');
PREPARE a1 FROM @sql_att_uuid; EXECUTE a1; DEALLOCATE PREPARE a1;

SET @has_att_cap := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'captured_at');
SET @sql_att_cap := IF(@has_att_cap = 0, 'ALTER TABLE `attendance` ADD COLUMN `captured_at` DATETIME NULL AFTER `client_uuid`', 'DO 0');
PREPARE a2 FROM @sql_att_cap; EXECUTE a2; DEALLOCATE PREPARE a2;

SET @has_att_acc := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'gps_accuracy_m');
SET @sql_att_acc := IF(@has_att_acc = 0, 'ALTER TABLE `attendance` ADD COLUMN `gps_accuracy_m` DECIMAL(10,2) NULL AFTER `captured_at`', 'DO 0');
PREPARE a3 FROM @sql_att_acc; EXECUTE a3; DEALLOCATE PREPARE a3;

SET @has_att_mock := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'is_mock_location');
SET @sql_att_mock := IF(@has_att_mock = 0, 'ALTER TABLE `attendance` ADD COLUMN `is_mock_location` TINYINT(1) NOT NULL DEFAULT 0 AFTER `gps_accuracy_m`', 'DO 0');
PREPARE a4 FROM @sql_att_mock; EXECUTE a4; DEALLOCATE PREPARE a4;

SET @has_att_dev := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'device_id');
SET @sql_att_dev := IF(@has_att_dev = 0, 'ALTER TABLE `attendance` ADD COLUMN `device_id` VARCHAR(191) NULL AFTER `is_mock_location`', 'DO 0');
PREPARE a5 FROM @sql_att_dev; EXECUTE a5; DEALLOCATE PREPARE a5;

SET @has_att_ver := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'app_version');
SET @sql_att_ver := IF(@has_att_ver = 0, 'ALTER TABLE `attendance` ADD COLUMN `app_version` VARCHAR(32) NULL AFTER `device_id`', 'DO 0');
PREPARE a6 FROM @sql_att_ver; EXECUTE a6; DEALLOCATE PREPARE a6;

SET @has_att_src := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'source');
SET @sql_att_src := IF(@has_att_src = 0, 'ALTER TABLE `attendance` ADD COLUMN `source` ENUM(''web'', ''android'') NULL AFTER `app_version`', 'DO 0');
PREPARE a7 FROM @sql_att_src; EXECUTE a7; DEALLOCATE PREPARE a7;

SET @has_att_gskip := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'geofence_skipped');
SET @sql_att_gskip := IF(@has_att_gskip = 0, 'ALTER TABLE `attendance` ADD COLUMN `geofence_skipped` TINYINT(1) NOT NULL DEFAULT 0 AFTER `source`', 'DO 0');
PREPARE a8 FROM @sql_att_gskip; EXECUTE a8; DEALLOCATE PREPARE a8;

SET @has_att_flags := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'review_flags');
SET @sql_att_flags := IF(@has_att_flags = 0, 'ALTER TABLE `attendance` ADD COLUMN `review_flags` VARCHAR(500) NULL AFTER `geofence_skipped`', 'DO 0');
PREPARE a9 FROM @sql_att_flags; EXECUTE a9; DEALLOCATE PREPARE a9;

SET @has_att_rreason := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'review_reason');
SET @sql_att_rreason := IF(@has_att_rreason = 0, 'ALTER TABLE `attendance` ADD COLUMN `review_reason` VARCHAR(500) NULL AFTER `review_flags`', 'DO 0');
PREPARE a10 FROM @sql_att_rreason; EXECUTE a10; DEALLOCATE PREPARE a10;

SET @has_att_rby := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'reviewed_by');
SET @sql_att_rby := IF(@has_att_rby = 0, 'ALTER TABLE `attendance` ADD COLUMN `reviewed_by` INT NULL AFTER `review_reason`', 'DO 0');
PREPARE a11 FROM @sql_att_rby; EXECUTE a11; DEALLOCATE PREPARE a11;

SET @has_att_rat := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'reviewed_at');
SET @sql_att_rat := IF(@has_att_rat = 0, 'ALTER TABLE `attendance` ADD COLUMN `reviewed_at` DATETIME NULL AFTER `reviewed_by`', 'DO 0');
PREPARE a12 FROM @sql_att_rat; EXECUTE a12; DEALLOCATE PREPARE a12;

-- 4. Payroll Tables
CREATE TABLE IF NOT EXISTS `employee_salary_history` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `employee_id` INT NOT NULL,
    `daily_paise` BIGINT UNSIGNED NOT NULL,
    `effective_from` DATE NOT NULL,
    `created_by` INT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uniq_emp_salary_effective` (`employee_id`, `effective_from`),
    KEY `idx_salary_hist_emp_date` (`employee_id`, `effective_from`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed initial salary history row for every existing employee if missing
INSERT IGNORE INTO `employee_salary_history` (`employee_id`, `daily_paise`, `effective_from`)
SELECT
    e.`id`,
    CAST(ROUND(COALESCE(e.`daily_salary`, 0) * 100) AS UNSIGNED),
    COALESCE(e.`joined_on`, DATE(e.`created_at`), CURRENT_DATE())
FROM `employees` e;

CREATE TABLE IF NOT EXISTS `holidays` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `state_code` VARCHAR(100) NOT NULL,
    `holiday_date` DATE NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uniq_holiday_state_date` (`state_code`, `holiday_date`),
    KEY `idx_holidays_date` (`holiday_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payroll_settings` (
    `id` TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    `half_day_rule` ENUM('FLAT_PAISE', 'FACTOR_BP') NOT NULL DEFAULT 'FLAT_PAISE',
    `half_day_flat_paise` BIGINT UNSIGNED NOT NULL DEFAULT 30000,
    `half_day_factor_bp` INT UNSIGNED NOT NULL DEFAULT 5000,
    `weekly_off_paid` TINYINT(1) NOT NULL DEFAULT 0,
    `holiday_paid` TINYINT(1) NOT NULL DEFAULT 1,
    `updated_by` INT NULL,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `payroll_settings`
    (`id`, `half_day_rule`, `half_day_flat_paise`, `half_day_factor_bp`, `weekly_off_paid`, `holiday_paid`)
VALUES
    (1, 'FLAT_PAISE', 30000, 5000, 0, 1);

CREATE TABLE IF NOT EXISTS `payroll_adjustments` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `employee_id` INT NOT NULL,
    `period` CHAR(7) NOT NULL,
    `amount_paise` BIGINT NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `created_by` INT NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_payroll_adj_period_emp` (`period`, `employee_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payroll_periods` (
    `year_month` CHAR(7) NOT NULL PRIMARY KEY,
    `status` ENUM('OPEN', 'LOCKED') NOT NULL DEFAULT 'OPEN',
    `locked_at` DATETIME NULL,
    `locked_by` INT NULL,
    `unlocked_at` DATETIME NULL,
    `unlocked_by` INT NULL,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payroll_run_lines` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `year_month` CHAR(7) NOT NULL,
    `employee_id` INT NOT NULL,
    `employee_name` VARCHAR(255) NOT NULL,
    `holiday_state_code` VARCHAR(100) NULL,
    `present_days` INT UNSIGNED NOT NULL DEFAULT 0,
    `half_days` INT UNSIGNED NOT NULL DEFAULT 0,
    `absent_days` INT UNSIGNED NOT NULL DEFAULT 0,
    `holiday_days` INT UNSIGNED NOT NULL DEFAULT 0,
    `weekly_off_days` INT UNSIGNED NOT NULL DEFAULT 0,
    `pending_review_days` INT UNSIGNED NOT NULL DEFAULT 0,
    `gross_paise` BIGINT NOT NULL DEFAULT 0,
    `adjustments_paise` BIGINT NOT NULL DEFAULT 0,
    `net_paise` BIGINT NOT NULL DEFAULT 0,
    `approved_reimbursements_paise` BIGINT NOT NULL DEFAULT 0,
    `daily_breakdown_json` LONGTEXT NOT NULL,
    `rule_version_json` LONGTEXT NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uniq_run_period_emp` (`year_month`, `employee_id`),
    KEY `idx_run_lines_emp` (`employee_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
