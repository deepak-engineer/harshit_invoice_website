<?php
// Function to load .env file
function loadEnv($path) {
    if (!file_exists($path) || !is_readable($path)) {
        return false;
    }

    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if (!is_array($lines)) {
        return false;
    }

    foreach ($lines as $idx => $line) {
        if ($idx === 0) {
            $line = preg_replace('/^\xEF\xBB\xBF/', '', $line);
        }
        $trimmed = trim($line);
        if ($trimmed === '' || strpos($trimmed, '#') === 0 || strpos($trimmed, '=') === false) {
            continue;
        }

        list($name, $value) = explode('=', $trimmed, 2);
        $name = trim($name);
        $value = trim($value);
        if (strlen($value) >= 2 && (
            ($value[0] === '"' && $value[strlen($value) - 1] === '"') ||
            ($value[0] === "'" && $value[strlen($value) - 1] === "'")
        )) {
            $value = substr($value, 1, -1);
        }

        if (function_exists('putenv')) {
            @putenv(sprintf('%s=%s', $name, $value));
        }
        $_ENV[$name] = $value;
        $_SERVER[$name] = $value;
    }
    return true;
}

function getEnvSetting($keys, $default = null) {
    foreach ((array)$keys as $key) {
        if (isset($_ENV[$key]) && $_ENV[$key] !== '') {
            return $_ENV[$key];
        }
        if (isset($_SERVER[$key]) && $_SERVER[$key] !== '') {
            return $_SERVER[$key];
        }
        $val = getenv($key);
        if ($val !== false && $val !== '') {
            return $val;
        }
    }
    return $default;
}

// Load backend .env file (support invoice_backend/.env or invoice_backend/api/.env)
$envCandidates = [__DIR__ . '/../.env', __DIR__ . '/.env'];
$loadedEnvFile = false;
foreach ($envCandidates as $candidatePath) {
    if (loadEnv($candidatePath)) {
        $loadedEnvFile = true;
        break;
    }
}

$httpHost = $_SERVER['HTTP_HOST'] ?? '';
$isLocalEnv = php_sapi_name() === 'cli' || strpos($httpHost, 'localhost') !== false || strpos($httpHost, '127.0.0.1') !== false;
$configuredDbName = getEnvSetting(['DB_NAME', 'DATABASE_NAME', 'MYSQL_DATABASE']);
if (!$isLocalEnv && $configuredDbName === null && !$loadedEnvFile) {
    header('Content-Type: application/json');
    http_response_code(500);
    echo json_encode([
        "error" => "Backend .env is missing on server. Add DB_NAME, DB_USER, DB_PASS in GitHub Actions Secrets (or create invoice_backend/.env on Hostinger) and re-run deploy."
    ]);
    exit;
}

// c:\Users\Morningstar\Desktop\harshit_invoice_website\backend\api\db.php
$host = getEnvSetting(['DB_HOST', 'MYSQL_HOST'], 'localhost');
$db   = getEnvSetting(['DB_NAME', 'DATABASE_NAME', 'MYSQL_DATABASE'], 'harshit_invoice');
$user = getEnvSetting(['DB_USER', 'DB_USERNAME', 'DATABASE_USER', 'MYSQL_USER'], 'root');
$pass = getEnvSetting(['DB_PASS', 'DB_PASSWORD', 'DATABASE_PASSWORD', 'MYSQL_PASSWORD'], '');
$charset = 'utf8mb4';

$dsn = "mysql:host=$host;dbname=$db;charset=$charset";
$options = [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
];

try {
    $pdo = new PDO($dsn, $user, $pass, $options);
} catch (\PDOException $e) {
    // For API responses, return JSON error
    header('Content-Type: application/json');
    http_response_code(500);
    echo json_encode(["error" => "Database connection failed: " . $e->getMessage()]);
    exit;
}
?>
