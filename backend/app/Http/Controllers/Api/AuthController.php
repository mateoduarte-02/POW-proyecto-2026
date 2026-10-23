<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * Autenticación con tokens Bearer (Laravel Sanctum).
 *
 * Mecanismo equivalente a CSRF: la API no usa cookies de sesión, por lo que
 * un sitio de terceros no puede enviar peticiones autenticadas en nombre del
 * usuario. El token viaja solo en el encabezado Authorization y expira.
 */
class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:60'],
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! $user->active || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['email' => 'Correo o contraseña incorrectos.']);
        }

        $minutes = (int) config('sanctum.expiration', 480);
        $token = $user->createToken($data['device_name'] ?? 'web', ['*'], now()->addMinutes($minutes));

        auth()->setUser($user);
        Audit::log('auth.login', $user, ['device' => $data['device_name'] ?? 'web']);

        return response()->json([
            'token' => $token->plainTextToken,
            'expires_at' => $token->accessToken->expires_at?->toIso8601String(),
            'user' => $this->userPayload($user),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['user' => $this->userPayload($request->user())]);
    }

    public function logout(Request $request): JsonResponse
    {
        Audit::log('auth.logout', $request->user());
        $request->user()->currentAccessToken()->delete();
        return response()->json(['message' => 'Sesión cerrada.']);
    }

    private function userPayload(User $u): array
    {
        $u->loadMissing('unit');
        return [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'role' => $u->role,
            'unit' => $u->unit ? ['id' => $u->unit->id, 'name' => $u->unit->name] : null,
            'scope' => $u->isGlobal() ? 'global' : 'unidad',
        ];
    }
}
