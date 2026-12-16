<?php

declare(strict_types=1);

/**
 * CLI helper invoked by run_parity_check.mjs to run the authoritative PHP PayrollService
 * over an exported 3-month dataset and emit integer-paise results as JSON.
 */

require_once __DIR__ . '/../bootstrap.php';

use App\Auth\SessionRepository;
use App\Repositories\AttendanceRepository;
use App\Repositories\HolidayRepository;
use App\Repositories\PayrollRepository;
use App\Services\PayrollService;
use Tests\Support\TestV1Database;

$inputJson = stream_get_contents(STDIN);
$payload = json_decode($inputJson ?: '{}', true);
if (!is_array($payload)) {
    fwrite(STDERR, "Invalid JSON input.\n");
    exit(1);
}

$pdo = TestV1Database::createSqliteSchema();

foreach ($payload['holidays'] ?? [] as $h) {
    $pdo->prepare('INSERT OR IGNORE INTO holidays (state_code, holiday_date, name) VALUES (?, ?, ?)')
        ->execute([$h['state_code'], $h['holiday_date'], $h['name']]);
}

foreach ($payload['employees'] ?? [] as $e) {
    $pdo->prepare(
        'INSERT INTO employees (id, emp_id, name, email, daily_salary, status, is_active, joined_on, exited_on, holiday_state_code, state)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)'
    )->execute([
        $e['id'],
        $e['emp_id'],
        $e['name'],
        $e['email'],
        $e['daily_salary'],
        'ACTIVE',
        $e['joined_on'],
        $e['exited_on'],
        $e['state'],
        $e['state'],
    ]);

    foreach ($e['salary_history'] ?? [] as $sh) {
        $pdo->prepare('INSERT INTO employee_salary_history (employee_id, daily_paise, effective_from) VALUES (?, ?, ?)')
            ->execute([$e['id'], $sh['daily_paise'], $sh['effective_from']]);
    }
}

foreach ($payload['attendance'] ?? [] as $a) {
    $pdo->prepare('INSERT INTO attendance (employee_id, attendance_date, status, working_minutes) VALUES (?, ?, ?, ?)')
        ->execute([$a['employee_id'], $a['attendance_date'], $a['status'], $a['working_minutes'] ?? 0]);
}

$payRepo = new PayrollRepository($pdo);
$holRepo = new HolidayRepository($pdo);
$auditRepo = new SessionRepository($pdo);
$attRepo = new AttendanceRepository($pdo);
$payroll = new PayrollService($payRepo, $holRepo, $auditRepo, $attRepo);

$now = new DateTimeImmutable($payload['as_of_utc'] ?? '2026-11-05T06:00:00Z', new DateTimeZone('UTC'));

$results = [];
foreach ($payload['months'] ?? [] as $ym) {
    $summary = $payroll->getPayrollSummary($ym, null, $now);
    $results[$ym] = $summary['employees'];
}

echo json_encode($results, JSON_PRETTY_PRINT) . "\n";
