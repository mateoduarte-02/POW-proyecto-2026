<?php

use App\Http\Controllers\Api\AgreementController;
use App\Http\Controllers\Api\AgreementRelationsController;
use App\Http\Controllers\Api\AlertController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CatalogController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\DocumentController;
use App\Http\Controllers\Api\OrganizationController;
use App\Http\Controllers\Api\PersonController;
use App\Http\Controllers\Api\RepresentativeController;
use App\Http\Controllers\Api\ReviewController;
use App\Http\Controllers\Api\ProfileController;
use App\Http\Controllers\Api\SigningController;
use App\Http\Controllers\Api\SyncController;
use App\Http\Controllers\Api\UserController;
use Illuminate\Support\Facades\Route;

/*
| API REST — Sistema de Gestión de Convenios UNLPam
| Todas las rutas, salvo el login, requieren token Bearer (Sanctum).
| La autorización por rol y unidad se valida en cada controlador (policies).
| Rutas públicas: login web/móvil y desafíos de verificación móvil.
*/

Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:login');
Route::post('/auth/mobile/login', [AuthController::class, 'mobileLogin'])->middleware('throttle:login');
Route::post('/auth/mfa/verify', [AuthController::class, 'verifyMfa'])->middleware('throttle:10,1');
Route::post('/auth/mobile/login/push', [AuthController::class, 'sendDeviceLoginPush'])->middleware('throttle:10,1');
Route::post('/auth/mobile/login/verify', [AuthController::class, 'verifyDeviceLogin'])->middleware('throttle:10,1');

Route::middleware(['auth:sanctum', 'active'])->group(function () {
    // Sesión
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::put('/auth/devices/credentials', [AuthController::class, 'updateDeviceCredentials']);
    Route::post('/auth/devices/credentials/reset', [AuthController::class, 'resetDeviceCredentials']);
    Route::get('/profile', [ProfileController::class, 'show']);
    Route::post('/profile/photo', [ProfileController::class, 'updatePhoto']);
    Route::get('/profile/photo', [ProfileController::class, 'photo'])->name('profile.photo');
    Route::put('/profile/signature', [ProfileController::class, 'updateSignature']);
    Route::delete('/profile/signature', [ProfileController::class, 'deleteSignature']);
    Route::get('/signatures/pending', [SigningController::class, 'pending']);

    // Catálogos
    Route::get('/units', [CatalogController::class, 'units']);
    Route::get('/catalog', [CatalogController::class, 'options']);

    // Usuarios
    Route::get('/users', [UserController::class, 'index']);
    Route::post('/users', [UserController::class, 'store']);
    Route::patch('/users/{user}', [UserController::class, 'update']);

    // Registros auxiliares
    Route::get('/parties', [OrganizationController::class, 'index']);
    Route::post('/parties', [OrganizationController::class, 'store']);
    Route::put('/parties/{party}', [OrganizationController::class, 'update']);
    Route::get('/representatives', [RepresentativeController::class, 'index']);
    Route::post('/representatives', [RepresentativeController::class, 'store']);
    Route::get('/people', [PersonController::class, 'index']);
    Route::post('/people', [PersonController::class, 'store']);

    // Convenios
    Route::get('/agreements/export', [AgreementController::class, 'export'])->middleware('throttle:10,1');
    Route::get('/agreements', [AgreementController::class, 'index']);
    Route::post('/agreements', [AgreementController::class, 'store'])->name('agreements.store');
    Route::get('/agreements/{agreement}', [AgreementController::class, 'show'])->name('agreements.show');
    Route::put('/agreements/{agreement}', [AgreementController::class, 'update'])->name('agreements.update');
    Route::post('/agreements/{agreement}/transition', [AgreementController::class, 'transition'])->name('agreements.transition');
    Route::get('/agreements/{agreement}/compliance', [AgreementController::class, 'compliance']);
    Route::post('/agreements/{agreement}/compliance-resolutions', [AgreementController::class, 'resolveCompliance']);
    Route::get('/agreements/{agreement}/audit', [AgreementController::class, 'audit']);
    Route::get('/agreements/{agreement}/qr', [AgreementController::class, 'qr']);
    Route::post('/agreements/{agreement}/qr/rotate', [AgreementController::class, 'rotateQr']);
    Route::get('/qr/{token}', [AgreementController::class, 'resolveQr'])->name('qr.resolve')->middleware('throttle:30,1');

    // Partes, personas y vínculos de un convenio
    Route::post('/agreements/{agreement}/parties', [AgreementRelationsController::class, 'storeParty']);
    Route::delete('/agreements/{agreement}/parties/{party}', [AgreementRelationsController::class, 'destroyParty']);
    Route::post('/agreements/{agreement}/people', [AgreementRelationsController::class, 'storePerson']);
    Route::delete('/agreements/{agreement}/people/{person}', [AgreementRelationsController::class, 'destroyPerson']);
    Route::get('/agreements/{agreement}/links', [AgreementRelationsController::class, 'links']);
    Route::post('/agreements/{agreement}/links', [AgreementRelationsController::class, 'storeLink']);
    Route::delete('/agreements/{agreement}/links/{link}', [AgreementRelationsController::class, 'destroyLink']);

    // Documentos
    Route::get('/agreements/{agreement}/documents', [DocumentController::class, 'index']);
    Route::post('/agreements/{agreement}/documents', [DocumentController::class, 'store'])->middleware('throttle:20,1');
    Route::post('/mobile/agreements/{agreement}/documents', [DocumentController::class, 'storeFromMobile'])->middleware('throttle:20,1');
    Route::get('/documents/{document}/download', [DocumentController::class, 'download']);

    // Revisión
    Route::get('/reviews', [ReviewController::class, 'queue']);
    Route::get('/agreements/{agreement}/observations', [ReviewController::class, 'index']);
    Route::post('/agreements/{agreement}/observations', [ReviewController::class, 'store']);
    Route::post('/mobile/agreements/{agreement}/observations', [ReviewController::class, 'storeMobile']);
    Route::post('/agreements/{agreement}/return', [ReviewController::class, 'returnForCorrection']);
    Route::post('/observations/{observation}/respond', [ReviewController::class, 'respond']);
    Route::post('/mobile/observations/{observation}/respond', [ReviewController::class, 'respondMobile']);
    Route::post('/observations/{observation}/resolve', [ReviewController::class, 'resolve']);

    // Panel y alertas
    Route::get('/dashboard', DashboardController::class);
    Route::get('/alerts', [AlertController::class, 'index']);
    Route::post('/alerts/read-all', [AlertController::class, 'readAll']);
    Route::post('/alerts/{alert}/read', [AlertController::class, 'read']);

    // Sincronización sin conexión
    Route::get('/sync/pull', [SyncController::class, 'pull']);
    Route::post('/sync/push', [SyncController::class, 'push']);
});
