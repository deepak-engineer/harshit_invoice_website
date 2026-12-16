<?php

declare(strict_types=1);

/**
 * Scheduled CLI job (00:10 IST daily):
 * Moves stale OPEN (and legacy WORKING) attendance records from prior IST dates to PENDING_REVIEW.
 */

/** @var PDO $pdo */
$pdo = require __DIR__ . '/bootstrap.php';

use App\Auth\SessionRepository;
use App\Repositories\AttendanceRepository;
use App\Repositories\HolidayRepository;
use App\Repositories\PayrollRepository;
use App\Services\AttendanceService;
use App\Services\PayrollService;

$auditRepo = new SessionRepository($pdo);
$attRepo = new AttendanceRepository($pdo);
$payRepo = new PayrollRepository($pdo);
$holRepo = new HolidayRepository($pdo);
$payrollService = new PayrollService($payRepo, $holRepo, $auditRepo, $attRepo);
$attService = new AttendanceService($attRepo, $payRepo, $payrollService, $auditRepo);

$transitioned = $attService->closeStaleOpenRecords();
$istNow = (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m-d H:i:s P');

echo "[{$istNow}] Transitioned {$transitioned} stale OPEN/WORKING attendance record(s) to PENDING_REVIEW.\n";
exit(0);
