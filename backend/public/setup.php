<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Forbidden: setup is CLI-only. Use php backend/bin/migrate.php']);
    exit;
}

$srcDir = is_dir(__DIR__ . '/../src') ? __DIR__ . '/../src' : __DIR__ . '/../../backend/src';
$migrationsDir = is_dir(__DIR__ . '/../migrations') ? __DIR__ . '/../migrations' : __DIR__ . '/../../backend/migrations';

require_once __DIR__ . '/api/db.php';
require_once $srcDir . '/Migrations/MigrationRunner.php';

use App\Migrations\MigrationRunner;

$runner = new MigrationRunner($pdo);
$result = $runner->migrateDirectory($migrationsDir);

foreach ($result['applied'] as $version) {
    echo "[APPLIED] {$version}\n";
}
foreach ($result['skipped'] as $version) {
    echo "[SKIPPED] {$version}\n";
}

echo "Database migrations complete.\n";
echo "To provision an initial super-admin, run:\n";
echo "  php backend/bin/create-admin.php --username=<admin> --super-admin\n";
