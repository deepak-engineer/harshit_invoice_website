<?php

declare(strict_types=1);

require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../mail_helper.php';

use App\Auth\AuthService;
use App\Http\Request;
use App\Http\Response;
use App\Http\V1Application;
use App\Security\HttpSecurity;

// Shared mailer callback injects Resend email dispatch into AuthService without coupling App\ to legacy globals
$mailer = static function (string $toEmail, string $recipientName, string $otp): void {
    $htmlContent = buildCronsOtpEmailHtml([
        'otp' => $otp,
        'recipient_name' => $recipientName,
        'recipient_email' => $toEmail,
        'purpose' => 'login',
        'support_email' => 'contact@crons.online',
    ]);
    $textContent = "Hello {$recipientName},\n\nYour Crons Invoice login OTP code is: {$otp}\n\nThis code expires in 10 minutes. Never share it with anyone.\nSupport: contact@crons.online";

    $mailResult = sendResendEmail($toEmail, 'Crons Invoice - Login OTP', $htmlContent, $textContent);
    if (empty($mailResult['success'])) {
        error_log('v1 OTP email dispatch failed: HTTP ' . ($mailResult['http_code'] ?? 0));
    }
};

try {
    $request = Request::fromGlobals();
    $authService = new AuthService($pdo, null, $mailer);
    $app = new V1Application($pdo, $authService, true);
    $response = $app->handle($request, true);
    $response->send();
} catch (\App\Http\ApiException $e) {
    HttpSecurity::emitSecurityHeaders(true);
    HttpSecurity::enforceCors();
    Response::fromException($e)->send();
} catch (\Throwable $e) {
    error_log('Fatal v1 front controller error: ' . $e->getMessage());
    HttpSecurity::emitSecurityHeaders(true);
    Response::error(500, 'INTERNAL_ERROR', 'An internal server error occurred.')->send();
}
