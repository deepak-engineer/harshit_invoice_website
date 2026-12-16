<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Forbidden: schema updates are CLI-only. Use php backend/bin/migrate.php']);
    exit;
}

require_once __DIR__ . '/../../backend/bin/migrate.php';
