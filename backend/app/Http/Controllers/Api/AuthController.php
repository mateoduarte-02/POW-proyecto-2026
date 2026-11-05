<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mail\LoginMfaCode;
use App\Models\MfaChallenge;
use App\Models\MfaPushDevice;
use App\Models\User;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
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
        $data = $request->validate($this->credentialRules());
        $user = $this->authenticatedUser($data);
        return $this->createSessionToken($user, $data['device_name'] ?? 'web');
    }

    public function mobileLogin(Request $request): JsonResponse
    {
        $data = $request->validate($this->credentialRules() + [
            'push_token' => ['nullable', 'string', 'max:255', 'regex:/^(Expo|Exponent)PushToken\[[^\]]+\]$/'],
        ]);
        $user = $this->authenticatedUser($data);

        $code = (string) random_int(100000, 999999);
        $challenge = DB::transaction(function () use ($user, $code) {
            MfaChallenge::where('user_id', $user->id)->delete();

            return MfaChallenge::create([
                'user_id' => $user->id,
                'code_hash' => Hash::make($code),
                'expires_at' => now()->addMinutes(5),
            ]);
        });

        try {
            Mail::to($user->email)->send(new LoginMfaCode($code));
        } catch (\Throwable $e) {
            $challenge->delete();
            Log::error('No se pudo enviar el código MFA por correo.', [
                'user_id' => $user->id,
                'exception' => $e::class,
                'message' => str_replace($code, '[redacted]', $e->getMessage()),
            ]);
            return response()->json(['message' => 'No se pudo enviar el código por correo. Intentá nuevamente.'], 503);
        }

        $pushStatus = 'token_unavailable';
        if (isset($data['push_token'])) {
            $registered = MfaPushDevice::where('user_id', $user->id)
                ->where('push_token', $data['push_token'])
                ->exists();
            if ($registered) {
                $pushStatus = $this->sendMfaPush($user->id, $data['push_token'], $code);
            } else {
                $pushStatus = 'device_not_registered';
                Log::info('MFA push skipped for an unregistered device.', ['user_id' => $user->id]);
            }
        }
        $pushSent = $pushStatus === 'sent';
        Audit::log('auth.mfa_challenge', $user, ['device' => $data['device_name'] ?? 'app-movil', 'push_sent' => $pushSent]);

        return response()->json([
            'mfa_required' => true,
            'email' => $user->email,
            'expires_at' => $challenge->expires_at->toIso8601String(),
            'push_sent' => $pushSent,
            'push_status' => $pushStatus,
        ]);
    }

    public function verifyMfa(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'code' => ['required', 'digits:6'],
            'device_name' => ['nullable', 'string', 'max:60'],
            'push_token' => ['nullable', 'string', 'max:255', 'regex:/^(Expo|Exponent)PushToken\[[^\]]+\]$/'],
        ]);

        $challenge = MfaChallenge::query()
            ->whereHas('user', fn ($query) => $query->where('email', $data['email'])->where('active', true))
            ->whereNull('verified_at')
            ->latest('id')
            ->first();

        if (! $challenge || $challenge->expires_at->isPast() || $challenge->attempts >= 5) {
            throw ValidationException::withMessages(['code' => 'El código venció o ya no es válido. Iniciá sesión nuevamente.']);
        }

        $challenge->increment('attempts');
        if (! Hash::check($data['code'], $challenge->code_hash)) {
            throw ValidationException::withMessages(['code' => 'El código ingresado es incorrecto.']);
        }

        $user = $challenge->user;
        $token = DB::transaction(function () use ($challenge, $user, $data) {
            $challenge->update(['verified_at' => now()]);

            if (isset($data['push_token'])) {
                MfaPushDevice::updateOrCreate(
                    ['push_token' => $data['push_token']],
                    ['user_id' => $user->id],
                );
            }

            return $user->createToken($data['device_name'] ?? 'app-movil', ['*'], now()->addMinutes((int) config('sanctum.expiration', 480)));
        });

        auth()->setUser($user);
        Audit::log('auth.login', $user, ['device' => $data['device_name'] ?? 'app-movil']);

        return response()->json([
            'token' => $token->plainTextToken,
            'expires_at' => $token->accessToken->expires_at?->toIso8601String(),
            'user' => $this->userPayload($user),
        ]);
    }

    private function credentialRules(): array
    {
        return [
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:60'],
        ];
    }

    private function authenticatedUser(array $data): User
    {
        $user = User::where('email', $data['email'])->first();
        if (! $user || ! $user->active || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['email' => 'Correo o contraseña incorrectos.']);
        }
        return $user;
    }

    private function createSessionToken(User $user, string $deviceName): JsonResponse
    {
        $minutes = (int) config('sanctum.expiration', 480);
        $token = $user->createToken($deviceName, ['*'], now()->addMinutes($minutes));
        auth()->setUser($user);
        Audit::log('auth.login', $user, ['device' => $deviceName]);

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

    private function sendMfaPush(int $userId, string $pushToken, string $code): string
    {
        try {
            $response = Http::acceptJson()->timeout(5)->post('https://exp.host/--/api/v2/push/send', [
                'to' => $pushToken,
                'title' => 'Código para ingresar a Convenios UNLPam',
                'body' => "Tu código de verificación es {$code}. Vence en 5 minutos.",
                'sound' => 'default',
                'priority' => 'high',
                'ttl' => 300,
                'channelId' => 'convenios',
            ]);

            if (! $response->successful() || $response->json('data.status') !== 'ok') {
                Log::warning('Expo rechazó el aviso push de MFA.', [
                    'user_id' => $userId,
                    'http_status' => $response->status(),
                    'expo_error' => $response->json('data.details.error'),
                ]);
                return 'provider_rejected';
            }

            return 'sent';
        } catch (\Throwable $e) {
            Log::warning('No se pudo conectar con el servicio de notificaciones push.', [
                'exception' => $e::class,
                'message' => $e->getMessage(),
            ]);
            return 'provider_unavailable';
        }
    }
}
