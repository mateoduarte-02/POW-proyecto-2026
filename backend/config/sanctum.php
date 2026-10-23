<?php

return [
    // La API usa solo tokens Bearer; no hay dominios con cookies de sesión.
    'stateful' => [],

    'guard' => ['web'],

    // Minutos de vida del token (8 horas). El cliente además cierra la sesión
    // tras 30 minutos de inactividad.
    'expiration' => (int) env('SANCTUM_EXPIRATION', 480),

    'token_prefix' => env('SANCTUM_TOKEN_PREFIX', 'unlpam_'),

    'middleware' => [
        'authenticate_session' => Laravel\Sanctum\Http\Middleware\AuthenticateSession::class,
        'encrypt_cookies' => Illuminate\Cookie\Middleware\EncryptCookies::class,
        'validate_csrf_token' => Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class,
    ],
];
