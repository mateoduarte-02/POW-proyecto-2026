<?php

namespace Tests\Feature;

use App\Mail\LoginMfaCode;
use App\Models\Agreement;
use App\Models\Alert;
use App\Models\MfaDeviceLoginChallenge;
use App\Models\User;
use Illuminate\Http\Client\Request as OutgoingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

class AuthAndScopeTest extends ApiTestCase
{
    public function test_login_requiere_codigo_mfa_antes_de_entregar_token(): void
    {
        Mail::fake();
        Http::fake(['https://exp.host/*' => Http::response(['data' => ['status' => 'ok']])]);

        $pushToken = 'ExponentPushToken[test-device]';
        $deviceId = (string) Str::uuid();
        $this->postJson('/api/auth/login', ['email' => 'admin@unlpam.example', 'password' => 'Demo1234!'])
            ->assertOk()->assertJsonStructure(['token', 'expires_at', 'user' => ['role', 'scope']]);

        $challenge = $this->postJson('/api/auth/mobile/login', [
            'email' => 'admin@unlpam.example',
            'password' => 'Demo1234!',
            'device_id' => $deviceId,
            'push_token' => $pushToken,
        ])->assertOk()
            ->assertJsonStructure(['mfa_required', 'email', 'expires_at', 'push_sent', 'push_status'])
            ->assertJsonPath('mfa_required', true)
            ->assertJsonPath('push_sent', false)
            ->assertJsonPath('push_status', 'device_not_registered');

        $this->assertArrayNotHasKey('token', $challenge->json());
        Mail::assertSent(LoginMfaCode::class);
        $code = Mail::sent(LoginMfaCode::class)->first()->code;
        Http::assertNothingSent();

        $this->postJson('/api/auth/mfa/verify', [
            'email' => 'admin@unlpam.example',
            'code' => '000000',
            'device_id' => $deviceId,
            'push_token' => $pushToken,
        ])->assertStatus(422);
        $this->assertDatabaseMissing('mfa_push_devices', ['push_token' => $pushToken]);

        $firstLogin = $this->postJson('/api/auth/mfa/verify', [
            'email' => 'admin@unlpam.example',
            'code' => $code,
            'device_id' => $deviceId,
            'push_token' => $pushToken,
        ])->assertOk()->assertJsonStructure(['token', 'expires_at', 'user' => ['role', 'scope']]);
        $firstLogin->assertJsonPath('device_setup_required', true);
        $this->assertDatabaseHas('mfa_push_devices', [
            'user_id' => User::where('email', 'admin@unlpam.example')->value('id'),
            'push_token' => $pushToken,
            'device_id' => $deviceId,
        ]);

        $this->withToken($firstLogin->json('token'))->putJson('/api/auth/devices/credentials', [
            'device_id' => $deviceId,
            'pin' => '2468',
        ])->assertOk()->assertJsonPath('methods', ['push', 'pin']);

        $deviceLogin = $this->postJson('/api/auth/mobile/login', [
            'email' => 'admin@unlpam.example',
            'password' => 'Demo1234!',
            'device_id' => $deviceId,
            'push_token' => $pushToken,
        ])->assertOk()
            ->assertJsonPath('challenge_required', true)
            ->assertJsonPath('methods', ['push', 'pin']);
        Mail::assertSent(LoginMfaCode::class);
        $this->assertCount(1, Mail::sent(LoginMfaCode::class));
        Http::assertNothingSent();

        $this->postJson('/api/auth/mobile/login/verify', [
            'challenge_id' => $deviceLogin->json('challenge_id'),
            'method' => 'pin',
            'pin' => '1111',
        ])->assertStatus(422);
        $this->postJson('/api/auth/mobile/login/verify', [
            'challenge_id' => $deviceLogin->json('challenge_id'),
            'method' => 'pin',
            'pin' => '2468',
        ])->assertOk()->assertJsonPath('device_setup_required', false);

        $pushChallenge = $this->postJson('/api/auth/mobile/login', [
            'email' => 'admin@unlpam.example',
            'password' => 'Demo1234!',
            'device_id' => $deviceId,
            'push_token' => $pushToken,
        ])->assertOk();
        $this->postJson('/api/auth/mobile/login/push', [
            'challenge_id' => $pushChallenge->json('challenge_id'),
        ])->assertOk()->assertJsonPath('push_sent', true);

        $storedPushChallenge = MfaDeviceLoginChallenge::where('challenge_id', $pushChallenge->json('challenge_id'))->firstOrFail();
        $this->assertGreaterThanOrEqual(
            now()->addMinutes(4)->getTimestamp(),
            $storedPushChallenge->expires_at->getTimestamp(),
            'Envío del código push no debe reiniciar la expiración al instante actual.',
        );

        $pushCode = null;
        Http::assertSent(function (OutgoingRequest $request) use ($pushToken, &$pushCode) {
            if ($request->url() !== 'https://exp.host/--/api/v2/push/send' || $request['to'] !== $pushToken) {
                return false;
            }
            if (preg_match('/es (\d{6})\./', $request['body'], $matches)) {
                $pushCode = $matches[1];
            }
            return $pushCode !== null;
        });
        $this->assertNotNull($pushCode);
        $this->postJson('/api/auth/mobile/login/verify', [
            'challenge_id' => $pushChallenge->json('challenge_id'),
            'method' => 'push',
            'code' => $pushCode,
        ])->assertOk()->assertJsonPath('device_setup_required', false);

        $this->postJson('/api/auth/mobile/login', ['email' => 'admin@unlpam.example', 'password' => 'mal', 'device_id' => $deviceId])
            ->assertStatus(422);
    }

    public function test_biometria_debe_firmar_el_desafio_del_dispositivo(): void
    {
        Mail::fake();
        $deviceId = (string) Str::uuid();
        $this->postJson('/api/auth/mobile/login', [
            'email' => 'admin@unlpam.example',
            'password' => 'Demo1234!',
            'device_id' => $deviceId,
        ])->assertOk();
        $code = Mail::sent(LoginMfaCode::class)->first()->code;
        $enrollment = $this->postJson('/api/auth/mfa/verify', [
            'email' => 'admin@unlpam.example',
            'code' => $code,
            'device_id' => $deviceId,
        ])->assertOk();

        // Clave de prueba generada para esta suite, sin uso fuera de los tests.
        $privateKey = <<<'PEM'
-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgym6F4pI7uQYH7Thg
Jp90cxkdwDEs/Vp20ZAORrrgXX+hRANCAATQblx7UdiuZhSt8/sg4bnYYAxQEWCw
sxpw8V/aI7xz/AtPFdiCJ/Htbck0K5pq2gst0KezfGyr0OPsOgqWMvke
-----END PRIVATE KEY-----
PEM;
        $publicPoint = '04d06e5c7b51d8ae6614adf3fb20e1b9d8600c501160b0b31a70f15fda23bc73fc0b4f15d88227f1ed6dc9342b9a6ada0b2dd0a7b37c6cabd0e3ec3a0a9632f91e';
        $this->withToken($enrollment->json('token'))->putJson('/api/auth/devices/credentials', [
            'device_id' => $deviceId,
            'pin' => '2468',
            'biometric_public_key' => $publicPoint,
        ])->assertOk()->assertJsonPath('methods', ['pin', 'biometric']);

        $challenge = $this->postJson('/api/auth/mobile/login', [
            'email' => 'admin@unlpam.example',
            'password' => 'Demo1234!',
            'device_id' => $deviceId,
        ])->assertOk()->assertJsonPath('methods', ['pin', 'biometric']);
        $message = $challenge->json('challenge_id') . ':' . $challenge->json('nonce');
        openssl_sign($message . ':tampered', $invalidSignature, $privateKey, OPENSSL_ALGO_SHA256);
        $this->postJson('/api/auth/mobile/login/verify', [
            'challenge_id' => $challenge->json('challenge_id'),
            'method' => 'biometric',
            'signature' => bin2hex($invalidSignature),
        ])->assertStatus(422);
        openssl_sign($message, $signature, $privateKey, OPENSSL_ALGO_SHA256);

        $this->postJson('/api/auth/mobile/login/verify', [
            'challenge_id' => $challenge->json('challenge_id'),
            'method' => 'biometric',
            'signature' => bin2hex($signature),
        ])->assertOk()->assertJsonPath('device_setup_required', false);
    }

    public function test_varias_cuentas_pueden_usar_el_mismo_dispositivo_sin_compartir_pin(): void
    {
        Mail::fake();
        $deviceId = (string) Str::uuid();
        $pushToken = 'ExponentPushToken[shared-device]';
        $accounts = [
            ['email' => 'admin@unlpam.example', 'password' => 'Demo1234!', 'pin' => '2468'],
            ['email' => 'gestion.fi@unlpam.example', 'password' => 'Demo1234!', 'pin' => '1357'],
        ];

        foreach ($accounts as $account) {
            $this->postJson('/api/auth/mobile/login', [
                'email' => $account['email'],
                'password' => $account['password'],
                'device_id' => $deviceId,
                'push_token' => $pushToken,
            ])->assertOk()->assertJsonPath('mfa_required', true);

            $code = Mail::sent(LoginMfaCode::class)->last()->code;
            $enrollment = $this->postJson('/api/auth/mfa/verify', [
                'email' => $account['email'],
                'code' => $code,
                'device_id' => $deviceId,
                'push_token' => $pushToken,
            ])->assertOk();

            $this->withToken($enrollment->json('token'))
                ->putJson('/api/auth/devices/credentials', [
                    'device_id' => $deviceId,
                    'pin' => $account['pin'],
                ])->assertOk()->assertJsonPath('methods', ['push', 'pin']);
        }

        $this->assertDatabaseCount('mfa_push_devices', 2);
        foreach ($accounts as $account) {
            $deviceLogin = $this->postJson('/api/auth/mobile/login', [
                'email' => $account['email'],
                'password' => $account['password'],
                'device_id' => $deviceId,
                'push_token' => $pushToken,
            ])->assertOk()->assertJsonPath('methods', ['push', 'pin']);

            $otherPin = $account['pin'] === '2468' ? '1357' : '2468';
            $this->postJson('/api/auth/mobile/login/verify', [
                'challenge_id' => $deviceLogin->json('challenge_id'),
                'method' => 'pin',
                'pin' => $otherPin,
            ])->assertStatus(422);
            $this->postJson('/api/auth/mobile/login/verify', [
                'challenge_id' => $deviceLogin->json('challenge_id'),
                'method' => 'pin',
                'pin' => $account['pin'],
            ])->assertOk()->assertJsonPath('device_setup_required', false);
        }
    }

    public function test_todas_las_rutas_requieren_autenticacion(): void
    {
        $this->getJson('/api/agreements')->assertStatus(401);
        $this->getJson('/api/dashboard')->assertStatus(401);
    }

    public function test_usuario_de_unidad_solo_ve_convenios_de_su_unidad(): void
    {
        $res = $this->as('consulta.fa@unlpam.example')->getJson('/api/agreements?per_page=50')->assertOk();
        $units = collect($res->json('data'))->pluck('unit.name')->unique()->values()->all();
        $this->assertSame(['Facultad de Agronomía'], $units);
    }

    public function test_ficha_fuera_del_alcance_devuelve_403(): void
    {
        $ajeno = Agreement::where('code', 'CE-PAS-2026-044')->first(); // Fac. de Ingeniería
        $this->as('consulta.fa@unlpam.example')->getJson("/api/agreements/{$ajeno->id}")->assertForbidden();
    }

    public function test_estadisticas_respetan_el_alcance(): void
    {
        $this->as('admin@unlpam.example')->getJson('/api/dashboard')->assertForbidden();
        $unidad = $this->as('consulta.fa@unlpam.example')->getJson('/api/dashboard')->json('totals.all');
        $this->assertSame(Agreement::whereHas('unit', fn ($q) => $q->where('code', 'FA'))->count(), $unidad);
    }

    public function test_admin_conserva_consulta_y_exportacion_pero_no_ve_paneles_operativos(): void
    {
        $admin = $this->as('admin@unlpam.example');
        $admin->getJson('/api/agreements')->assertOk();
        $admin->get('/api/agreements/export')->assertOk();
        $admin->getJson('/api/reviews')->assertForbidden();
        $admin->getJson('/api/alerts')->assertOk()->assertJsonStructure(['data', 'unread']);
        $admin->getJson('/api/sync/pull')->assertForbidden();
        $admin->postJson('/api/sync/push', ['operations' => []])->assertForbidden();
    }

    public function test_admin_puede_consultar_y_marcar_sus_avisos(): void
    {
        $admin = $this->as('admin@unlpam.example');
        $userId = User::where('email', 'admin@unlpam.example')->firstOrFail()->id;
        $agreementId = Agreement::where('code', 'CE-COL-2026-052')->firstOrFail()->id;
        $alert = Alert::create([
            'user_id' => $userId,
            'agreement_id' => $agreementId,
            'kind' => 'cambio_estado',
            'title' => 'Aviso de prueba',
            'body' => 'Convenio actualizado.',
            'dedupe_key' => 'admin-alert-test',
        ]);

        $admin->getJson('/api/alerts')->assertOk()->assertJsonPath('unread', 1);
        $admin->postJson("/api/alerts/{$alert->id}/read")->assertOk();
        $admin->getJson('/api/alerts')->assertOk()->assertJsonPath('unread', 0);
    }

    public function test_usuario_desactivado_se_conserva_en_base_pero_no_aparece_en_listado(): void
    {
        $admin = $this->as('admin@unlpam.example');
        $inactive = User::where('email', 'consulta.fa@unlpam.example')->firstOrFail();

        $admin->getJson('/api/users')->assertOk()->assertJsonFragment(['id' => $inactive->id]);
        $admin->patchJson("/api/users/{$inactive->id}", ['active' => false])->assertOk();

        $this->assertDatabaseHas('users', ['id' => $inactive->id, 'active' => false]);
        $admin->getJson('/api/users')->assertOk()->assertJsonMissing(['id' => $inactive->id]);
    }

    public function test_dashboard_incluye_movimientos_y_pendientes_limitados_al_alcance(): void
    {
        $response = $this->as('gestion.fi@unlpam.example')->getJson('/api/dashboard')->assertOk();
        $response->assertJsonStructure([
            'totals' => ['signed_last_year'],
            'recent_movements',
            'pending_signatures',
        ]);
        $this->assertLessThanOrEqual(10, count($response->json('recent_movements')));
        $this->assertLessThanOrEqual(10, count($response->json('pending_signatures')));
        $this->assertNotContains('Facultad de Agronomía', collect($response->json('recent_movements'))->pluck('agreement.unit.name')->all());
    }

    public function test_consulta_no_puede_crear_convenios(): void
    {
        $this->as('consulta.fa@unlpam.example')->postJson('/api/agreements', [
            'title' => 'Intento sin permiso', 'type' => 'marco_colaboracion', 'unit_id' => 2,
        ])->assertForbidden();
    }
}
