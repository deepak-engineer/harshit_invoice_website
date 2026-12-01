<?php
// c:\Users\Morningstar\Desktop\harshit_invoice_website\backend\api\auth.php
$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
session_set_cookie_params([
    'lifetime' => 315360000,
    'path' => '/',
    'secure' => $isHttps,
    'httponly' => true,
    'samesite' => 'Lax'
]);
session_start();

function checkAuth() {
    if (!isset($_SESSION['user_id'])) {
        header('Content-Type: application/json');
        http_response_code(401);
        echo json_encode(["error" => "Unauthorized"]);
        exit;
    }
    
    // Check inactivity timeout (24 hours)
    if (isset($_SESSION['last_activity']) && (time() - $_SESSION['last_activity'] > 315360000)) {
        session_unset();
        session_destroy();
        header('Content-Type: application/json');
        http_response_code(401);
        echo json_encode(["error" => "Session expired"]);
        exit;
    }
    $_SESSION['last_activity'] = time();
}

function checkAdminAuth() {
    checkAuth();
    if (!isset($_SESSION['role']) || $_SESSION['role'] !== 'admin') {
        header('Content-Type: application/json');
        http_response_code(403);
        echo json_encode(["error" => "Forbidden: Admin access required"]);
        exit;
    }
    
    // Single Device Enforce for Admin
    global $pdo;
    if (isset($pdo) && isset($_SESSION['session_token'])) {
        $stmt = $pdo->prepare("SELECT session_token FROM admin_users WHERE id = ?");
        $stmt->execute([$_SESSION['user_id']]);
        $dbToken = $stmt->fetchColumn();
        
        if ($dbToken !== $_SESSION['session_token']) {
            session_unset();
            session_destroy();
            header('Content-Type: application/json');
            http_response_code(401);
            echo json_encode(["error" => "Session invalid. You have logged in from another device."]);
            exit;
        }
    }
}

function checkEmployeeAuth() {
    checkAuth();
    if (!isset($_SESSION['role']) || $_SESSION['role'] !== 'employee') {
        header('Content-Type: application/json');
        http_response_code(403);
        echo json_encode(["error" => "Forbidden: Employee access required"]);
        exit;
    }
}

function checkBruteForce() {
    // Brute force lockout removed as per request
}

function recordFailedLogin() {
    if (!isset($_SESSION['login_attempts'])) {
        $_SESSION['login_attempts'] = 0;
    }
    $_SESSION['login_attempts']++;
    $_SESSION['last_failed_login'] = time();
}
function checkSuperAdminAuth() {
    checkAdminAuth();
    if (!isset($_SESSION['is_super_admin']) || $_SESSION['is_super_admin'] != 1) {
        header('Content-Type: application/json');
        http_response_code(403);
        echo json_encode(["error" => "Forbidden: Super Admin access required"]);
        exit;
    }
}
?>
