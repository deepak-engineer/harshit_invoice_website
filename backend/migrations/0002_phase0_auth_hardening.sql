-- 0002_phase0_auth_hardening.sql
-- Backward-compatible auth hardening: add must_change_password, rate limit table, scrub plaintext data, lock non-hash credentials.

SET @has_mcp := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'must_change_password'
);
SET @sql_mcp := IF(@has_mcp = 0,
    'ALTER TABLE `admin_users` ADD COLUMN `must_change_password` TINYINT(1) NOT NULL DEFAULT 0 AFTER `is_active`',
    'SELECT 1'
);
PREPARE stmt_mcp FROM @sql_mcp;
EXECUTE stmt_mcp;
DEALLOCATE PREPARE stmt_mcp;

SET @has_pwd_upd := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'password_updated_at'
);
SET @sql_pwd_upd := IF(@has_pwd_upd = 0,
    'ALTER TABLE `admin_users` ADD COLUMN `password_updated_at` DATETIME NULL AFTER `must_change_password`',
    'SELECT 1'
);
PREPARE stmt_pwd_upd FROM @sql_pwd_upd;
EXECUTE stmt_pwd_upd;
DEALLOCATE PREPARE stmt_pwd_upd;

SET @has_sa := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'is_super_admin'
);
SET @sql_sa := IF(@has_sa = 0,
    'ALTER TABLE `admin_users` ADD COLUMN `is_super_admin` TINYINT(1) DEFAULT 0',
    'SELECT 1'
);
PREPARE stmt_sa FROM @sql_sa;
EXECUTE stmt_sa;
DEALLOCATE PREPARE stmt_sa;

SET @has_act := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'is_active'
);
SET @sql_act := IF(@has_act = 0,
    'ALTER TABLE `admin_users` ADD COLUMN `is_active` BOOLEAN DEFAULT 1',
    'SELECT 1'
);
PREPARE stmt_act FROM @sql_act;
EXECUTE stmt_act;
DEALLOCATE PREPARE stmt_act;

SET @has_st := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'session_token'
);
SET @sql_st := IF(@has_st = 0,
    'ALTER TABLE `admin_users` ADD COLUMN `session_token` VARCHAR(255) NULL',
    'SELECT 1'
);
PREPARE stmt_st FROM @sql_st;
EXECUTE stmt_st;
DEALLOCATE PREPARE stmt_st;

-- Persistent DB-backed rate limits table for login & OTP protection (per IP + identifier)
CREATE TABLE IF NOT EXISTS `auth_rate_limits` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `scope_key` VARCHAR(191) NOT NULL,
    `attempts` INT UNSIGNED NOT NULL DEFAULT 0,
    `window_started_at` DATETIME NOT NULL,
    `locked_until` DATETIME NULL,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uniq_auth_rate_scope` (`scope_key`),
    KEY `idx_auth_rate_locked` (`locked_until`)
);

-- Scrub existing plaintext passwords on admin_users if legacy column still exists
SET @has_admin_plain := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'plain_password'
);
SET @sql_clean_admin := IF(@has_admin_plain > 0,
    'UPDATE `admin_users` SET `plain_password` = NULL WHERE `plain_password` IS NOT NULL',
    'SELECT 1'
);
PREPARE stmt_clean_admin FROM @sql_clean_admin;
EXECUTE stmt_clean_admin;
DEALLOCATE PREPARE stmt_clean_admin;

-- Scrub existing plaintext passwords on employees if legacy column still exists
SET @has_emp_plain := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'plain_password'
);
SET @sql_clean_emp := IF(@has_emp_plain > 0,
    'UPDATE `employees` SET `plain_password` = NULL WHERE `plain_password` IS NOT NULL',
    'SELECT 1'
);
PREPARE stmt_clean_emp FROM @sql_clean_emp;
EXECUTE stmt_clean_emp;
DEALLOCATE PREPARE stmt_clean_emp;

-- Lock any legacy non-hash password_hash row on admin_users and force reset
UPDATE `admin_users`
SET `password_hash` = '!LOCKED_RESET_REQUIRED!',
    `must_change_password` = 1,
    `session_token` = NULL
WHERE `password_hash` IS NULL
   OR (
       `password_hash` NOT LIKE '$2y$%'
       AND `password_hash` NOT LIKE '$2a$%'
       AND `password_hash` NOT LIKE '$2b$%'
       AND `password_hash` NOT LIKE '$argon2id$%'
       AND `password_hash` NOT LIKE '$argon2i$%'
   );
