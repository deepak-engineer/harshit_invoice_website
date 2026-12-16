<?php

declare(strict_types=1);

require_once __DIR__ . '/../../invoice_backend/vendor/autoload.php';

spl_autoload_register(static function (string $class): void {
    $map = [
        'App\\' => __DIR__ . '/../src/',
        'Tests\\' => __DIR__ . '/',
    ];
    foreach ($map as $prefix => $baseDir) {
        if (!str_starts_with($class, $prefix)) {
            continue;
        }
        $relative = str_replace('\\', DIRECTORY_SEPARATOR, substr($class, strlen($prefix))) . '.php';
        $candidate = $baseDir . $relative;
        if (is_file($candidate)) {
            require_once $candidate;
            return;
        }
    }
});
