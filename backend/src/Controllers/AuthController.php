<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth\AuthService;
use App\Http\Request;
use App\Http\Response;
use App\Security\HttpSecurity;

final class AuthController
{
    public function __construct(
        private readonly AuthService $auth,
        private readonly bool $bindSessionCookies = true
    ) {
    }

    public function getCsrfToken(Request $request): Response
    {
        return Response::ok(['csrf_token' => HttpSecurity::ensureCsrfToken()]);
    }

    public function loginAdmin(Request $request): Response
    {
        $body = $request->body();
        $result = $this->auth->loginAdmin(
            username: (string)$body['username'],
            password: (string)$body['password'],
            platform: (string)($body['platform'] ?? 'web'),
            deviceId: isset($body['device_id']) ? (string)$body['device_id'] : null,
            appVersion: isset($body['app_version']) ? (string)$body['app_version'] : null,
            clientIp: $request->clientIp,
            bindCookie: $this->bindSessionCookies
        );
        return Response::ok($result);
    }

    public function requestEmployeeOtp(Request $request): Response
    {
        $body = $request->body();
        return Response::ok(
            $this->auth->requestEmployeeOtp((string)$body['email'], $request->clientIp)
        );
    }

    public function verifyEmployeeOtp(Request $request): Response
    {
        $body = $request->body();
        $result = $this->auth->verifyEmployeeOtp(
            rawEmail: (string)$body['email'],
            otp: (string)$body['otp'],
            platform: (string)($body['platform'] ?? 'web'),
            deviceId: isset($body['device_id']) ? (string)$body['device_id'] : null,
            appVersion: isset($body['app_version']) ? (string)$body['app_version'] : null,
            clientIp: $request->clientIp,
            bindCookie: $this->bindSessionCookies
        );
        return Response::ok($result);
    }

    public function refreshTokens(Request $request): Response
    {
        $body = $request->body();
        $tokens = $this->auth->refreshTokens(
            rawRefreshToken: (string)$body['refresh_token'],
            deviceId: isset($body['device_id']) ? (string)$body['device_id'] : null,
            appVersion: isset($body['app_version']) ? (string)$body['app_version'] : null
        );
        return Response::ok($tokens);
    }

    public function logout(Request $request): Response
    {
        $this->auth->logout($request->auth());
        return Response::ok(['success' => true, 'message' => 'Logged out successfully.']);
    }

    public function changePassword(Request $request): Response
    {
        $body = $request->body();
        return Response::ok(
            $this->auth->changeAdminPassword(
                $request->auth(),
                (string)$body['current_password'],
                (string)$body['new_password']
            )
        );
    }

    public function getSession(Request $request): Response
    {
        $ctx = $request->auth();
        $payload = [
            'authenticated' => $ctx->isAuthenticated,
            'role' => $ctx->role,
            'user_id' => $ctx->userId,
            'is_super_admin' => $ctx->isSuperAdmin,
            'must_change_password' => $ctx->mustChangePassword,
            'platform' => $ctx->platform,
        ];
        if ($ctx->authMethod === 'cookie') {
            $payload['csrf_token'] = HttpSecurity::ensureCsrfToken();
        }
        return Response::ok($payload);
    }
}
