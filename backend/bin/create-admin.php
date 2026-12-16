<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Forbidden']);
    exit;
}

require_once __DIR__ . '/../src/Config/EnvLoader.php';
require_once __DIR__ . '/../src/Security/PasswordHasher.php';

use App\Config\EnvLoader;
use App\Security\PasswordHasher;

EnvLoader::load();

$options = getopt('', ['username:', 'super-admin', 'reset']);
$usernameOpt = $options['username'] ?? '';
$username = is_string($usernameOpt) ? trim($usernameOpt) : '';
$isSuperAdmin = isset($options['super-admin']) ? 1 : 0;
$allowReset = isset($options['reset']);

if ($username === '' || !preg_match('/^[a-zA-Z0-9._@-]{3,64}$/', $username)) {
    fwrite(STDERR, "Usage: php backend/bin/create-admin.php --username=<name> [--super-admin] [--reset]\n");
    exit(1);
}

$host = EnvLoader::get(['DB_HOST', 'MYSQL_HOST'], '127.0.0.1');
$port = EnvLoader::get(['DB_PORT', 'MYSQL_PORT'], '3306');
$db = EnvLoader::get(['DB_NAME', 'DATABASE_NAME', 'MYSQL_DATABASE']);
$user = EnvLoader::get(['DB_USER', 'DB_USERNAME', 'DATABASE_USER', 'MYSQL_USER']);
$pass = EnvLoader::get(['DB_PASS', 'DB_PASSWORD', 'DATABASE_PASSWORD', 'MYSQL_PASSWORD'], '');

if (!$db || !$user) {
    fwrite(STDERR, "ERROR: DB_NAME and DB_USER must be configured in .env or environment.\n");
    exit(1);
}

$pdo = new PDO("mysql:host={$host};port={$port};dbname={$db};charset=utf8mb4", $user, $pass, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
]);

$tempPassword = PasswordHasher::generateTemporaryPassword(16);
$hash = PasswordHasher::hash($tempPassword);

$stmt = $pdo->prepare('SELECT id FROM admin_users WHERE username = ?');
$stmt->execute([$username]);
$existingId = $stmt->fetchColumn();

if ($existingId) {
    if (!$allowReset) {
        fwrite(STDERR, "Admin '{$username}' already exists. Pass --reset to generate a new temporary password.\n");
        exit(1);
    }
    $upd = $pdo->prepare(
        'UPDATE admin_users SET password_hash = ?, must_change_password = 1, is_active = 1 WHERE id = ?'
    );
    $upd->execute([$hash, $existingId]);

    try {
        $nowUtc = gmdate('Y-m-d H:i:s');
        $pdo->prepare('UPDATE admin_sessions SET revoked_at = ? WHERE admin_id = ? AND revoked_at IS NULL')
            ->execute([$nowUtc, $existingId]);
        $pdo->prepare("UPDATE device_sessions SET revoked_at = ?, revoked_reason = 'CLI_PASSWORD_RESET' WHERE principal_type = 'admin' AND principal_id = ? AND revoked_at IS NULL")
            ->execute([$nowUtc, $existingId]);
    } catch (\PDOException $e) {
        // Phase 1 session tables may not yet exist if run before 0004
    }
    echo "Admin '{$username}' reset successfully (must change password on next login).\n";
} else {
    $ins = $pdo->prepare(
        'INSERT INTO admin_users (username, password_hash, is_super_admin, is_active, must_change_password) VALUES (?, ?, ?, 1, 1)'
    );
    $ins->execute([$username, $hash, $isSuperAdmin]);
    echo "Admin '{$username}' created successfully (super_admin={$isSuperAdmin}, must change password on first login).\n";
}

echo "One-time temporary password (shown once, never stored in plaintext): {$tempPassword}\n";
