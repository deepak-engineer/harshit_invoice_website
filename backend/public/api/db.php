<?php

declare(strict_types=1);

foreach ([
    __DIR__ . '/../../vendor/autoload.php',
    __DIR__ . '/../vendor/autoload.php',
    __DIR__ . '/../../../backend/vendor/autoload.php',
] as $cronsVendorAutoload) {
    if (is_file($cronsVendorAutoload)) {
        require_once $cronsVendorAutoload;
        break;
    }
}

// Resolve App\* domain root (chrooted invoice_backend/src, repo ../../src, outside-webroot backend/src)
$cronsSrcRoot = __DIR__ . '/../../src';
foreach ([
    __DIR__ . '/../src',
    __DIR__ . '/../../src',
    __DIR__ . '/../../../backend/src',
] as $cronsCandidateSrcRoot) {
    if (is_dir($cronsCandidateSrcRoot)) {
        $cronsSrcRoot = $cronsCandidateSrcRoot;
        break;
    }
}

spl_autoload_register(static function (string $class) use ($cronsSrcRoot): void {
    $prefix = 'App\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $relative = str_replace('\\', DIRECTORY_SEPARATOR, substr($class, strlen($prefix))) . '.php';
    $candidate = $cronsSrcRoot . DIRECTORY_SEPARATOR . $relative;
    if (is_file($candidate)) {
        require_once $candidate;
    }
});

require_once $cronsSrcRoot . '/Config/EnvLoader.php';

use App\Config\EnvLoader;

if (!function_exists('loadEnv')) {
    function loadEnv(string $path): bool
    {
        return EnvLoader::parseFile($path);
    }
}

if (!function_exists('getEnvSetting')) {
    /**
     * @param string|list<string> $keys
     */
    function getEnvSetting(string|array $keys, ?string $default = null): ?string
    {
        return EnvLoader::get($keys, $default);
    }
}

$loadedEnvFile = EnvLoader::load();

if (defined('CRONS_SKIP_DB_BOOTSTRAP') && CRONS_SKIP_DB_BOOTSTRAP === true) {
    return;
}

$host = getEnvSetting(['DB_HOST', 'MYSQL_HOST'], '127.0.0.1');
$port = getEnvSetting(['DB_PORT', 'MYSQL_PORT'], '3306');
$db   = getEnvSetting(['DB_NAME', 'DATABASE_NAME', 'MYSQL_DATABASE']);
$user = getEnvSetting(['DB_USER', 'DB_USERNAME', 'DATABASE_USER', 'MYSQL_USER']);
$pass = getEnvSetting(['DB_PASS', 'DB_PASSWORD', 'DATABASE_PASSWORD', 'MYSQL_PASSWORD'], '');

if ($db === null || $db === '' || $user === null || $user === '') {
    error_log('Database configuration incomplete: DB_NAME and DB_USER must be set via outside-webroot .env or environment.');
    if (PHP_SAPI === 'cli') {
        fwrite(STDERR, "Database configuration missing. Set DB_NAME, DB_USER, and DB_PASS in your outside-webroot .env file.\n");
        exit(1);
    }
    header('Content-Type: application/json');
    http_response_code(500);
    echo json_encode(['error' => 'Service configuration error']);
    exit;
}

$charset = 'utf8mb4';
$dsn = "mysql:host={$host};port={$port};dbname={$db};charset={$charset}";
$options = [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
];

try {
    $pdo = new PDO($dsn, $user, $pass, $options);
} catch (\PDOException $e) {
    error_log('Database connection failed: ' . $e->getMessage());
    if (PHP_SAPI === 'cli') {
        fwrite(STDERR, "Database connection failed.\n");
        exit(1);
    }
    header('Content-Type: application/json');
    http_response_code(500);
    echo json_encode(['error' => 'Database connection failed']);
    exit;
}
