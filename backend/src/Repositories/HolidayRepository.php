<?php

declare(strict_types=1);

namespace App\Repositories;

use PDO;

/**
 * Prepared-statement repository for state-specific holidays across MariaDB/MySQL and SQLite.
 */
final class HolidayRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    /**
     * @return list<array{id: int, state_code: string, holiday_date: string, name: string}>
     */
    public function listByYear(int $year, ?string $stateCode = null): array
    {
        $start = sprintf('%04d-01-01', $year);
        $end = sprintf('%04d-12-31', $year);

        if ($stateCode !== null && trim($stateCode) !== '') {
            $stmt = $this->pdo->prepare(
                'SELECT id, state_code, holiday_date, name
                 FROM holidays
                 WHERE holiday_date BETWEEN ? AND ?
                   AND LOWER(state_code) = LOWER(?)
                 ORDER BY holiday_date ASC, state_code ASC'
            );
            $stmt->execute([$start, $end, trim($stateCode)]);
        } else {
            $stmt = $this->pdo->prepare(
                'SELECT id, state_code, holiday_date, name
                 FROM holidays
                 WHERE holiday_date BETWEEN ? AND ?
                 ORDER BY holiday_date ASC, state_code ASC'
            );
            $stmt->execute([$start, $end]);
        }

        $items = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $items[] = [
                'id' => (int)$row['id'],
                'state_code' => (string)$row['state_code'],
                'holiday_date' => (string)$row['holiday_date'],
                'name' => (string)$row['name'],
            ];
        }

        return $items;
    }

    /**
     * @return list<string>
     */
    public function listDistinctStates(int $year): array
    {
        $start = sprintf('%04d-01-01', $year);
        $end = sprintf('%04d-12-31', $year);

        $stmt = $this->pdo->prepare(
            'SELECT DISTINCT state_code FROM holidays WHERE holiday_date BETWEEN ? AND ? ORDER BY state_code ASC'
        );
        $stmt->execute([$start, $end]);

        return array_values(array_map(static fn ($v): string => (string)$v, $stmt->fetchAll(PDO::FETCH_COLUMN)));
    }

    public function countForYear(int $year): int
    {
        $start = sprintf('%04d-01-01', $year);
        $end = sprintf('%04d-12-31', $year);

        $stmt = $this->pdo->prepare('SELECT COUNT(*) FROM holidays WHERE holiday_date BETWEEN ? AND ?');
        $stmt->execute([$start, $end]);

        return (int)$stmt->fetchColumn();
    }

    /**
     * Return O(1)-indexed map of YYYY-MM-DD => Holiday Name for a given state and date range.
     *
     * @return array<string, string>
     */
    public function getStateHolidayMap(string $stateCode, string $startDate, string $endDate): array
    {
        if (trim($stateCode) === '') {
            return [];
        }

        $stmt = $this->pdo->prepare(
            'SELECT holiday_date, name
             FROM holidays
             WHERE LOWER(state_code) = LOWER(?) AND holiday_date BETWEEN ? AND ?
             ORDER BY holiday_date ASC'
        );
        $stmt->execute([trim($stateCode), $startDate, $endDate]);

        $map = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $map[(string)$row['holiday_date']] = (string)$row['name'];
        }

        return $map;
    }

    public function deleteYear(int $year): void
    {
        $start = sprintf('%04d-01-01', $year);
        $end = sprintf('%04d-12-31', $year);

        $stmt = $this->pdo->prepare('DELETE FROM holidays WHERE holiday_date BETWEEN ? AND ?');
        $stmt->execute([$start, $end]);
    }

    /**
     * Insert or update a holiday row. Returns true if inserted new, false if existing row updated.
     */
    public function upsertHoliday(string $stateCode, string $holidayDate, string $name): bool
    {
        $existsStmt = $this->pdo->prepare(
            'SELECT id FROM holidays WHERE state_code = ? AND holiday_date = ? LIMIT 1'
        );
        $existsStmt->execute([$stateCode, $holidayDate]);
        $existingId = $existsStmt->fetchColumn();

        if ($existingId !== false) {
            $upd = $this->pdo->prepare('UPDATE holidays SET name = ? WHERE id = ?');
            $upd->execute([$name, (int)$existingId]);
            return false;
        }

        $ins = $this->pdo->prepare(
            'INSERT INTO holidays (state_code, holiday_date, name) VALUES (?, ?, ?)'
        );
        $ins->execute([$stateCode, $holidayDate, $name]);
        return true;
    }
}
