<?php
// Function to load .env file
function loadEnv($path) {
    if (!file_exists($path)) {
        return;
    }
    
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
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
        
        putenv(sprintf('%s=%s', $name, $value));
        $_ENV[$name] = $value;
        $_SERVER[$name] = $value;
    }
}

// Load backend .env file
$envPath = __DIR__ . '/../.env';
loadEnv($envPath);

$httpHost = $_SERVER['HTTP_HOST'] ?? '';
$isLocalEnv = php_sapi_name() === 'cli' || strpos($httpHost, 'localhost') !== false || strpos($httpHost, '127.0.0.1') !== false;
if (!$isLocalEnv && getenv('DB_NAME') === false && !file_exists($envPath)) {
    header('Content-Type: application/json');
    http_response_code(500);
    echo json_encode([
        "error" => "Backend .env is missing on server. Add DB_NAME, DB_USER, DB_PASS in GitHub Actions Secrets (or create invoice_backend/.env on Hostinger) and re-run deploy."
    ]);
    exit;
}

// c:\Users\Morningstar\Desktop\harshit_invoice_website\backend\api\db.php
$host = getenv('DB_HOST') ?: 'localhost';
$db   = getenv('DB_NAME') ?: 'harshit_invoice';
$user = getenv('DB_USER') ?: 'root';
$pass = getenv('DB_PASS') !== false ? getenv('DB_PASS') : '';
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
