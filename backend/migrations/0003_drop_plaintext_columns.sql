-- 0003_drop_plaintext_columns.sql
-- Forward-only cleanup: drop recovered plaintext password columns once Phase 0 backend/web code is deployed.

SET @has_admin_plain := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'plain_password'
);
SET @sql_drop_admin_plain := IF(@has_admin_plain > 0,
    'ALTER TABLE `admin_users` DROP COLUMN `plain_password`',
    'SELECT 1'
);
PREPARE stmt_drop_admin_plain FROM @sql_drop_admin_plain;
EXECUTE stmt_drop_admin_plain;
DEALLOCATE PREPARE stmt_drop_admin_plain;

SET @has_emp_plain := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'plain_password'
);
SET @sql_drop_emp_plain := IF(@has_emp_plain > 0,
    'ALTER TABLE `employees` DROP COLUMN `plain_password`',
    'SELECT 1'
);
PREPARE stmt_drop_emp_plain FROM @sql_drop_emp_plain;
EXECUTE stmt_drop_emp_plain;
DEALLOCATE PREPARE stmt_drop_emp_plain;
