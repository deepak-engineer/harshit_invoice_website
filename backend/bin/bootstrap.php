<?php

declare(strict_types=1);

/**
 * Shared CLI-only bootstrapper returning an initialized PDO handle for scheduled cron scripts.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("403 Forbidden: CLI execution only.\n");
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

spl_autoload_register(static function (string $class): void {
    if (!str_starts_with($class, 'App\\')) {
        return;
    }
    $rel = str_replace('\\', DIRECTORY_SEPARATOR, substr($class, 4)) . '.php';
    $file = __DIR__ . '/../src/' . $rel;
    if (is_file($file)) {
        require_once $file;
    }
});

use App\Config\EnvLoader;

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

return new PDO(
    "mysql:host={$host};port={$port};dbname={$db};charset=utf8mb4",
    $user,
    $pass ?? '',
    $options
);
