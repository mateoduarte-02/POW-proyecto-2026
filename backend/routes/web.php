<?php

use Illuminate\Support\Facades\Route;

// La interfaz vive en el cliente web (Next.js) y en la app móvil.
Route::get('/', fn () => response()->json([
    'name' => 'API — Sistema de Gestión de Convenios UNLPam',
    'docs' => '/docs/api.md en el repositorio',
]));
