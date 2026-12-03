<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Picks en/ar from ?lang, the user's preference, or Accept-Language. */
class SetLocale
{
    public function handle(Request $request, Closure $next): Response
    {
        $supported = config('stack.supported_locales');
        $locale = $request->query('lang')
            ?? $request->user()?->locale
            ?? $request->getPreferredLanguage($supported);

        app()->setLocale(in_array($locale, $supported, true) ? $locale : config('app.fallback_locale'));

        $response = $next($request);
        $response->headers->set('Content-Language', app()->getLocale());

        return $response;
    }
}
