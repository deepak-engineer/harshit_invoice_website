-- 0010_phase5_expenses_bill_number.sql
-- Add optional bill_number reference to expenses so web and Android expense forms
-- never require receipt image uploads.

SET @has_exp_bill := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expenses' AND COLUMN_NAME = 'bill_number'
);
SET @sql_exp_bill := IF(@has_exp_bill = 0,
    'ALTER TABLE `expenses` ADD COLUMN `bill_number` VARCHAR(64) NULL DEFAULT NULL AFTER `description`',
    'DO 0'
);
PREPARE p5_e1 FROM @sql_exp_bill;
EXECUTE p5_e1;
DEALLOCATE PREPARE p5_e1;
