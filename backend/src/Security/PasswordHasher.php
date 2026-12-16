<?php

declare(strict_types=1);

namespace App\Security;

use InvalidArgumentException;

/**
 * Centralized password hashing using Argon2id with automatic Bcrypt cost-12 fallback.
 */
final class PasswordHasher
{
    public const BCRYPT_COST = 12;

    /**
     * Determine preferred PHP password hashing algorithm and options.
     *
     * @return array{algo: string|int, options: array<string, int>}
     */
    public static function preferredAlgorithm(): array
    {
        if (defined('PASSWORD_ARGON2ID')) {
            return [
                'algo' => PASSWORD_ARGON2ID,
                'options' => [
                    'memory_cost' => 65536,
                    'time_cost' => 4,
                    'threads' => 1,
                ],
            ];
        }

        return [
            'algo' => PASSWORD_BCRYPT,
            'options' => [
                'cost' => self::BCRYPT_COST,
            ],
        ];
    }

    public static function hash(string $plainPassword): string
    {
        if ($plainPassword === '') {
            throw new InvalidArgumentException('Password cannot be empty.');
        }

        $spec = self::preferredAlgorithm();
        return password_hash($plainPassword, $spec['algo'], $spec['options']);
    }

    /**
     * Constant-time hash verification. Never accepts plaintext equality.
     */
    public static function verify(string $plainPassword, ?string $storedHash): bool
    {
        if ($storedHash === null || $storedHash === '' || !self::isRecognizedHash($storedHash)) {
            // Run dummy verification to avoid user/non-hash timing leakage
            password_verify($plainPassword, '$2y$12$invalidinvalidinvalidinvaliugn0V0h5z4I1p5xP5f4T5Y7O2R5x9K');
            return false;
        }

        return password_verify($plainPassword, $storedHash);
    }

    public static function needsRehash(string $storedHash): bool
    {
        if (!self::isRecognizedHash($storedHash)) {
            return true;
        }

        $spec = self::preferredAlgorithm();
        return password_needs_rehash($storedHash, $spec['algo'], $spec['options']);
    }

    public static function isRecognizedHash(?string $value): bool
    {
        if ($value === null || $value === '') {
            return false;
        }

        $info = password_get_info($value);
        return ($info['algo'] ?? null) !== null && ($info['algoName'] ?? 'unknown') !== 'unknown';
    }

    /**
     * Generate an unambiguous high-entropy temporary password for one-time admin display.
     */
    public static function generateTemporaryPassword(int $length = 16): string
    {
        if ($length < 12) {
            throw new InvalidArgumentException('Temporary password length must be at least 12.');
        }

        $upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        $lower = 'abcdefghijkmnpqrstuvwxyz';
        $digits = '23456789';
        $symbols = '!@#$%&*-_+=';
        $all = $upper . $lower . $digits . $symbols;

        $chars = [
            $upper[random_int(0, strlen($upper) - 1)],
            $lower[random_int(0, strlen($lower) - 1)],
            $digits[random_int(0, strlen($digits) - 1)],
            $symbols[random_int(0, strlen($symbols) - 1)],
        ];

        $maxIdx = strlen($all) - 1;
        for ($i = count($chars); $i < $length; $i++) {
            $chars[] = $all[random_int(0, $maxIdx)];
        }

        // Fisher-Yates shuffle using CSPRNG
        for ($i = count($chars) - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            [$chars[$i], $chars[$j]] = [$chars[$j], $chars[$i]];
        }

        return implode('', $chars);
    }
}
