<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/** Server-Timing header + structured log for slow API calls (performance monitoring hook). */
class RequestTiming
{
    private const SLOW_MS = 800;

    public function handle(Request $request, Closure $next): Response
    {
        $start = microtime(true);
        $response = $next($request);
        $ms = (int) round((microtime(true) - $start) * 1000);
        $response->headers->set('Server-Timing', "app;dur=$ms");

        if ($ms >= self::SLOW_MS) {
            Log::warning('http.slow_request', [
                'method' => $request->method(),
                'route' => $request->route()?->uri(),
                'status' => $response->getStatusCode(),
                'duration_ms' => $ms,
            ]);
        }

        return $response;
    }
}
