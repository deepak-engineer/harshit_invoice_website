<?php

declare(strict_types=1);

namespace App\Http;

use DateTimeImmutable;

/**
 * Schema validator backed by docs/openapi.yaml definitions; strictly rejects unknown fields.
 */
final class InputValidator
{
    /**
     * Validate request payload against declarative field specs and reject unknown keys.
     *
     * @param array<string, mixed> $input
     * @param array{
     *   required?: list<string>,
     *   fields: array<string, array{
     *     type: 'string'|'int'|'number'|'bool'|'email'|'date'|'array'|'object',
     *     minLength?: int,
     *     maxLength?: int,
     *     min?: int|float,
     *     max?: int|float,
     *     enum?: list<string>,
     *     pattern?: string,
     *     trim?: bool,
     *     nullable?: bool
     *   }>
     * } $schema
     * @return array<string, mixed> Sanitized input matching schema
     */
    public static function validate(array $input, array $schema): array
    {
        $fieldsSpec = $schema['fields'];
        $required = $schema['required'] ?? [];
        $errors = [];

        foreach ($input as $key => $_) {
            if (!array_key_exists((string)$key, $fieldsSpec)) {
                $errors[(string)$key] = 'Unknown field is not allowed by schema.';
            }
        }

        foreach ($required as $reqField) {
            if (!array_key_exists($reqField, $input) || $input[$reqField] === null || $input[$reqField] === '') {
                $errors[$reqField] = 'Field is required.';
            }
        }

        if ($errors !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Request validation failed.', $errors);
        }

        $sanitized = [];
        foreach ($input as $key => $rawVal) {
            $spec = $fieldsSpec[(string)$key];
            if ($rawVal === null) {
                if (!empty($spec['nullable'])) {
                    $sanitized[(string)$key] = null;
                    continue;
                }
                $errors[(string)$key] = 'Field cannot be null.';
                continue;
            }

            $val = $rawVal;
            switch ($spec['type']) {
                case 'string':
                case 'email':
                case 'date':
                    if (!is_string($val)) {
                        $errors[(string)$key] = 'Must be a string.';
                        break;
                    }
                    if ($spec['trim'] ?? true) {
                        $val = trim($val);
                    }
                    $len = strlen($val);
                    if (isset($spec['minLength']) && $len < $spec['minLength']) {
                        $errors[(string)$key] = "Must be at least {$spec['minLength']} characters.";
                    }
                    if (isset($spec['maxLength']) && $len > $spec['maxLength']) {
                        $errors[(string)$key] = "Must be at most {$spec['maxLength']} characters.";
                    }
                    if ($spec['type'] === 'email' && !filter_var($val, FILTER_VALIDATE_EMAIL)) {
                        $errors[(string)$key] = 'Must be a valid email address.';
                    }
                    if ($spec['type'] === 'date') {
                        $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $val);
                        if (!$dt || $dt->format('Y-m-d') !== $val) {
                            $errors[(string)$key] = 'Must be a valid YYYY-MM-DD date.';
                        }
                    }
                    if (isset($spec['enum']) && !in_array($val, $spec['enum'], true)) {
                        $errors[(string)$key] = 'Invalid enum value.';
                    }
                    if (isset($spec['pattern']) && preg_match($spec['pattern'], $val) !== 1) {
                        $errors[(string)$key] = 'Invalid format.';
                    }
                    break;

                case 'int':
                    if (!is_int($val)) {
                        $errors[(string)$key] = 'Must be an integer.';
                        break;
                    }
                    if (isset($spec['min']) && $val < $spec['min']) {
                        $errors[(string)$key] = "Must be >= {$spec['min']}.";
                    }
                    if (isset($spec['max']) && $val > $spec['max']) {
                        $errors[(string)$key] = "Must be <= {$spec['max']}.";
                    }
                    break;

                case 'number':
                    if ((!is_int($val) && !is_float($val)) || (is_float($val) && !is_finite($val))) {
                        $errors[(string)$key] = 'Must be a finite number.';
                        break;
                    }
                    $numVal = (float)$val;
                    if (isset($spec['min']) && $numVal < (float)$spec['min']) {
                        $errors[(string)$key] = "Must be >= {$spec['min']}.";
                    }
                    if (isset($spec['max']) && $numVal > (float)$spec['max']) {
                        $errors[(string)$key] = "Must be <= {$spec['max']}.";
                    }
                    break;

                case 'bool':
                    if (!is_bool($val)) {
                        $errors[(string)$key] = 'Must be a boolean.';
                    }
                    break;

                case 'array':
                    if (!is_array($val) || ($val !== [] && !array_is_list($val))) {
                        $errors[(string)$key] = 'Must be a JSON array.';
                    }
                    break;

                case 'object':
                    if (!is_array($val)) {
                        $errors[(string)$key] = 'Must be a JSON object.';
                    }
                    break;
            }

            $sanitized[(string)$key] = $val;
        }

        if ($errors !== []) {
            throw new ApiException(422, 'VALIDATION_ERROR', 'Request validation failed.', $errors);
        }

        return $sanitized;
    }
}
