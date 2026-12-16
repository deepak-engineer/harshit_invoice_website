<?php

declare(strict_types=1);

namespace Tests;

use App\Migrations\MigrationRunner;
use PDO;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class MigrationRunnerTest extends TestCase
{
    private string $tempDir;

    protected function setUp(): void
    {
        $this->tempDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'crons_mig_test_' . bin2hex(random_bytes(4));
        mkdir($this->tempDir, 0777, true);
    }

    protected function tearDown(): void
    {
        foreach (glob($this->tempDir . DIRECTORY_SEPARATOR . '*') ?: [] as $file) {
            @unlink($file);
        }
        @rmdir($this->tempDir);
    }

    public function testMigrationsAreIdempotentOnSecondRun(): void
    {
        file_put_contents(
            $this->tempDir . '/0001_init.sql',
            "CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL);\n"
        );
        file_put_contents(
            $this->tempDir . '/0002_add_col.sql',
            "ALTER TABLE items ADD COLUMN code TEXT;\n"
        );

        $pdo = new PDO('sqlite::memory:');
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $runner = new MigrationRunner($pdo);

        $first = $runner->migrateDirectory($this->tempDir);
        $this->assertSame(['0001_init.sql', '0002_add_col.sql'], $first['applied']);
        $this->assertSame([], $first['skipped']);

        $second = $runner->migrateDirectory($this->tempDir);
        $this->assertSame([], $second['applied']);
        $this->assertSame(['0001_init.sql', '0002_add_col.sql'], $second['skipped']);
    }

    public function testTamperedAppliedMigrationThrowsChecksumMismatch(): void
    {
        $path = $this->tempDir . '/0001_init.sql';
        file_put_contents($path, "CREATE TABLE t1 (id INTEGER PRIMARY KEY);\n");

        $pdo = new PDO('sqlite::memory:');
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $runner = new MigrationRunner($pdo);
        $runner->migrateDirectory($this->tempDir);

        file_put_contents($path, "CREATE TABLE t1 (id INTEGER PRIMARY KEY, extra TEXT);\n");

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Checksum mismatch');
        $runner->migrateDirectory($this->tempDir);
    }

    public function testRepositoryMigrationsContainNoPlaintextSeedsOrPasswordColumns(): void
    {
        $baseline = file_get_contents(__DIR__ . '/../migrations/0001_baseline_schema.sql');
        $this->assertNotFalse($baseline);
        $this->assertStringNotContainsString('plain_password', $baseline);
        $this->assertStringNotContainsString('INSERT INTO `admin_users`', $baseline);
    }
}
