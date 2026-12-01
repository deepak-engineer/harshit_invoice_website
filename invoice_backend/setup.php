<?php
// c:\xampp\htdocs\harshit_invoice_website\invoice_backend\setup.php

require_once __DIR__ . '/api/db.php';

echo "<h1>Database Setup</h1>";
echo "Connected to database `" . htmlspecialchars($db) . "` successfully.<br>";

// Define Tables
$tables = [
    "admin_users" => "CREATE TABLE IF NOT EXISTS `admin_users` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `username` VARCHAR(100) NOT NULL UNIQUE,
        `password_hash` VARCHAR(255) NOT NULL,
        `plain_password` VARCHAR(255) NULL,
        `is_super_admin` TINYINT(1) DEFAULT 0,
        `is_active` BOOLEAN DEFAULT 1,
        `session_token` VARCHAR(255) NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )",
    "vendors" => "CREATE TABLE IF NOT EXISTS `vendors` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `name` VARCHAR(255),
        `address` TEXT,
        `email` VARCHAR(100),
        `pan_no` VARCHAR(50),
        `bank_holder_name` VARCHAR(255),
        `bank_name` VARCHAR(255),
        `account_no` VARCHAR(100),
        `ifsc_code` VARCHAR(50),
        `bank_address` TEXT,
        `signature_image` LONGTEXT
    )",
    "clients" => "CREATE TABLE IF NOT EXISTS `clients` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `name` VARCHAR(255) NOT NULL,
        `address` TEXT
    )",
    "invoices" => "CREATE TABLE IF NOT EXISTS `invoices` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `invoice_no` VARCHAR(100) NOT NULL UNIQUE,
        `invoice_date` DATE,
        `payment_terms` VARCHAR(255),
        `vendor_id` INT,
        `client_id` INT,
        `project_site_details` TEXT,
        `client_project` VARCHAR(255),
        `site_id` VARCHAR(100),
        `location` VARCHAR(255),
        `amount_in_words` TEXT,
        `total_amount` DECIMAL(12,2),
        `status` ENUM('PENDING', 'ONGOING', 'COMPLETED', 'DRAFT') DEFAULT 'PENDING',
        `terms_conditions` LONGTEXT,
        `signature_image` LONGTEXT,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )",
    "invoice_items" => "CREATE TABLE IF NOT EXISTS `invoice_items` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `invoice_id` INT NOT NULL,
        `sr_no` INT,
        `project_site_details` TEXT,
        `client_project` VARCHAR(255),
        `site_id` VARCHAR(100),
        `location` VARCHAR(255),
        `description` TEXT,
        `qty` DECIMAL(10,2),
        `rate` DECIMAL(12,2),
        `amount` DECIMAL(12,2),
        FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
    )",
    "sites" => "CREATE TABLE IF NOT EXISTS `sites` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `name` VARCHAR(255) NOT NULL,
        `code` VARCHAR(50) NOT NULL UNIQUE,
        `address` TEXT,
        `operational_status` VARCHAR(50) DEFAULT 'N/A',
        `requirements_note` TEXT,
        `status` ENUM('ACTIVE', 'INACTIVE') DEFAULT 'ACTIVE',
        `latitude` DECIMAL(10,8) DEFAULT NULL,
        `longitude` DECIMAL(11,8) DEFAULT NULL,
        `geofence_radius` INT DEFAULT 100,
        `state` VARCHAR(100) DEFAULT NULL,
        `city` VARCHAR(100) DEFAULT NULL,
        `location` VARCHAR(255) DEFAULT NULL,
        `dsc_panel_info` TEXT DEFAULT NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )",
    "teams" => "CREATE TABLE IF NOT EXISTS `teams` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `name` VARCHAR(255) NOT NULL UNIQUE,
        `site_id` INT DEFAULT NULL,
        `state` VARCHAR(100) DEFAULT NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )",
    "employees" => "CREATE TABLE IF NOT EXISTS `employees` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `emp_id` VARCHAR(50) NOT NULL UNIQUE,
        `name` VARCHAR(255) NOT NULL,
        `phone` VARCHAR(20) DEFAULT NULL,
        `email` VARCHAR(255) DEFAULT NULL UNIQUE,
        `email_verified` BOOLEAN DEFAULT 0,
        `username` VARCHAR(100) DEFAULT NULL UNIQUE,
        `password_hash` VARCHAR(255) DEFAULT NULL,
        `plain_password` VARCHAR(255) DEFAULT NULL,
        `daily_salary` DECIMAL(10,2) DEFAULT 0.00,
        `site_id` INT DEFAULT NULL,
        `team_id` INT DEFAULT NULL,
        `photo` LONGTEXT DEFAULT NULL,
        `face_descriptor` LONGTEXT DEFAULT NULL,
        `role` ENUM('ADMIN', 'SUPERVISOR', 'TECHNICIAN') DEFAULT 'TECHNICIAN',
        `city` VARCHAR(100) DEFAULT NULL,
        `state` VARCHAR(100) DEFAULT NULL,
        `status` ENUM('ACTIVE', 'INACTIVE', 'PENDING') DEFAULT 'ACTIVE',
        `is_active` BOOLEAN DEFAULT 1,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )",
    "employee_sites" => "CREATE TABLE IF NOT EXISTS `employee_sites` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `employee_id` INT NOT NULL,
        `site_id` INT NOT NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY `unique_emp_site` (`employee_id`, `site_id`)
    )",
    "site_assignments" => "CREATE TABLE IF NOT EXISTS `site_assignments` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `site_id` INT NOT NULL,
        `team_id` INT NOT NULL,
        `technician_id` INT DEFAULT NULL,
        `assigned_by` INT NOT NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
        FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
        FOREIGN KEY (technician_id) REFERENCES employees(id) ON DELETE SET NULL
    )",
    "attendance" => "CREATE TABLE IF NOT EXISTS `attendance` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `employee_id` INT NOT NULL,
        `site_id` INT DEFAULT NULL,
        `attendance_date` DATE NOT NULL,
        `status` ENUM('PRESENT', 'HALF_DAY', 'ABSENT', 'WORKING', 'REJECTED') DEFAULT 'WORKING',
        `check_in_time` DATETIME DEFAULT NULL,
        `check_in_lat` DECIMAL(10,8) DEFAULT NULL,
        `check_in_lng` DECIMAL(11,8) DEFAULT NULL,
        `check_in_acc` DECIMAL(10,2) DEFAULT NULL,
        `check_in_photo` LONGTEXT DEFAULT NULL,
        `check_in_face_score` DECIMAL(5,4) DEFAULT NULL,
        `check_out_time` DATETIME DEFAULT NULL,
        `check_out_lat` DECIMAL(10,8) DEFAULT NULL,
        `check_out_lng` DECIMAL(11,8) DEFAULT NULL,
        `check_out_acc` DECIMAL(10,2) DEFAULT NULL,
        `check_out_photo` LONGTEXT DEFAULT NULL,
        `check_out_face_score` DECIMAL(5,4) DEFAULT NULL,
        `check_in_distance` DECIMAL(10,2) DEFAULT NULL,
        `check_out_distance` DECIMAL(10,2) DEFAULT NULL,
        `geofence_radius` INT DEFAULT NULL,
        `working_minutes` INT DEFAULT 0,
        `daily_salary_snapshot` DECIMAL(10,2) DEFAULT 0.00,
        `earned_salary` DECIMAL(10,2) DEFAULT 0.00,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY `unique_attendance` (`employee_id`, `attendance_date`)
    )",
    "audit_logs" => "CREATE TABLE IF NOT EXISTS `audit_logs` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `admin_id` INT NOT NULL,
        `action` VARCHAR(255) NOT NULL,
        `target_type` VARCHAR(50) NOT NULL,
        `target_id` INT DEFAULT NULL,
        `old_value` TEXT DEFAULT NULL,
        `new_value` TEXT DEFAULT NULL,
        `ip_address` VARCHAR(50) DEFAULT NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )",
    "email_verifications" => "CREATE TABLE IF NOT EXISTS `email_verifications` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `user_id` INT NOT NULL,
        `email` VARCHAR(255) NULL,
        `otp_hash` VARCHAR(255) NOT NULL,
        `expires_at` DATETIME NOT NULL,
        `attempts` INT DEFAULT 0,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        `verified_at` DATETIME NULL
    )",
    "expenses" => "CREATE TABLE IF NOT EXISTS `expenses` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `emp_id` INT NOT NULL,
        `team_id` INT NULL,
        `state` VARCHAR(100) NULL,
        `category` VARCHAR(50) NOT NULL,
        `amount` DECIMAL(10,2) NOT NULL,
        `description` TEXT,
        `receipt_photo` VARCHAR(255) NULL,
        `expense_date` DATE NOT NULL,
        `status` ENUM('PENDING', 'APPROVED', 'REJECTED') DEFAULT 'PENDING',
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )",
    "checklist_templates" => "CREATE TABLE IF NOT EXISTS `checklist_templates` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `name` VARCHAR(255) NOT NULL,
        `is_active` BOOLEAN DEFAULT TRUE
    )",
    "checklist_items" => "CREATE TABLE IF NOT EXISTS `checklist_items` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `template_id` INT NOT NULL,
        `item_name` VARCHAR(255) NOT NULL,
        FOREIGN KEY (template_id) REFERENCES checklist_templates(id) ON DELETE CASCADE
    )",
    "work_orders" => "CREATE TABLE IF NOT EXISTS `work_orders` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `attendance_id` INT NOT NULL,
        `site_id` INT NOT NULL,
        `technician_id` INT NOT NULL,
        `status` ENUM('NOT_STARTED', 'WORKING', 'SUBMITTED', 'APPROVED', 'REJECTED', 'COMPLETED') DEFAULT 'NOT_STARTED',
        `start_time` DATETIME DEFAULT NULL,
        `end_time` DATETIME DEFAULT NULL,
        `supervisor_id` INT DEFAULT NULL,
        `supervisor_remarks` TEXT DEFAULT NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (attendance_id) REFERENCES attendance(id) ON DELETE CASCADE,
        FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
        FOREIGN KEY (technician_id) REFERENCES employees(id) ON DELETE CASCADE
    )",
    "work_order_checklist" => "CREATE TABLE IF NOT EXISTS `work_order_checklist` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `work_order_id` INT NOT NULL,
        `item_name` VARCHAR(255) NOT NULL,
        `status` ENUM('PENDING', 'PASSED', 'FAILED', 'NOT_APPLICABLE') DEFAULT 'PENDING',
        `remarks` TEXT DEFAULT NULL,
        FOREIGN KEY (work_order_id) REFERENCES work_orders(id) ON DELETE CASCADE
    )",
    "work_photos" => "CREATE TABLE IF NOT EXISTS `work_photos` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `work_order_id` INT NOT NULL,
        `checklist_item_id` INT DEFAULT NULL,
        `photo_type` VARCHAR(50) DEFAULT 'GENERAL',
        `photo_url` LONGTEXT NOT NULL,
        `uploaded_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (work_order_id) REFERENCES work_orders(id) ON DELETE CASCADE
    )",
    "security_equipment_master" => "CREATE TABLE IF NOT EXISTS `security_equipment_master` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `name` VARCHAR(255) NOT NULL UNIQUE
    )",
    "security_forms" => "CREATE TABLE IF NOT EXISTS `security_forms` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `employee_id` INT DEFAULT NULL,
        `uuid` VARCHAR(36) UNIQUE,
        `branch_code` VARCHAR(100) NOT NULL,
        `address` TEXT,
        `state` VARCHAR(100) DEFAULT NULL,
        `section_configs` LONGTEXT DEFAULT NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )",
    "security_form_items" => "CREATE TABLE IF NOT EXISTS `security_form_items` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `form_id` INT NOT NULL,
        `item_type` ENUM('SECTION', 'REQUIREMENT', 'INSTALLATION') NOT NULL,
        `section_name` VARCHAR(100) DEFAULT NULL,
        `equipment_id` INT NOT NULL,
        `quantity` INT NOT NULL DEFAULT 0,
        FOREIGN KEY (form_id) REFERENCES security_forms(id) ON DELETE CASCADE,
        FOREIGN KEY (equipment_id) REFERENCES security_equipment_master(id) ON DELETE CASCADE
    )"
];

foreach ($tables as $name => $sql) {
    try {
        $pdo->exec($sql);
        echo "Table `$name` created or already exists.<br>";
    } catch (PDOException $e) {
        echo "Error creating table `$name`: " . htmlspecialchars($e->getMessage()) . "<br>";
    }
}

// Safe schema upgrades for pre-existing tables
$migrations = [
    "ALTER TABLE admin_users ADD COLUMN plain_password VARCHAR(255) NULL",
    "ALTER TABLE admin_users ADD COLUMN is_super_admin TINYINT(1) DEFAULT 0",
    "ALTER TABLE admin_users ADD COLUMN is_active BOOLEAN DEFAULT 1",
    "ALTER TABLE admin_users ADD COLUMN session_token VARCHAR(255) NULL",
    "ALTER TABLE invoices MODIFY COLUMN terms_conditions LONGTEXT",
    "ALTER TABLE sites ADD COLUMN state VARCHAR(100) DEFAULT NULL",
    "ALTER TABLE sites ADD COLUMN city VARCHAR(100) DEFAULT NULL",
    "ALTER TABLE sites ADD COLUMN location VARCHAR(255) DEFAULT NULL",
    "ALTER TABLE sites ADD COLUMN latitude DECIMAL(10,8) DEFAULT NULL",
    "ALTER TABLE sites ADD COLUMN longitude DECIMAL(11,8) DEFAULT NULL",
    "ALTER TABLE sites ADD COLUMN geofence_radius INT DEFAULT 100",
    "ALTER TABLE sites ADD COLUMN dsc_panel_info TEXT DEFAULT NULL",
    "ALTER TABLE teams ADD COLUMN state VARCHAR(100) DEFAULT NULL",
    "ALTER TABLE attendance ADD COLUMN check_in_distance DECIMAL(10,2) DEFAULT NULL",
    "ALTER TABLE attendance ADD COLUMN check_out_distance DECIMAL(10,2) DEFAULT NULL",
    "ALTER TABLE attendance ADD COLUMN geofence_radius INT DEFAULT NULL",
    "ALTER TABLE employees ADD COLUMN email VARCHAR(255) NULL UNIQUE",
    "ALTER TABLE employees ADD COLUMN email_verified BOOLEAN DEFAULT 0",
    "ALTER TABLE employees ADD COLUMN username VARCHAR(100) NULL UNIQUE",
    "ALTER TABLE employees ADD COLUMN password_hash VARCHAR(255) NULL",
    "ALTER TABLE employees ADD COLUMN plain_password VARCHAR(255) NULL",
    "ALTER TABLE employees ADD COLUMN state VARCHAR(100) DEFAULT NULL",
    "ALTER TABLE employees ADD COLUMN is_active BOOLEAN DEFAULT 1",
    "ALTER TABLE employees MODIFY COLUMN username VARCHAR(100) NULL",
    "ALTER TABLE employees MODIFY COLUMN password_hash VARCHAR(255) NULL",
    "ALTER TABLE email_verifications ADD COLUMN email VARCHAR(255) NULL",
    "ALTER TABLE security_forms ADD COLUMN employee_id INT DEFAULT NULL AFTER id",
    "ALTER TABLE security_forms ADD COLUMN state VARCHAR(100) DEFAULT NULL AFTER address",
    "ALTER TABLE security_forms ADD COLUMN uuid VARCHAR(36) UNIQUE AFTER id",
    "ALTER TABLE security_forms ADD COLUMN section_configs LONGTEXT DEFAULT NULL AFTER state"
];

foreach ($migrations as $sql) {
    try {
        $pdo->exec($sql);
    } catch (PDOException $e) {
        // Ignore duplicate column / already applied errors
    }
}

// Default Admin Users
try {
    $stmt = $pdo->prepare("SELECT id FROM admin_users WHERE username = ?");
    $stmt->execute(['admin']);
    if (!$stmt->fetch()) {
        $hash = password_hash('admin', PASSWORD_DEFAULT);
        $pdo->prepare("INSERT INTO admin_users (username, password_hash, plain_password, is_super_admin, is_active) VALUES (?, ?, ?, 1, 1)")
            ->execute(['admin', $hash, 'admin']);
        echo "Default admin user created (admin / admin).<br>";
    } else {
        echo "Admin user already exists.<br>";
    }

    $stmt = $pdo->prepare("SELECT id FROM admin_users WHERE username = ?");
    $stmt->execute(['superadmin']);
    if (!$stmt->fetch()) {
        $hash = password_hash('superadmin123', PASSWORD_DEFAULT);
        $pdo->prepare("INSERT INTO admin_users (username, password_hash, plain_password, is_super_admin, is_active) VALUES (?, ?, ?, 1, 1)")
            ->execute(['superadmin', $hash, 'superadmin123']);
        echo "Default superadmin created (superadmin / superadmin123).<br>";
    } else {
        echo "Superadmin user already exists.<br>";
    }
} catch (PDOException $e) {
    echo "Error checking/creating admin user: " . htmlspecialchars($e->getMessage()) . "<br>";
}

// Default Checklist Template
try {
    $stmt = $pdo->query("SELECT id FROM checklist_templates WHERE name = 'DSC Panel Standard'");
    if (!$stmt->fetch()) {
        $pdo->exec("INSERT INTO checklist_templates (name, is_active) VALUES ('DSC Panel Standard', 1)");
        $templateId = $pdo->lastInsertId();
        $items = [
            'DSC Panel Power', 'PIR Sensor', 'Magnetic Contact / MC',
            'Glass Break Detector / GBD', 'Seismic Sensor', 'Shutter Sensor',
            'Communication', 'Alarm Test', 'Final Panel Test'
        ];
        $insertItem = $pdo->prepare("INSERT INTO checklist_items (template_id, item_name) VALUES (?, ?)");
        foreach ($items as $item) {
            $insertItem->execute([$templateId, $item]);
        }
        echo "Default Checklist Template 'DSC Panel Standard' created.<br>";
    } else {
        echo "Default Checklist Template already exists.<br>";
    }
} catch (PDOException $e) {
    echo "Error inserting checklist items: " . htmlspecialchars($e->getMessage()) . "<br>";
}

// Default Security Equipment Master
try {
    $equipments = [
        'Camera', 'Shutter', 'M.S Main Door', 'Hotter DSC', 'Hotter Fire',
        'M.S', 'Shutter Removal', 'PIR', 'G.B.D', 'Sesmic', 'Panic', 'S.D',
        'M.S Bank to ATM', '2 Way', 'R.I', 'Fire Panel', 'Fire Battery',
        'MCB', 'V.D', 'EM Lock', 'Push Button', 'Keypad', 'DSC Panel',
        'DSC Battery', 'E.M Lock', 'M.S Door'
    ];
    $stmt = $pdo->prepare("INSERT IGNORE INTO security_equipment_master (name) VALUES (?)");
    foreach ($equipments as $eq) {
        $stmt->execute([$eq]);
    }
    echo "Default security equipment master checked/seeded.<br>";
} catch (PDOException $e) {
    echo "Error inserting security equipment: " . htmlspecialchars($e->getMessage()) . "<br>";
}

echo "<h3>Setup complete!</h3>";
?>
