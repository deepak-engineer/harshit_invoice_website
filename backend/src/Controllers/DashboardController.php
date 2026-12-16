<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\Request;
use App\Http\Response;
use App\Services\DashboardService;

/**
 * Thin v1 Admin Dashboard controller (zero SQL).
 */
final class DashboardController
{
    public function __construct(private readonly DashboardService $service)
    {
    }

    public function getOverview(Request $request): Response
    {
        return Response::ok($this->service->getOverview());
    }
}
