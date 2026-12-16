<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Forbidden']);
    exit;
}

foreach ([
    __DIR__ . '/../vendor/autoload.php',
    __DIR__ . '/../../public_html/invoice_backend/vendor/autoload.php',
] as $autoloadFile) {
    if (is_file($autoloadFile)) {
        require_once $autoloadFile;
        break;
    }
}
require_once __DIR__ . '/../src/Config/EnvLoader.php';
require_once __DIR__ . '/../src/Migrations/MigrationRunner.php';

use App\Config\EnvLoader;
use App\Migrations\MigrationRunner;

EnvLoader::load();

$host = EnvLoader::get(['DB_HOST', 'MYSQL_HOST'], '127.0.0.1');
$port = EnvLoader::get(['DB_PORT', 'MYSQL_PORT'], '3306');
$db = EnvLoader::get(['DB_NAME', 'DATABASE_NAME', 'MYSQL_DATABASE']);
$user = EnvLoader::get(['DB_USER', 'DB_USERNAME', 'DATABASE_USER', 'MYSQL_USER']);
$pass = EnvLoader::get(['DB_PASS', 'DB_PASSWORD', 'DATABASE_PASSWORD', 'MYSQL_PASSWORD'], '');

if (!$db || !$user) {
    fwrite(STDERR, "ERROR: DB_NAME and DB_USER must be set in outside-webroot .env or environment.\n");
    exit(1);
}

$options = [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
];

$dsn = "mysql:host={$host};port={$port};dbname={$db};charset=utf8mb4";
$pdo = new PDO($dsn, $user, $pass, $options);

$runner = new MigrationRunner($pdo);
$result = $runner->migrateDirectory(__DIR__ . '/../migrations');

foreach ($result['applied'] as $version) {
    echo "[APPLIED] {$version}\n";
}
foreach ($result['skipped'] as $version) {
    echo "[SKIPPED] {$version}\n";
}

echo sprintf(
    "Migrations complete: %d applied, %d skipped.\n",
    count($result['applied']),
    count($result['skipped'])
);
