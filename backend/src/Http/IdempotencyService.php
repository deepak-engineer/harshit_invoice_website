<?php

declare(strict_types=1);

namespace App\Http;

use DateTimeImmutable;
use DateTimeZone;
use PDO;

/**
 * Idempotency-Key store for POST record-creation endpoints.
 */
final class IdempotencyService
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    /**
     * @param callable(): Response $executor
     */
    public function execute(Request $request, string $actorKey, callable $executor): Response
    {
        $key = $request->idempotencyKey();
        if ($key === null) {
            return $executor();
        }

        if (strlen($key) < 8 || strlen($key) > 128) {
            throw new ApiException(
                422,
                'VALIDATION_ERROR',
                'Invalid Idempotency-Key header.',
                ['Idempotency-Key' => 'Length must be between 8 and 128 characters.']
            );
        }

        $nowUtc = new DateTimeImmutable('now', new DateTimeZone('UTC'));
        $nowStr = $nowUtc->format('Y-m-d H:i:s');
        $expiresStr = $nowUtc->modify('+24 hours')->format('Y-m-d H:i:s');

        $payload = $request->body();
        self::recursiveKsort($payload);
        $requestHash = hash('sha256', (string)json_encode($payload, JSON_UNESCAPED_SLASHES));

        $lookup = $this->pdo->prepare(
            'SELECT id, request_hash, response_status, response_body, expires_at
             FROM idempotency_keys
             WHERE actor_key = ? AND method = ? AND route_path = ? AND idempotency_key = ?'
        );
        $lookup->execute([$actorKey, $request->method, $request->path, $key]);
        $existing = $lookup->fetch(PDO::FETCH_ASSOC);

        if ($existing) {
            if ((string)$existing['expires_at'] <= $nowStr) {
                $this->pdo->prepare('DELETE FROM idempotency_keys WHERE id = ?')->execute([$existing['id']]);
            } elseif (!hash_equals((string)$existing['request_hash'], $requestHash)) {
                throw new ApiException(
                    409,
                    'IDEMPOTENCY_CONFLICT',
                    'Idempotency-Key already used with a different request payload.'
                );
            } elseif ($existing['response_status'] !== null) {
                $decoded = json_decode((string)$existing['response_body'], true);
                return new Response(
                    (int)$existing['response_status'],
                    $decoded ?? [],
                    ['X-Idempotent-Replay' => 'true']
                );
            }
        }

        $response = $executor();

        if ($response->statusCode >= 200 && $response->statusCode < 300) {
            $save = $this->pdo->prepare(
                'INSERT INTO idempotency_keys (actor_key, method, route_path, idempotency_key, request_hash, response_status, response_body, created_at, expires_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $save->execute([
                $actorKey,
                $request->method,
                $request->path,
                $key,
                $requestHash,
                $response->statusCode,
                json_encode($response->payload, JSON_UNESCAPED_SLASHES),
                $nowStr,
                $expiresStr,
            ]);
        }

        return $response;
    }

    /**
     * @param array<mixed> $data
     */
    private static function recursiveKsort(array &$data): void
    {
        if (!array_is_list($data)) {
            ksort($data);
        }
        foreach ($data as &$value) {
            if (is_array($value)) {
                self::recursiveKsort($value);
            }
        }
    }
}
