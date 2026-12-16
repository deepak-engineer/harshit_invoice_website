<?php

declare(strict_types=1);

namespace App\Migrations;

use PDO;
use RuntimeException;

/**
 * Forward-only, idempotent SQL migration runner backed by schema_migrations.
 */
final class MigrationRunner
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function ensureTrackingTable(): void
    {
        $driver = (string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'sqlite') {
            $this->pdo->exec(
                'CREATE TABLE IF NOT EXISTS schema_migrations (
                    version VARCHAR(255) PRIMARY KEY,
                    checksum CHAR(64) NOT NULL,
                    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )'
            );
            return;
        }

        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS `schema_migrations` (
                `version` VARCHAR(255) NOT NULL PRIMARY KEY,
                `checksum` CHAR(64) NOT NULL,
                `applied_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    /**
     * @return array<string, string> Map of applied version => sha256 checksum
     */
    public function getAppliedVersions(): array
    {
        $this->ensureTrackingTable();
        $stmt = $this->pdo->query('SELECT version, checksum FROM schema_migrations ORDER BY version ASC');
        $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
        $applied = [];
        foreach ($rows as $row) {
            $applied[(string)$row['version']] = (string)$row['checksum'];
        }
        return $applied;
    }

    /**
     * Apply all pending *.sql migrations in numeric lexical order.
     *
     * @return array{applied: list<string>, skipped: list<string>}
     */
    public function migrateDirectory(string $directory): array
    {
        if (!is_dir($directory)) {
            throw new RuntimeException("Migrations directory not found: {$directory}");
        }

        $files = glob(rtrim($directory, '/\\') . DIRECTORY_SEPARATOR . '*.sql') ?: [];
        sort($files, SORT_STRING);

        $appliedMap = $this->getAppliedVersions();
        $applied = [];
        $skipped = [];

        foreach ($files as $filePath) {
            $version = basename($filePath);
            if (!preg_match('/^\d{4}_[a-z0-9_]+\.sql$/', $version)) {
                throw new RuntimeException("Invalid migration filename format: {$version}");
            }

            $sql = file_get_contents($filePath);
            if ($sql === false) {
                throw new RuntimeException("Unable to read migration file: {$filePath}");
            }

            $checksum = hash('sha256', str_replace("\r\n", "\n", $sql));

            if (isset($appliedMap[$version])) {
                if (!hash_equals($appliedMap[$version], $checksum)) {
                    throw new RuntimeException(
                        "Checksum mismatch for already-applied migration {$version}. Forward-only migrations must never be edited after execution."
                    );
                }
                $skipped[] = $version;
                continue;
            }

            foreach (self::splitSqlStatements($sql) as $statement) {
                $stmt = $this->pdo->query($statement);
                if ($stmt !== false) {
                    if ($stmt->columnCount() > 0) {
                        $stmt->fetchAll();
                    }
                    $stmt->closeCursor();
                }
            }

            $ins = $this->pdo->prepare(
                'INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)'
            );
            $ins->execute([$version, $checksum]);
            $applied[] = $version;
        }

        return [
            'applied' => $applied,
            'skipped' => $skipped,
        ];
    }

    /**
     * Split SQL text into individual executable statements, respecting single/double quotes and comments.
     *
     * @return list<string>
     */
    public static function splitSqlStatements(string $sql): array
    {
        $statements = [];
        $buffer = '';
        $len = strlen($sql);
        $inSingleQuote = false;
        $inDoubleQuote = false;
        $inBacktick = false;
        $inLineComment = false;
        $inBlockComment = false;

        for ($i = 0; $i < $len; $i++) {
            $ch = $sql[$i];
            $next = ($i + 1 < $len) ? $sql[$i + 1] : '';

            if ($inLineComment) {
                if ($ch === "\n") {
                    $inLineComment = false;
                }
                continue;
            }

            if ($inBlockComment) {
                if ($ch === '*' && $next === '/') {
                    $inBlockComment = false;
                    $i++;
                }
                continue;
            }

            if (!$inSingleQuote && !$inDoubleQuote && !$inBacktick) {
                if ($ch === '-' && $next === '-') {
                    $inLineComment = true;
                    $i++;
                    continue;
                }
                if ($ch === '/' && $next === '*') {
                    $inBlockComment = true;
                    $i++;
                    continue;
                }
                if ($ch === ';') {
                    $trimmed = trim($buffer);
                    if ($trimmed !== '') {
                        $statements[] = $trimmed;
                    }
                    $buffer = '';
                    continue;
                }
            }

            if ($ch === "'" && !$inDoubleQuote && !$inBacktick) {
                if ($inSingleQuote && $next === "'") {
                    $buffer .= "''";
                    $i++;
                    continue;
                }
                $prev = $i > 0 ? $sql[$i - 1] : '';
                if ($prev !== '\\') {
                    $inSingleQuote = !$inSingleQuote;
                }
            } elseif ($ch === '"' && !$inSingleQuote && !$inBacktick) {
                $prev = $i > 0 ? $sql[$i - 1] : '';
                if ($prev !== '\\') {
                    $inDoubleQuote = !$inDoubleQuote;
                }
            } elseif ($ch === '`' && !$inSingleQuote && !$inDoubleQuote) {
                $inBacktick = !$inBacktick;
            }

            $buffer .= $ch;
        }

        $tail = trim($buffer);
        if ($tail !== '') {
            $statements[] = $tail;
        }

        return $statements;
    }
}
