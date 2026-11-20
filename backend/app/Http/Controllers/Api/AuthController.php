<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mail\LoginMfaCode;
use App\Models\MfaChallenge;
use App\Models\MfaDeviceLoginChallenge;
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
            'device_id' => ['required', 'uuid'],
            'push_token' => ['nullable', 'string', 'max:255', 'regex:/^(Expo|Exponent)PushToken\[[^\]]+\]$/'],
        ]);
        $user = $this->authenticatedUser($data);

        $device = MfaPushDevice::where('user_id', $user->id)
            ->where('device_id', $data['device_id'])
            ->first();
        if (! $device && isset($data['push_token'])) {
            $device = MfaPushDevice::where('user_id', $user->id)
                ->whereNull('device_id')
                ->where('push_token', $data['push_token'])
                ->first();
        }

        if ($device) {
            $updates = [];
            if (! $device->device_id) {
                $updates['device_id'] = $data['device_id'];
            }
            if (isset($data['push_token']) && $device->push_token !== $data['push_token']) {
                $updates['push_token'] = $data['push_token'];
            }
            if ($updates) {
                $device->update($updates);
                $device->refresh();
            }

            $methods = array_values(array_filter([
                $device->push_token ? 'push' : null,
                $device->pin_hash ? 'pin' : null,
                $device->biometric_public_key ? 'biometric' : null,
            ]));

            if ($methods) {
                $challenge = MfaDeviceLoginChallenge::create([
                    'challenge_id' => (string) \Illuminate\Support\Str::uuid(),
                    'user_id' => $user->id,
                    'device_id' => $device->id,
                    'nonce' => bin2hex(random_bytes(32)),
                    'expires_at' => now()->addMinutes(5),
                ]);

                return response()->json([
                    'challenge_required' => true,
                    'challenge_id' => $challenge->challenge_id,
                    'nonce' => $challenge->nonce,
                    'expires_at' => $challenge->expires_at->toIso8601String(),
                    'user_id' => $user->id,
                    'methods' => $methods,
                    'email' => $user->email,
                ]);
            }
        }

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

        $pushStatus = isset($data['push_token']) ? 'device_not_registered' : 'token_unavailable';
        Audit::log('auth.mfa_challenge', $user, ['device' => $data['device_name'] ?? 'app-movil', 'push_sent' => false]);

        return response()->json([
            'mfa_required' => true,
            'email' => $user->email,
            'expires_at' => $challenge->expires_at->toIso8601String(),
            'push_sent' => false,
            'push_status' => $pushStatus,
        ]);
    }

    public function verifyMfa(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'code' => ['required', 'digits:6'],
            'device_id' => ['required', 'uuid'],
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

            $device = MfaPushDevice::where('user_id', $user->id)
                ->where('device_id', $data['device_id'])
                ->first();
            if (! $device && isset($data['push_token'])) {
                $device = MfaPushDevice::where('user_id', $user->id)
                    ->whereNull('device_id')
                    ->where('push_token', $data['push_token'])
                    ->first();
            }
            if (! $device) {
                $device = new MfaPushDevice();
            }
            $attributes = [
                'user_id' => $user->id,
                'device_id' => $data['device_id'],
            ];
            if (array_key_exists('push_token', $data)) {
                $attributes['push_token'] = $data['push_token'];
            }
            $device->fill($attributes)->save();

            return $user->createToken($data['device_name'] ?? 'app-movil', ['*'], now()->addMinutes((int) config('sanctum.expiration', 480)));
        });

        auth()->setUser($user);
        Audit::log('auth.login', $user, ['device' => $data['device_name'] ?? 'app-movil']);

        return response()->json([
            'token' => $token->plainTextToken,
            'expires_at' => $token->accessToken->expires_at?->toIso8601String(),
            'user' => $this->userPayload($user),
            'device_setup_required' => true,
        ]);
    }

    public function sendDeviceLoginPush(Request $request): JsonResponse
    {
        $data = $request->validate(['challenge_id' => ['required', 'uuid']]);
        $challenge = $this->pendingDeviceChallenge($data['challenge_id']);
        if ($challenge instanceof JsonResponse) {
            return $challenge;
        }
        if (! $challenge->device->push_token) {
            return response()->json(['message' => 'Este dispositivo no tiene notificaciones push habilitadas.'], 422);
        }
        if ($challenge->method && $challenge->method !== 'push') {
            return response()->json(['message' => 'Ya se eligió otro método de verificación.'], 422);
        }

        $code = (string) random_int(100000, 999999);
        $challenge->update(['method' => 'push', 'code_hash' => Hash::make($code)]);
        $status = $this->sendMfaPush($challenge->user_id, $challenge->device->push_token, $code);
        if ($status !== 'sent') {
            $challenge->update(['method' => null, 'code_hash' => null]);
            return response()->json([
                'message' => 'No se pudo enviar el código push. Elegí otro método o intentá nuevamente.',
                'push_status' => $status,
            ], 503);
        }

        return response()->json([
            'push_sent' => true,
            'expires_at' => $challenge->expires_at->toIso8601String(),
        ]);
    }

    public function verifyDeviceLogin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_id' => ['required', 'uuid'],
            'method' => ['required', 'in:push,pin,biometric'],
            'code' => ['required_if:method,push', 'nullable', 'digits:6'],
            'pin' => ['required_if:method,pin', 'nullable', 'digits:4'],
            'signature' => ['required_if:method,biometric', 'nullable', 'string', 'between:136,144', 'regex:/^[a-f0-9]+$/i'],
            'device_name' => ['nullable', 'string', 'max:60'],
        ]);
        $challenge = $this->pendingDeviceChallenge($data['challenge_id']);
        if ($challenge instanceof JsonResponse) {
            return $challenge;
        }

        if ($challenge->method === 'push' && $data['method'] !== 'push') {
            $challenge->update(['method' => null, 'code_hash' => null]);
        } elseif ($challenge->method && $challenge->method !== $data['method']) {
            return response()->json(['message' => 'Ya se eligió otro método de verificación.'], 422);
        }

        $valid = match ($data['method']) {
            'push' => $challenge->method === 'push'
                && $challenge->code_hash
                && Hash::check($data['code'], $challenge->code_hash),
            'pin' => $challenge->device->pin_hash
                && Hash::check($data['pin'], $challenge->device->pin_hash),
            'biometric' => $this->verifyBiometricProof($challenge, $data['signature']),
        };

        if (! $valid) {
            $challenge->increment('attempts');
            throw ValidationException::withMessages(['verification' => 'La verificación no fue válida.']);
        }

        $token = DB::transaction(function () use ($challenge, $data) {
            $challenge->update(['method' => $data['method'], 'verified_at' => now()]);
            return $challenge->user->createToken(
                $data['device_name'] ?? 'app-movil',
                ['*'],
                now()->addMinutes((int) config('sanctum.expiration', 480)),
            );
        });
        $user = $challenge->user;
        auth()->setUser($user);
        Audit::log('auth.login', $user, ['device' => $data['device_name'] ?? 'app-movil', 'method' => $data['method']]);

        return response()->json([
            'token' => $token->plainTextToken,
            'expires_at' => $token->accessToken->expires_at?->toIso8601String(),
            'user' => $this->userPayload($user),
            'device_setup_required' => ! $challenge->device->pin_hash,
        ]);
    }

    public function updateDeviceCredentials(Request $request): JsonResponse
    {
        $data = $request->validate([
            'device_id' => ['required', 'uuid'],
            'pin' => ['sometimes', 'digits:4'],
            'biometric_public_key' => ['sometimes', 'nullable', 'string', 'size:130', 'regex:/^[a-f0-9]+$/i'],
        ]);
        if (! array_key_exists('pin', $data) && ! array_key_exists('biometric_public_key', $data)) {
            throw ValidationException::withMessages(['credentials' => 'No se recibieron cambios de seguridad.']);
        }
        if (isset($data['pin']) && ($data['pin'] === '0000' || preg_match('/^(\d)\1{3}$/', $data['pin']) || in_array($data['pin'], ['1234', '4321'], true))) {
            throw ValidationException::withMessages(['pin' => 'Elegí un PIN menos predecible.']);
        }

        $device = MfaPushDevice::where('user_id', $request->user()->id)
            ->where('device_id', $data['device_id'])
            ->firstOrFail();
        $updates = [];
        if (isset($data['pin'])) {
            $updates['pin_hash'] = Hash::make($data['pin']);
        }
        if (! empty($data['biometric_public_key'])) {
            $publicKey = $this->loadBiometricPublicKey($data['biometric_public_key']);
            $details = $publicKey ? openssl_pkey_get_details($publicKey) : false;
            if (! $details || $details['type'] !== OPENSSL_KEYTYPE_EC || $details['bits'] !== 256) {
                throw ValidationException::withMessages(['biometric_public_key' => 'La clave biométrica no es una clave P-256 válida.']);
            }
        }
        if (array_key_exists('biometric_public_key', $data)) {
            $updates['biometric_public_key'] = $data['biometric_public_key'];
        }
        $device->update($updates);

        return response()->json([
            'methods' => array_values(array_filter([
                $device->push_token ? 'push' : null,
                $device->pin_hash ? 'pin' : null,
                $device->biometric_public_key ? 'biometric' : null,
            ])),
        ]);
    }

    public function resetDeviceCredentials(Request $request): JsonResponse
    {
        $data = $request->validate(['device_id' => ['required', 'uuid']]);
        MfaPushDevice::where('user_id', $request->user()->id)
            ->where('device_id', $data['device_id'])
            ->update(['pin_hash' => null, 'biometric_public_key' => null]);

        return response()->json(['message' => 'Métodos locales eliminados de este dispositivo.']);
    }

    private function pendingDeviceChallenge(string $challengeId): MfaDeviceLoginChallenge|JsonResponse
    {
        $challenge = MfaDeviceLoginChallenge::with(['user', 'device'])
            ->where('challenge_id', $challengeId)
            ->whereNull('verified_at')
            ->first();
        if (! $challenge || $challenge->expires_at->isPast() || $challenge->attempts >= 5 || ! $challenge->user->active) {
            return response()->json(['message' => 'El inicio venció o ya no es válido. Ingresá nuevamente.'], 422);
        }
        return $challenge;
    }

    private function verifyBiometricProof(MfaDeviceLoginChallenge $challenge, string $signature): bool
    {
        $storedKey = $challenge->device->biometric_public_key;
        if (! $storedKey) {
            return false;
        }
        $publicKey = $this->loadBiometricPublicKey($storedKey);
        $signatureBytes = hex2bin($signature);
        if (! $publicKey || $signatureBytes === false || strlen($signatureBytes) < 68 || strlen($signatureBytes) > 72) {
            return false;
        }
        return openssl_verify(
            $challenge->challenge_id . ':' . $challenge->nonce,
            $signatureBytes,
            $publicKey,
            OPENSSL_ALGO_SHA256,
        ) === 1;
    }

    private function loadBiometricPublicKey(string $pointHex): \OpenSSLAsymmetricKey|false
    {
        $point = hex2bin($pointHex);
        if ($point === false || strlen($point) !== 65 || $point[0] !== "\x04") {
            return false;
        }
        $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $point;
        $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
        return openssl_pkey_get_public($pem);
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
