<?php

declare(strict_types=1);

namespace Tests;

use PHPUnit\Framework\TestCase;

final class Phase0IntegrationTest extends TestCase
{
    public function testSetupAndMaintenanceScriptsReturnHttp403OverHttp(): void
    {
        $docRoot = realpath(__DIR__ . '/../public');
        $this->assertNotFalse($docRoot);

        // Pick an ephemeral free local port
        $sock = stream_socket_server('tcp://127.0.0.1:0', $errno, $errstr);
        $this->assertNotFalse($sock, "Failed to bind temporary socket: {$errstr}");
        $addr = stream_socket_get_name($sock, false);
        fclose($sock);
        $port = (int)explode(':', (string)$addr)[1];

        $cmd = sprintf(
            '%s -S 127.0.0.1:%d -t %s',
            escapeshellarg(PHP_BINARY),
            $port,
            escapeshellarg((string)$docRoot)
        );

        $descriptors = [
            0 => ['pipe', 'r'],
            1 => ['pipe', 'w'],
            2 => ['pipe', 'w'],
        ];
        $proc = proc_open($cmd, $descriptors, $pipes, dirname((string)$docRoot));
        $this->assertIsResource($proc);

        try {
            // Wait up to 3 seconds for built-in HTTP server to accept connections
            $ready = false;
            for ($i = 0; $i < 30; $i++) {
                $conn = @fsockopen('127.0.0.1', $port, $e1, $e2, 0.1);
                if ($conn !== false) {
                    fclose($conn);
                    $ready = true;
                    break;
                }
                usleep(100000);
            }
            $this->assertTrue($ready, 'Built-in PHP server failed to start in time.');

            $paths = [
                '/setup.php',
                '/import_sites.php',
                '/api/setup.php',
                '/api/run_update.php',
                '/api/update_security_schema.php',
                '/api/migrate_sites.php',
                '/api/migrate_security_forms.php',
                '/api/dump_employees.php',
                '/api/add_demo_sites.php',
                '/api/insert_dummy_sites.php',
            ];

            $ctx = stream_context_create([
                'http' => [
                    'method' => 'GET',
                    'ignore_errors' => true,
                    'timeout' => 3,
                ],
            ]);

            foreach ($paths as $path) {
                $body = file_get_contents("http://127.0.0.1:{$port}{$path}", false, $ctx);
                $statusLine = $http_response_header[0] ?? '';
                $this->assertStringContainsString('403', $statusLine, "Expected HTTP 403 for {$path}, got '{$statusLine}' with body '{$body}'");
            }
        } finally {
            foreach ($pipes as $pipe) {
                if (is_resource($pipe)) {
                    fclose($pipe);
                }
            }
            proc_terminate($proc);
            proc_close($proc);
        }
    }

    public function testHtaccessFilesEnforceDenialsAndSecurityHeaders(): void
    {
        $root = realpath(__DIR__ . '/../..');
        $this->assertNotFalse($root);

        $backendHta = file_get_contents($root . '/backend/.htaccess');
        $this->assertNotFalse($backendHta);
        $this->assertStringContainsString('Require all denied', $backendHta);

        $invHta = file_get_contents($root . '/backend/public/.htaccess');
        $this->assertNotFalse($invHta);
        $this->assertStringContainsString('setup|import_sites|run_update|update_.*|migrate_.*|dump_.*', $invHta);
        $this->assertStringContainsString('Require all denied', $invHta);

        $apiHta = file_get_contents($root . '/backend/public/api/.htaccess');
        $this->assertNotFalse($apiHta);
        $this->assertStringContainsString('setup|run_update|update_.*|migrate_.*|dump_.*', $apiHta);
        $this->assertStringContainsString('[F,L', $apiHta);

        $rootHta = file_get_contents($root . '/.htaccess');
        $this->assertNotFalse($rootHta);
        $this->assertStringContainsString('^api/v1(/.*)?$', $rootHta);
        $this->assertStringContainsString('backend/public/api/v1/index.php', $rootHta);

        $webHta = file_get_contents($root . '/web/public/.htaccess');
        $this->assertNotFalse($webHta);
        $this->assertStringContainsString('Content-Security-Policy', $webHta);
        $this->assertStringContainsString('Permissions-Policy "geolocation=(self)"', $webHta);
        $this->assertStringContainsString('Strict-Transport-Security', $webHta);
        $this->assertStringContainsString('X-Content-Type-Options "nosniff"', $webHta);
        $this->assertStringContainsString('Referrer-Policy "strict-origin-when-cross-origin"', $webHta);
        $this->assertStringContainsString('/invoice_backend/api/v1/index.php', $webHta);
    }

    public function testApiSourceHasZeroPlaintextPasswordQueriesOrLegacyFallback(): void
    {
        $root = realpath(__DIR__ . '/../public/api');
        $this->assertNotFalse($root);

        foreach (['index.php', 'auth.php', 'superadmin_routes.php', 'attendance_routes.php', 'mail_helper.php', 'db.php'] as $file) {
            $contents = file_get_contents($root . '/' . $file);
            $this->assertNotFalse($contents);
            $this->assertStringNotContainsString('plain_password', $contents, "Found plain_password in {$file}");
            $this->assertStringNotContainsString('getDefaultResendKey', $contents, "Found hardcoded resend key helper in {$file}");
            $this->assertStringNotContainsString("password === \$user['password_hash']", $contents, "Found plaintext password equality branch in {$file}");
            $this->assertStringNotContainsString('employees\/(\d+)\/password', $contents, "Found employee password reset route in {$file}");
            if ($file === 'attendance_routes.php') {
                $this->assertStringNotContainsString('reset-password', $contents, "Found employee reset-password route in {$file}");
            }
        }
    }
}
