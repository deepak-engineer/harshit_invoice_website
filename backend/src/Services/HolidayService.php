<?php

declare(strict_types=1);

namespace App\Services;

use App\Auth\SessionRepository;
use App\Http\ApiException;
use App\Repositories\HolidayRepository;
use DateTimeImmutable;
use DateTimeZone;
use Throwable;

/**
 * Holiday calendar queries, CSV bulk import, and Dec-1 missing-next-year alert logic.
 */
final class HolidayService
{
    public function __construct(
        private readonly HolidayRepository $holidays,
        private readonly SessionRepository $auditRepo
    ) {
    }

    /**
     * @return array{
     *   year: int,
     *   state_code: string|null,
     *   states: list<string>,
     *   holidays: list<array{id: int, state_code: string, holiday_date: string, name: string}>,
     *   missing_next_year_alert: array{show_alert: bool, target_year: int, message: string}
     * }
     */
    public function listHolidays(int $year, ?string $stateCode = null, ?DateTimeImmutable $nowUtc = null): array
    {
        $normalizedState = ($stateCode !== null && trim($stateCode) !== '') ? trim($stateCode) : null;

        return [
            'year' => $year,
            'state_code' => $normalizedState,
            'states' => $this->holidays->listDistinctStates($year),
            'holidays' => $this->holidays->listByYear($year, $normalizedState),
            'missing_next_year_alert' => $this->buildMissingNextYearAlert($nowUtc),
        ];
    }

    /**
     * Warn admins starting December 1 (IST) when next year's state holidays are not yet seeded.
     *
     * @return array{show_alert: bool, target_year: int, message: string}
     */
    public function buildMissingNextYearAlert(?DateTimeImmutable $nowUtc = null): array
    {
        $nowIst = ($nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('Asia/Kolkata'));

        $month = (int)$nowIst->format('n');
        $nextYear = (int)$nowIst->format('Y') + 1;
        $nextYearCount = $this->holidays->countForYear($nextYear);
        $showAlert = ($month >= 12) && ($nextYearCount === 0);

        return [
            'show_alert' => $showAlert,
            'target_year' => $nextYear,
            'message' => $showAlert
                ? "Holidays for {$nextYear} are not configured yet. Upload the {$nextYear} state holiday CSV before Jan 1."
                : '',
        ];
    }

    /**
     * Parse and import `state_code,holiday_date,name` CSV rows transactionally.
     *
     * @return array{success: bool, imported: int, updated: int, skipped: int, errors: list<string>}
     */
    public function importCsv(string $csvContent, ?int $replaceYear, int $actorAdminId): array
    {
        $lines = preg_split("/\r\n|\n|\r/", trim($csvContent)) ?: [];
        if ($lines === []) {
            throw new ApiException(422, 'EMPTY_CSV', 'CSV payload contained no lines.');
        }

        $parsedRows = [];
        $errors = [];
        $skipped = 0;

        foreach ($lines as $idx => $line) {
            $lineNo = $idx + 1;
            $trimmed = trim($line);
            if ($trimmed === '') {
                continue;
            }

            $cols = str_getcsv($trimmed);
            if (count($cols) < 3) {
                $errors[] = "Line {$lineNo}: expected 3 columns (state_code,holiday_date,name).";
                $skipped++;
                continue;
            }

            $col0 = trim((string)$cols[0]);
            $col1 = trim((string)$cols[1]);
            $col2 = trim((string)$cols[2]);

            // Allow optional header row
            if (
                $lineNo === 1
                && (
                    in_array(strtolower($col0), ['state', 'state_code'], true)
                    || in_array(strtolower($col1), ['date', 'holiday_date'], true)
                )
            ) {
                continue;
            }

            if ($col0 === '' || strlen($col0) > 100) {
                $errors[] = "Line {$lineNo}: invalid state_code.";
                $skipped++;
                continue;
            }

            $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $col1);
            if (!$dt || $dt->format('Y-m-d') !== $col1) {
                $errors[] = "Line {$lineNo}: holiday_date '{$col1}' must be YYYY-MM-DD.";
                $skipped++;
                continue;
            }

            if ($col2 === '' || strlen($col2) > 255) {
                $errors[] = "Line {$lineNo}: invalid holiday name.";
                $skipped++;
                continue;
            }

            if ($replaceYear !== null && (int)$dt->format('Y') !== $replaceYear) {
                $errors[] = "Line {$lineNo}: date '{$col1}' does not match replace_year {$replaceYear}.";
                $skipped++;
                continue;
            }

            $parsedRows[] = [
                'state_code' => $col0,
                'holiday_date' => $col1,
                'name' => $col2,
            ];
        }

        if ($parsedRows === []) {
            throw new ApiException(422, 'INVALID_HOLIDAY_CSV', 'No valid holiday rows found in CSV.', [
                'csv' => $errors[0] ?? 'No valid rows.',
            ]);
        }

        $pdo = $this->holidays->pdo();
        $startedTx = !$pdo->inTransaction();
        if ($startedTx) {
            $pdo->beginTransaction();
        }

        $imported = 0;
        $updated = 0;
        try {
            if ($replaceYear !== null) {
                $this->holidays->deleteYear($replaceYear);
            }

            foreach ($parsedRows as $row) {
                $inserted = $this->holidays->upsertHoliday($row['state_code'], $row['holiday_date'], $row['name']);
                if ($inserted) {
                    $imported++;
                } else {
                    $updated++;
                }
            }

            $this->auditRepo->recordAuditLog(
                $actorAdminId,
                'HOLIDAYS_CSV_IMPORTED',
                'HOLIDAYS',
                $replaceYear ?? 0,
                null,
                json_encode([
                    'replace_year' => $replaceYear,
                    'imported' => $imported,
                    'updated' => $updated,
                    'skipped' => $skipped,
                ]) ?: null
            );

            if ($startedTx) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        return [
            'success' => true,
            'imported' => $imported,
            'updated' => $updated,
            'skipped' => $skipped,
            'errors' => $errors,
        ];
    }
}
