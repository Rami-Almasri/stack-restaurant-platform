<?php

use App\Exceptions\ConfigurationException;
use App\Exceptions\DomainException;
use App\Http\Middleware\EnsureStaff;
use App\Http\Middleware\RequestTiming;
use App\Http\Middleware\SecurityHeaders;
use App\Http\Middleware\SetLocale;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withBroadcasting(__DIR__.'/../routes/channels.php', ['prefix' => 'api', 'middleware' => ['api', 'auth:sanctum']])
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(SecurityHeaders::class);
        $middleware->api(prepend: [RequestTiming::class], append: [SetLocale::class]);
        $middleware->alias(['staff' => EnsureStaff::class]);
        $middleware->trustProxies(at: '*');
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $json = fn (Request $r) => $r->is('api/*') || $r->expectsJson();
        $fail = fn (string $message, int $status, array $extra = []) => response()->json(['success' => false, 'message' => $message] + $extra, $status);

        $exceptions->render(function (ValidationException $e, Request $r) use ($json, $fail) {
            return $json($r) ? $fail($e->getMessage(), 422, ['errors' => $e->errors()]) : null;
        });
        $exceptions->render(function (ConfigurationException $e, Request $r) use ($fail) {
            return $fail($e->getMessage(), 422, ['code' => 'invalid_configuration', 'errors' => ['configuration' => array_column($e->issues, 'message')], 'issues' => $e->issues]);
        });
        $exceptions->render(function (DomainException $e, Request $r) use ($fail) {
            return $fail($e->getMessage(), $e->status, ['code' => $e->errorCode] + ($e->context ? ['context' => $e->context] : []));
        });
        $exceptions->render(function (AuthenticationException $e, Request $r) use ($json, $fail) {
            return $json($r) ? $fail('Please sign in to continue.', 401, ['code' => 'unauthenticated']) : null;
        });
        $exceptions->render(function (AuthorizationException $e, Request $r) use ($json, $fail) {
            return $json($r) ? $fail('You don\'t have permission to do that.', 403, ['code' => 'forbidden']) : null;
        });
        $exceptions->render(function (ThrottleRequestsException $e, Request $r) use ($json, $fail) {
            return $json($r) ? $fail('Too many attempts. Please wait a moment and try again.', 429, ['code' => 'too_many_requests'])->withHeaders($e->getHeaders()) : null;
        });
        $exceptions->render(function (NotFoundHttpException $e, Request $r) use ($json, $fail) {
            return $json($r) ? $fail($e->getPrevious() instanceof ModelNotFoundException ? 'Not found.' : ($e->getMessage() ?: 'Not found.'), 404, ['code' => 'not_found']) : null;
        });
        $exceptions->render(function (HttpExceptionInterface $e, Request $r) use ($json, $fail) {
            if (! $json($r)) {
                return null;
            }
            $status = $e->getStatusCode();

            return $fail($status === 403 ? ($e->getMessage() ?: 'Forbidden.') : ($e->getMessage() ?: 'Request failed.'), $status, ['code' => 'http_'.$status])->withHeaders($e->getHeaders());
        });
        $exceptions->render(function (\Throwable $e, Request $r) use ($json, $fail) {
            if (! $json($r)) {
                return null;
            }

            // Never leak internals in production; full trace goes to the log.
            return $fail(config('app.debug') ? $e->getMessage() : 'Something went wrong on our side. Please try again.', 500, ['code' => 'server_error']);
        });
        $exceptions->dontReport([DomainException::class, ConfigurationException::class]);
    })->create();
