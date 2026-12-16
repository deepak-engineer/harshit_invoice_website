-- 0005_drop_admin_single_session_token.sql
-- Migrate active single admin_users.session_token entries into per-platform admin_sessions('web') and drop legacy column.

SET @has_st := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'session_token'
);

SET @sql_copy := IF(@has_st > 0,
    'INSERT INTO `admin_sessions` (`admin_id`, `platform`, `session_token_hash`, `last_used_at`, `expires_at`)
     SELECT `id`, ''web'', SHA2(`session_token`, 256), UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY)
     FROM `admin_users`
     WHERE `session_token` IS NOT NULL AND `session_token` <> ''''
     ON DUPLICATE KEY UPDATE `session_token_hash` = VALUES(`session_token_hash`)',
    'DO 0'
);
PREPARE stmt_copy_st FROM @sql_copy;
EXECUTE stmt_copy_st;
DEALLOCATE PREPARE stmt_copy_st;

SET @sql_drop := IF(@has_st > 0,
    'ALTER TABLE `admin_users` DROP COLUMN `session_token`',
    'DO 0'
);
PREPARE stmt_drop_st FROM @sql_drop;
EXECUTE stmt_drop_st;
DEALLOCATE PREPARE stmt_drop_st;
