<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\Request;
use App\Http\Response;
use App\Repositories\AppSettingsRepository;

final class AppConfigController
{
    public function __construct(private readonly AppSettingsRepository $settings)
    {
    }

    public function getConfig(Request $request): Response
    {
        return Response::ok($this->settings->getAppConfig());
    }
}
