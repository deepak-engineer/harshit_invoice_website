-- 0008_phase3_sites_teams.sql
-- Phase 3 schema: employee designation & self-pick eligibility, teams lead & site pool reservation,
-- race-safe site claiming via released_at + generated unique active_site_key, and max active site cap.

-- 1. employees.designation, can_self_pick_sites, idx_employees_team_id
SET @has_emp_desig := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'designation'
);
SET @sql_emp_desig := IF(@has_emp_desig = 0,
    'ALTER TABLE `employees` ADD COLUMN `designation` VARCHAR(100) NULL DEFAULT NULL AFTER `role`',
    'DO 0'
);
PREPARE p3_e1 FROM @sql_emp_desig; EXECUTE p3_e1; DEALLOCATE PREPARE p3_e1;

SET @has_emp_pick := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'can_self_pick_sites'
);
SET @sql_emp_pick := IF(@has_emp_pick = 0,
    'ALTER TABLE `employees` ADD COLUMN `can_self_pick_sites` TINYINT(1) NOT NULL DEFAULT 1 AFTER `designation`',
    'DO 0'
);
PREPARE p3_e2 FROM @sql_emp_pick; EXECUTE p3_e2; DEALLOCATE PREPARE p3_e2;

SET @has_emp_team_idx := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND INDEX_NAME = 'idx_employees_team_id'
);
SET @sql_emp_team_idx := IF(@has_emp_team_idx = 0,
    'ALTER TABLE `employees` ADD INDEX `idx_employees_team_id` (`team_id`)',
    'DO 0'
);
PREPARE p3_e3 FROM @sql_emp_team_idx; EXECUTE p3_e3; DEALLOCATE PREPARE p3_e3;

-- 2. teams.lead_employee_id
SET @has_team_lead := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'teams' AND COLUMN_NAME = 'lead_employee_id'
);
SET @sql_team_lead := IF(@has_team_lead = 0,
    'ALTER TABLE `teams` ADD COLUMN `lead_employee_id` INT NULL DEFAULT NULL AFTER `name`',
    'DO 0'
);
PREPARE p3_t1 FROM @sql_team_lead; EXECUTE p3_t1; DEALLOCATE PREPARE p3_t1;

SET @has_team_lead_idx := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'teams' AND INDEX_NAME = 'idx_teams_lead_emp'
);
SET @sql_team_lead_idx := IF(@has_team_lead_idx = 0,
    'ALTER TABLE `teams` ADD INDEX `idx_teams_lead_emp` (`lead_employee_id`)',
    'DO 0'
);
PREPARE p3_t2 FROM @sql_team_lead_idx; EXECUTE p3_t2; DEALLOCATE PREPARE p3_t2;

-- 3. sites.team_id (nullable reserved pool for team self-picking)
SET @has_site_team := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sites' AND COLUMN_NAME = 'team_id'
);
SET @sql_site_team := IF(@has_site_team = 0,
    'ALTER TABLE `sites` ADD COLUMN `team_id` INT NULL DEFAULT NULL AFTER `location_status`',
    'DO 0'
);
PREPARE p3_s1 FROM @sql_site_team; EXECUTE p3_s1; DEALLOCATE PREPARE p3_s1;

SET @has_site_team_idx := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sites' AND INDEX_NAME = 'idx_sites_team_id'
);
SET @sql_site_team_idx := IF(@has_site_team_idx = 0,
    'ALTER TABLE `sites` ADD INDEX `idx_sites_team_id` (`team_id`)',
    'DO 0'
);
PREPARE p3_s2 FROM @sql_site_team_idx; EXECUTE p3_s2; DEALLOCATE PREPARE p3_s2;

-- 4. employee_sites: replace static (employee_id, site_id) unique constraint with
--    released_at + generated active_site_key UNIQUE index so claims are race-safe and release preserves history.
SET @has_old_es_uniq := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employee_sites' AND INDEX_NAME = 'unique_emp_site'
);
SET @sql_drop_es_uniq := IF(@has_old_es_uniq > 0,
    'ALTER TABLE `employee_sites` DROP INDEX `unique_emp_site`',
    'DO 0'
);
PREPARE p3_es0 FROM @sql_drop_es_uniq; EXECUTE p3_es0; DEALLOCATE PREPARE p3_es0;

SET @has_es_rel := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employee_sites' AND COLUMN_NAME = 'released_at'
);
SET @sql_es_rel := IF(@has_es_rel = 0,
    'ALTER TABLE `employee_sites` ADD COLUMN `released_at` DATETIME NULL DEFAULT NULL AFTER `created_at`',
    'DO 0'
);
PREPARE p3_es1 FROM @sql_es_rel; EXECUTE p3_es1; DEALLOCATE PREPARE p3_es1;

SET @has_es_key := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employee_sites' AND COLUMN_NAME = 'active_site_key'
);
SET @sql_es_key := IF(@has_es_key = 0,
    'ALTER TABLE `employee_sites` ADD COLUMN `active_site_key` INT GENERATED ALWAYS AS (IF(`released_at` IS NULL, `site_id`, NULL)) STORED AFTER `released_at`',
    'DO 0'
);
PREPARE p3_es2 FROM @sql_es_key; EXECUTE p3_es2; DEALLOCATE PREPARE p3_es2;

SET @has_es_uniq := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employee_sites' AND INDEX_NAME = 'uniq_active_site_key'
);
SET @sql_es_uniq := IF(@has_es_uniq = 0,
    'ALTER TABLE `employee_sites` ADD UNIQUE KEY `uniq_active_site_key` (`active_site_key`)',
    'DO 0'
);
PREPARE p3_es3 FROM @sql_es_uniq; EXECUTE p3_es3; DEALLOCATE PREPARE p3_es3;

SET @has_es_emp_idx := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employee_sites' AND INDEX_NAME = 'idx_emp_sites_emp_released'
);
SET @sql_es_emp_idx := IF(@has_es_emp_idx = 0,
    'ALTER TABLE `employee_sites` ADD INDEX `idx_emp_sites_emp_released` (`employee_id`, `released_at`)',
    'DO 0'
);
PREPARE p3_es4 FROM @sql_es_emp_idx; EXECUTE p3_es4; DEALLOCATE PREPARE p3_es4;

-- 5. app_settings: max_active_sites_per_employee (0 = unlimited)
INSERT IGNORE INTO `app_settings` (`setting_key`, `setting_value`)
VALUES ('max_active_sites_per_employee', '0');
