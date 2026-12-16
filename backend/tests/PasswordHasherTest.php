<?php

declare(strict_types=1);

namespace Tests;

use App\Security\PasswordHasher;
use PHPUnit\Framework\TestCase;

final class PasswordHasherTest extends TestCase
{
    public function testPreferredAlgorithmUsesArgon2idOnPhp82(): void
    {
        $spec = PasswordHasher::preferredAlgorithm();
        $this->assertSame(PASSWORD_ARGON2ID, $spec['algo']);
        $this->assertSame(12, PasswordHasher::BCRYPT_COST);
    }

    public function testHashAndVerifyRoundTrip(): void
    {
        $hash = PasswordHasher::hash('Str0ng!TempPass#99');
        $this->assertStringStartsWith('$argon2id$', $hash);
        $this->assertTrue(PasswordHasher::verify('Str0ng!TempPass#99', $hash));
        $this->assertFalse(PasswordHasher::verify('WrongPass!', $hash));
    }

    public function testNeverAcceptsPlaintextEqualityOrLockMarker(): void
    {
        $this->assertFalse(PasswordHasher::isRecognizedHash('plaintext-secret'));
        $this->assertFalse(PasswordHasher::verify('plaintext-secret', 'plaintext-secret'));
        $this->assertFalse(PasswordHasher::verify('!LOCKED_RESET_REQUIRED!', '!LOCKED_RESET_REQUIRED!'));
        $this->assertFalse(PasswordHasher::verify('anything', ''));
        $this->assertFalse(PasswordHasher::verify('anything', null));
    }

    public function testNeedsRehashDetectsLegacyBcrypt(): void
    {
        $legacyBcrypt = password_hash('LegacyPassword123', PASSWORD_BCRYPT, ['cost' => 10]);
        $this->assertTrue(PasswordHasher::isRecognizedHash($legacyBcrypt));
        $this->assertTrue(PasswordHasher::needsRehash($legacyBcrypt));

        $modernHash = PasswordHasher::hash('ModernPassword123!');
        $this->assertFalse(PasswordHasher::needsRehash($modernHash));
    }

    public function testGenerateTemporaryPasswordComplexityAndUniqueness(): void
    {
        $p1 = PasswordHasher::generateTemporaryPassword(16);
        $p2 = PasswordHasher::generateTemporaryPassword(16);

        $this->assertSame(16, strlen($p1));
        $this->assertNotSame($p1, $p2);
        $this->assertMatchesRegularExpression('/[A-Z]/', $p1);
        $this->assertMatchesRegularExpression('/[a-z]/', $p1);
        $this->assertMatchesRegularExpression('/[0-9]/', $p1);
        $this->assertMatchesRegularExpression('/[!@#$%&*\-_+=]/', $p1);
    }
}
