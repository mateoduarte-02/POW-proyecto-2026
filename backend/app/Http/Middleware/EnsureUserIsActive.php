<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Corta el acceso de usuarios desactivados aunque tengan un token vigente. */
class EnsureUserIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user() && ! $request->user()->active) {
            $request->user()->currentAccessToken()?->delete();
            return response()->json(['message' => 'Usuario desactivado.'], 403);
        }
        return $next($request);
    }
}
