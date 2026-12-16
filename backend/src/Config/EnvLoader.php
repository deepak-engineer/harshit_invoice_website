<?php

declare(strict_types=1);

namespace App\Config;

/**
 * Environment file loader prioritizing files outside the Apache webroot.
 */
final class EnvLoader
{
    /**
     * Load key=value pairs from the first readable .env candidate.
     *
     * @param list<string>|null $candidates
     * @return string|null Path loaded, or null if none found.
     */
    public static function load(?array $candidates = null): ?string
    {
        $envFileOverride = getenv('APP_ENV_FILE');
        $defaultCandidates = [];

        if (is_string($envFileOverride) && $envFileOverride !== '') {
            $defaultCandidates[] = $envFileOverride;
        }

        $packageRoot = dirname(__DIR__, 2);
        $repoRoot = dirname(__DIR__, 3);
        $aboveWebroot = dirname($repoRoot);

        // Priority 1: outside webroot / project root parent (Hostinger home / sibling config)
        $defaultCandidates[] = $aboveWebroot . DIRECTORY_SEPARATOR . 'crons_invoice.env';
        $defaultCandidates[] = $aboveWebroot . DIRECTORY_SEPARATOR . '.env';
        if (basename($repoRoot) !== 'public_html') {
            $defaultCandidates[] = $repoRoot . DIRECTORY_SEPARATOR . 'crons_invoice.env';
            $defaultCandidates[] = $repoRoot . DIRECTORY_SEPARATOR . '.env';
        }

        // Priority 2: backend package root (backend/.env or chrooted invoice_backend/.env)
        $defaultCandidates[] = $packageRoot . DIRECTORY_SEPARATOR . '.env';
        $defaultCandidates[] = $repoRoot . DIRECTORY_SEPARATOR . 'backend' . DIRECTORY_SEPARATOR . '.env';

        // Priority 3: webroot fallbacks (protected by public/.htaccess; only when outside-webroot is unavailable)
        $defaultCandidates[] = $repoRoot . DIRECTORY_SEPARATOR . 'backend' . DIRECTORY_SEPARATOR . 'public' . DIRECTORY_SEPARATOR . '.env';
        $defaultCandidates[] = $repoRoot . DIRECTORY_SEPARATOR . 'backend' . DIRECTORY_SEPARATOR . 'public' . DIRECTORY_SEPARATOR . 'api' . DIRECTORY_SEPARATOR . '.env';
        $defaultCandidates[] = $repoRoot . DIRECTORY_SEPARATOR . 'public_html' . DIRECTORY_SEPARATOR . 'invoice_backend' . DIRECTORY_SEPARATOR . '.env';
        $defaultCandidates[] = $repoRoot . DIRECTORY_SEPARATOR . 'invoice_backend' . DIRECTORY_SEPARATOR . '.env';

        foreach ($candidates ?? $defaultCandidates as $path) {
            if (self::parseFile($path)) {
                return $path;
            }
        }

        return null;
    }

    public static function parseFile(string $path): bool
    {
        if (!is_file($path) || !is_readable($path)) {
            return false;
        }

        $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (!is_array($lines)) {
            return false;
        }

        foreach ($lines as $idx => $line) {
            if ($idx === 0) {
                $line = (string)preg_replace('/^\xEF\xBB\xBF/', '', $line);
            }
            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '#') || !str_contains($trimmed, '=')) {
                continue;
            }

            [$name, $value] = explode('=', $trimmed, 2);
            $name = trim($name);
            $value = trim($value);
            if (strlen($value) >= 2 && (
                ($value[0] === '"' && $value[strlen($value) - 1] === '"') ||
                ($value[0] === "'" && $value[strlen($value) - 1] === "'")
            )) {
                $value = substr($value, 1, -1);
            }

            if (function_exists('putenv')) {
                @putenv(sprintf('%s=%s', $name, $value));
            }
            $_ENV[$name] = $value;
            $_SERVER[$name] = $value;
        }

        return true;
    }

    /**
     * @param string|list<string> $keys
     */
    public static function get(string|array $keys, ?string $default = null): ?string
    {
        foreach ((array)$keys as $key) {
            if (isset($_ENV[$key]) && $_ENV[$key] !== '') {
                return (string)$_ENV[$key];
            }
            if (isset($_SERVER[$key]) && $_SERVER[$key] !== '') {
                return (string)$_SERVER[$key];
            }
            $val = getenv($key);
            if ($val !== false && $val !== '') {
                return (string)$val;
            }
        }

        return $default;
    }
}
