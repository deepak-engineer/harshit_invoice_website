<?php

declare(strict_types=1);

namespace App\Repositories;

use App\Config\EnvLoader;
use DateTimeImmutable;
use DateTimeZone;
use PDO;

final class AppSettingsRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    /**
     * @return array{
     *   min_app_version: string,
     *   maintenance: bool,
     *   maintenance_message: string,
     *   server_time: string,
     *   map_tile_url: ?string,
     *   map_attribution: ?string,
     *   location_retention_days: int
     * }
     */
    public function getAppConfig(): array
    {
        $map = [];
        try {
            $stmt = $this->pdo->query('SELECT setting_key, setting_value FROM app_settings');
            if ($stmt !== false) {
                foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
                    $map[(string)$row['setting_key']] = (string)$row['setting_value'];
                }
            }
        } catch (\Throwable $e) {
            // Fall back safely to env/defaults if settings table not yet seeded
        }

        $minVersion = EnvLoader::get('APP_MIN_VERSION') ?? ($map['min_app_version'] ?? '1.0.0');
        $maintRaw = EnvLoader::get('APP_MAINTENANCE') ?? ($map['maintenance'] ?? 'false');
        $maintMsg = EnvLoader::get('APP_MAINTENANCE_MESSAGE') ?? ($map['maintenance_message'] ?? '');
        $tileUrl = EnvLoader::get('MAP_TILE_URL');
        $tileAttr = EnvLoader::get('MAP_TILE_ATTRIBUTION');
        $retentionRaw = $map['location_retention_days'] ?? EnvLoader::get('LOCATION_RETENTION_DAYS', '60');
        $retentionDays = max(1, (int)$retentionRaw);

        return [
            'min_app_version' => $minVersion,
            'maintenance' => in_array(strtolower(trim($maintRaw)), ['1', 'true', 'yes', 'on'], true),
            'maintenance_message' => $maintMsg,
            'server_time' => (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format(DATE_ATOM),
            'map_tile_url' => ($tileUrl !== null && trim($tileUrl) !== '') ? trim($tileUrl) : null,
            'map_attribution' => ($tileAttr !== null && trim($tileAttr) !== '') ? trim($tileAttr) : null,
            'location_retention_days' => $retentionDays,
        ];
    }
}
