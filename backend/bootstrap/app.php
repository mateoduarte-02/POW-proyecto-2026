<?php

use App\Http\Middleware\EnsureUserIsActive;
use App\Support\DomainRuleException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        $middleware->alias(['active' => EnsureUserIsActive::class]);
        // API sin pantallas de login del lado servidor: nunca redirigir a una ruta 'login'.
        $middleware->redirectGuestsTo('/');
    })
    ->withExceptions(function (Exceptions $exceptions) {
        // Toda la API responde JSON, también en errores.
        $exceptions->shouldRenderJsonWhen(fn (Request $r) => $r->is('api/*') || $r->expectsJson());

        $exceptions->render(function (DomainRuleException $e, Request $r) {
            return response()->json([
                'message' => $e->getMessage(),
                'code' => $e->ruleCode,
                'details' => $e->details,
            ], 422);
        });

        $exceptions->render(function (AuthenticationException $e, Request $r) {
            if ($r->is('api/*')) {
                return response()->json(['message' => 'Sesión vencida o no iniciada.', 'code' => 'unauthenticated'], 401);
            }
        });

        $exceptions->render(function (NotFoundHttpException $e, Request $r) {
            if ($r->is('api/*') && $e->getPrevious() instanceof ModelNotFoundException) {
                return response()->json(['message' => 'Recurso inexistente.', 'code' => 'not_found'], 404);
            }
        });
    })->create();
