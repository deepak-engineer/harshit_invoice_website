<?php

declare(strict_types=1);

namespace Tests\Support;

use PDO;

final class TestV1Database
{
    public static function createSqliteSchema(): PDO
    {
        $pdo = new PDO('sqlite::memory:');
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);

        $stmts = [
            'CREATE TABLE admin_users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username VARCHAR(100) NOT NULL UNIQUE,
                password_hash VARCHAR(255) NOT NULL,
                is_super_admin INTEGER DEFAULT 0,
                is_active INTEGER DEFAULT 1,
                must_change_password INTEGER NOT NULL DEFAULT 0,
                password_updated_at DATETIME NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE admin_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                admin_id INTEGER NOT NULL,
                platform VARCHAR(16) NOT NULL,
                session_token_hash CHAR(64) NOT NULL,
                device_id VARCHAR(191) NULL,
                app_version VARCHAR(32) NULL,
                last_used_at DATETIME NULL,
                expires_at DATETIME NULL,
                revoked_at DATETIME NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(admin_id, platform)
            )',
            'CREATE TABLE device_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                principal_type VARCHAR(16) NOT NULL,
                principal_id INTEGER NOT NULL,
                platform VARCHAR(16) NOT NULL DEFAULT \'mobile\',
                device_id VARCHAR(191) NOT NULL,
                app_version VARCHAR(32) NULL,
                token_family_id CHAR(36) NOT NULL,
                refresh_token_hash CHAR(64) NOT NULL UNIQUE,
                refresh_expires_at DATETIME NOT NULL,
                last_used_at DATETIME NULL,
                revoked_at DATETIME NULL,
                revoked_reason VARCHAR(100) NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE refresh_token_history (
                token_hash CHAR(64) NOT NULL PRIMARY KEY,
                session_id INTEGER NOT NULL,
                used_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE otp_daily_quota (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email_hash CHAR(64) NOT NULL,
                ist_date DATE NOT NULL,
                send_count INTEGER NOT NULL DEFAULT 0,
                updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(email_hash, ist_date)
            )',
            'CREATE TABLE auth_rate_limits (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scope_key VARCHAR(191) NOT NULL UNIQUE,
                attempts INTEGER NOT NULL DEFAULT 0,
                window_started_at DATETIME NOT NULL,
                locked_until DATETIME NULL,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE idempotency_keys (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                actor_key VARCHAR(128) NOT NULL,
                method VARCHAR(10) NOT NULL,
                route_path VARCHAR(255) NOT NULL,
                idempotency_key VARCHAR(128) NOT NULL,
                request_hash CHAR(64) NOT NULL,
                response_status INTEGER NULL,
                response_body TEXT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                expires_at DATETIME NOT NULL,
                UNIQUE(actor_key, method, route_path, idempotency_key)
            )',
            'CREATE TABLE app_settings (
                setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
                setting_value VARCHAR(500) NOT NULL,
                updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )',
            "INSERT INTO app_settings (setting_key, setting_value) VALUES
                ('min_app_version', '1.0.0'),
                ('maintenance', 'false'),
                ('maintenance_message', ''),
                ('max_active_sites_per_employee', '0'),
                ('location_retention_days', '60')",
            'CREATE TABLE teams (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name VARCHAR(255) NOT NULL UNIQUE,
                lead_employee_id INTEGER NULL,
                site_id INTEGER NULL,
                state VARCHAR(100) NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE sites (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name VARCHAR(255) NOT NULL,
                code VARCHAR(50) NOT NULL UNIQUE,
                address TEXT,
                operational_status VARCHAR(50) DEFAULT \'N/A\',
                status VARCHAR(20) DEFAULT \'ACTIVE\',
                latitude DECIMAL(10,8) NULL,
                longitude DECIMAL(11,8) NULL,
                geofence_radius INTEGER DEFAULT 150,
                location_status VARCHAR(20) NOT NULL DEFAULT \'UNVERIFIED\',
                geocode_confidence DECIMAL(4,3) NULL,
                geocode_query VARCHAR(500) NULL,
                geocode_status VARCHAR(20) NOT NULL DEFAULT \'NONE\',
                geocoded_at DATETIME NULL,
                team_id INTEGER NULL,
                state VARCHAR(100) NULL,
                city VARCHAR(100) NULL
            )',
            'CREATE TABLE geocode_cache (
                query_hash CHAR(64) NOT NULL PRIMARY KEY,
                query_text VARCHAR(500) NOT NULL,
                provider VARCHAR(32) NOT NULL DEFAULT \'nominatim\',
                found INTEGER NOT NULL DEFAULT 0,
                lat DECIMAL(10,8) NULL,
                lng DECIMAL(11,8) NULL,
                display_name VARCHAR(500) NULL,
                confidence DECIMAL(4,3) NOT NULL DEFAULT 0.000,
                result_class VARCHAR(64) NULL,
                result_type VARCHAR(64) NULL,
                fetched_at DATETIME NOT NULL,
                expires_at DATETIME NOT NULL
            )',
            'CREATE TABLE geocode_jobs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                site_id INTEGER NOT NULL UNIQUE,
                status VARCHAR(20) NOT NULL DEFAULT \'PENDING\',
                attempts INTEGER NOT NULL DEFAULT 0,
                last_error VARCHAR(500) NULL,
                next_run_at DATETIME NOT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE location_pings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                attendance_id INTEGER NOT NULL,
                client_uuid CHAR(36) NOT NULL UNIQUE,
                lat DECIMAL(10,8) NOT NULL,
                lng DECIMAL(11,8) NOT NULL,
                accuracy_m DECIMAL(10,2) NOT NULL,
                speed DECIMAL(10,2) NULL,
                is_mock INTEGER NOT NULL DEFAULT 0,
                captured_at DATETIME NOT NULL,
                received_at DATETIME NOT NULL
            )',
            'CREATE TABLE employee_last_location (
                employee_id INTEGER NOT NULL PRIMARY KEY,
                attendance_id INTEGER NULL,
                site_id INTEGER NULL,
                lat DECIMAL(10,8) NOT NULL,
                lng DECIMAL(11,8) NOT NULL,
                accuracy_m DECIMAL(10,2) NOT NULL,
                speed DECIMAL(10,2) NULL,
                is_mock INTEGER NOT NULL DEFAULT 0,
                captured_at DATETIME NOT NULL,
                received_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            )',
            'CREATE TABLE route_cache (
                cache_key CHAR(64) NOT NULL PRIMARY KEY,
                provider VARCHAR(32) NOT NULL,
                distance_m INTEGER NOT NULL,
                duration_s INTEGER NOT NULL,
                encoded_polyline TEXT NOT NULL,
                is_fallback INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL,
                expires_at DATETIME NOT NULL
            )',
            'CREATE TABLE employees (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                emp_id VARCHAR(50) NOT NULL UNIQUE,
                name VARCHAR(255) NOT NULL,
                phone VARCHAR(20) NULL,
                email VARCHAR(255) NULL UNIQUE,
                email_verified INTEGER DEFAULT 0,
                daily_salary DECIMAL(10,2) DEFAULT 0.00,
                site_id INTEGER NULL,
                team_id INTEGER NULL,
                role VARCHAR(32) DEFAULT \'TECHNICIAN\',
                designation VARCHAR(100) NULL,
                can_self_pick_sites INTEGER NOT NULL DEFAULT 1,
                city VARCHAR(100) NULL,
                state VARCHAR(100) NULL,
                status VARCHAR(20) DEFAULT \'ACTIVE\',
                is_active INTEGER DEFAULT 1,
                joined_on DATE NULL,
                exited_on DATE NULL,
                holiday_state_code VARCHAR(100) NULL,
                bound_device_id VARCHAR(191) NULL,
                bound_device_at DATETIME NULL,
                pending_device_id VARCHAR(191) NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE employee_sites (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                site_id INTEGER NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                released_at DATETIME NULL,
                active_site_key INTEGER GENERATED ALWAYS AS (CASE WHEN released_at IS NULL THEN site_id ELSE NULL END) VIRTUAL UNIQUE
            )',
            'CREATE TABLE email_verifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                email VARCHAR(255) NULL,
                otp_hash VARCHAR(255) NOT NULL,
                expires_at DATETIME NOT NULL,
                attempts INTEGER DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                verified_at DATETIME NULL
            )',
            'CREATE TABLE attendance (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                site_id INTEGER NULL,
                attendance_date DATE NOT NULL,
                status VARCHAR(32) DEFAULT \'OPEN\',
                client_uuid CHAR(36) NULL UNIQUE,
                captured_at DATETIME NULL,
                gps_accuracy_m DECIMAL(10,2) NULL,
                is_mock_location INTEGER NOT NULL DEFAULT 0,
                device_id VARCHAR(191) NULL,
                app_version VARCHAR(32) NULL,
                source VARCHAR(16) NULL,
                geofence_skipped INTEGER NOT NULL DEFAULT 0,
                review_flags VARCHAR(500) NULL,
                review_reason VARCHAR(500) NULL,
                reviewed_by INTEGER NULL,
                reviewed_at DATETIME NULL,
                check_in_time DATETIME NULL,
                check_in_lat DECIMAL(10,8) NULL,
                check_in_lng DECIMAL(11,8) NULL,
                check_in_acc DECIMAL(10,2) NULL,
                check_in_distance DECIMAL(10,2) NULL,
                check_out_time DATETIME NULL,
                check_out_lat DECIMAL(10,8) NULL,
                check_out_lng DECIMAL(11,8) NULL,
                check_out_acc DECIMAL(10,2) NULL,
                check_out_distance DECIMAL(10,2) NULL,
                geofence_radius INTEGER NULL,
                working_minutes INTEGER DEFAULT 0,
                daily_salary_snapshot DECIMAL(10,2) DEFAULT 0.00,
                earned_salary DECIMAL(10,2) DEFAULT 0.00
            )',
            'CREATE TABLE employee_salary_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                daily_paise INTEGER NOT NULL,
                effective_from DATE NOT NULL,
                created_by INTEGER NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(employee_id, effective_from)
            )',
            'CREATE TABLE holidays (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                state_code VARCHAR(100) NOT NULL,
                holiday_date DATE NOT NULL,
                name VARCHAR(255) NOT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(state_code, holiday_date)
            )',
            'CREATE TABLE payroll_settings (
                id INTEGER PRIMARY KEY,
                half_day_rule VARCHAR(20) NOT NULL DEFAULT \'FLAT_PAISE\',
                half_day_flat_paise INTEGER NOT NULL DEFAULT 30000,
                half_day_factor_bp INTEGER NOT NULL DEFAULT 5000,
                weekly_off_paid INTEGER NOT NULL DEFAULT 0,
                holiday_paid INTEGER NOT NULL DEFAULT 1,
                updated_by INTEGER NULL,
                updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )',
            "INSERT INTO payroll_settings (id, half_day_rule, half_day_flat_paise, half_day_factor_bp, weekly_off_paid, holiday_paid)
             VALUES (1, 'FLAT_PAISE', 30000, 5000, 0, 1)",
            'CREATE TABLE payroll_adjustments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                period CHAR(7) NOT NULL,
                amount_paise INTEGER NOT NULL,
                reason VARCHAR(500) NOT NULL,
                created_by INTEGER NOT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE payroll_periods (
                year_month CHAR(7) NOT NULL PRIMARY KEY,
                status VARCHAR(16) NOT NULL DEFAULT \'OPEN\',
                locked_at DATETIME NULL,
                locked_by INTEGER NULL,
                unlocked_at DATETIME NULL,
                unlocked_by INTEGER NULL,
                updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE payroll_run_lines (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                year_month CHAR(7) NOT NULL,
                employee_id INTEGER NOT NULL,
                employee_name VARCHAR(255) NOT NULL,
                holiday_state_code VARCHAR(100) NULL,
                present_days INTEGER NOT NULL DEFAULT 0,
                half_days INTEGER NOT NULL DEFAULT 0,
                absent_days INTEGER NOT NULL DEFAULT 0,
                holiday_days INTEGER NOT NULL DEFAULT 0,
                weekly_off_days INTEGER NOT NULL DEFAULT 0,
                pending_review_days INTEGER NOT NULL DEFAULT 0,
                gross_paise INTEGER NOT NULL DEFAULT 0,
                adjustments_paise INTEGER NOT NULL DEFAULT 0,
                net_paise INTEGER NOT NULL DEFAULT 0,
                approved_reimbursements_paise INTEGER NOT NULL DEFAULT 0,
                daily_breakdown_json TEXT NOT NULL,
                rule_version_json TEXT NOT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(year_month, employee_id)
            )',
            'CREATE TABLE expenses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                emp_id INTEGER NOT NULL,
                team_id INTEGER NULL,
                state VARCHAR(100) NULL,
                category VARCHAR(50) NOT NULL,
                amount DECIMAL(10,2) NOT NULL,
                description TEXT,
                bill_number VARCHAR(64) NULL,
                receipt_photo VARCHAR(255) NULL,
                expense_date DATE NOT NULL,
                status VARCHAR(20) DEFAULT \'PENDING\',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE security_forms (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NULL,
                uuid VARCHAR(36) UNIQUE,
                branch_code VARCHAR(100) NOT NULL,
                address TEXT,
                state VARCHAR(100) NULL,
                section_configs TEXT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE security_form_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                form_id INTEGER NOT NULL,
                item_type VARCHAR(32) NOT NULL,
                section_name VARCHAR(100) NULL,
                equipment_id INTEGER NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 0
            )',
            'CREATE TABLE clients (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name VARCHAR(255) NOT NULL
            )',
            'CREATE TABLE invoices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                invoice_no VARCHAR(100) NOT NULL UNIQUE,
                invoice_date DATE NOT NULL,
                vendor_id INTEGER NULL,
                client_id INTEGER NULL,
                site_id VARCHAR(100) NULL,
                total_amount DECIMAL(10,2) DEFAULT 0.00,
                status VARCHAR(20) DEFAULT \'PENDING\',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )',
            'CREATE TABLE audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                admin_id INTEGER NOT NULL,
                action VARCHAR(255) NOT NULL,
                target_type VARCHAR(50) NOT NULL,
                target_id INTEGER NULL,
                old_value TEXT NULL,
                new_value TEXT NULL,
                ip_address VARCHAR(50) NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )',
        ];

        foreach ($stmts as $sql) {
            $pdo->exec($sql);
        }

        return $pdo;
    }
}
