<?php

declare(strict_types=1);

use App\Auth\AuthContext;
use App\Auth\AuthService;
use App\Http\ApiException;
use App\Http\Request;
use App\Security\HttpSecurity;

$hasBearer = isset($_SERVER['HTTP_AUTHORIZATION']) && stripos((string)$_SERVER['HTTP_AUTHORIZATION'], 'Bearer ') === 0;

if (!$hasBearer && PHP_SAPI !== 'cli' && session_status() === PHP_SESSION_NONE) {
    ini_set('session.use_strict_mode', '1');
    ini_set('session.cookie_httponly', '1');
    $isHttps = class_exists(HttpSecurity::class)
        ? HttpSecurity::isHttps()
        : ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'));

    session_set_cookie_params([
        'lifetime' => 86400,
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function cronsJsonError(int $status, string $message, array $extra = []): never
{
    if (!headers_sent()) {
        header('Content-Type: application/json');
    }
    http_response_code($status);
    echo json_encode(array_merge(['error' => $message], $extra));
    exit;
}

function cronsDestroySession(): void
{
    $_SESSION = [];
    if (PHP_SAPI !== 'cli' && ini_get('session.use_cookies') && !headers_sent()) {
        $params = session_get_cookie_params();
        setcookie(
            session_name(),
            '',
            [
                'expires' => time() - 42000,
                'path' => $params['path'] ?: '/',
                'domain' => $params['domain'] ?: '',
                'secure' => (bool)$params['secure'],
                'httponly' => (bool)$params['httponly'],
                'samesite' => $params['samesite'] ?: 'Lax',
            ]
        );
        setcookie('XSRF-TOKEN', '', [
            'expires' => time() - 42000,
            'path' => '/',
            'secure' => HttpSecurity::isHttps(),
            'httponly' => false,
            'samesite' => 'Lax',
        ]);
    }
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_unset();
        session_destroy();
    }
}

function cronsLegacyAuthContext(): AuthContext
{
    global $pdo;
    if (isset($GLOBALS['CRONS_AUTH_CONTEXT']) && $GLOBALS['CRONS_AUTH_CONTEXT'] instanceof AuthContext) {
        return $GLOBALS['CRONS_AUTH_CONTEXT'];
    }

    if (!isset($pdo)) {
        return AuthContext::anonymous();
    }

    $auth = new AuthService($pdo);
    $ctx = $auth->authenticateRequest(Request::fromGlobals());
    $GLOBALS['CRONS_AUTH_CONTEXT'] = $ctx;
    return $ctx;
}

function checkAuth(bool $allowDuringPasswordChange = false): void
{
    try {
        $ctx = cronsLegacyAuthContext();
    } catch (ApiException $e) {
        cronsJsonError($e->statusCode, $e->getMessage(), ['code' => $e->errorCode]);
    }

    if (!$ctx->isAuthenticated || $ctx->userId === null) {
        cronsJsonError(401, 'Unauthorized');
    }

    if ($ctx->authMethod === 'bearer') {
        if (!isset($_SESSION) || !is_array($_SESSION)) {
            $_SESSION = [];
        }
        $_SESSION['user_id'] = $ctx->userId;
        $_SESSION['role'] = $ctx->role;
        $_SESSION['is_super_admin'] = $ctx->isSuperAdmin ? 1 : 0;
        $_SESSION['must_change_password'] = $ctx->mustChangePassword ? 1 : 0;
    }

    if (!$allowDuringPasswordChange && $ctx->isAdmin() && $ctx->mustChangePassword) {
        cronsJsonError(403, 'Password change required before continuing.', [
            'code' => 'PASSWORD_CHANGE_REQUIRED',
            'must_change_password' => true,
        ]);
    }
}

function checkAdminAuth(bool $allowDuringPasswordChange = false): void
{
    checkAuth($allowDuringPasswordChange);
    $ctx = cronsLegacyAuthContext();
    if (!$ctx->isAdmin()) {
        cronsJsonError(403, 'Forbidden: Admin access required');
    }
}

function checkEmployeeAuth(): void
{
    checkAuth();
    $ctx = cronsLegacyAuthContext();
    if (!$ctx->isEmployee()) {
        cronsJsonError(403, 'Forbidden: Employee access required');
    }
}

function checkSuperAdminAuth(): void
{
    checkAdminAuth();
    $ctx = cronsLegacyAuthContext();
    if (!$ctx->isSuperAdmin) {
        cronsJsonError(403, 'Forbidden: Super Admin access required');
    }
}
