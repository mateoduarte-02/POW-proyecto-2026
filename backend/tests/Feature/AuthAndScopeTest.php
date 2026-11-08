<?php

namespace Tests\Feature;

use App\Mail\LoginMfaCode;
use App\Models\Agreement;
use App\Models\User;
use Illuminate\Http\Client\Request as OutgoingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;

class AuthAndScopeTest extends ApiTestCase
{
    public function test_login_requiere_codigo_mfa_antes_de_entregar_token(): void
    {
        Mail::fake();
        Http::fake(['https://exp.host/*' => Http::response(['data' => ['status' => 'ok']])]);

        $pushToken = 'ExponentPushToken[test-device]';
        $this->postJson('/api/auth/login', ['email' => 'admin@unlpam.example', 'password' => 'Demo1234!'])
            ->assertOk()->assertJsonStructure(['token', 'expires_at', 'user' => ['role', 'scope']]);

        $challenge = $this->postJson('/api/auth/mobile/login', [
            'email' => 'admin@unlpam.example',
            'password' => 'Demo1234!',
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
            'push_token' => $pushToken,
        ])->assertStatus(422);
        $this->assertDatabaseMissing('mfa_push_devices', ['push_token' => $pushToken]);

        $this->postJson('/api/auth/mfa/verify', [
            'email' => 'admin@unlpam.example',
            'code' => $code,
            'push_token' => $pushToken,
        ])->assertOk()->assertJsonStructure(['token', 'expires_at', 'user' => ['role', 'scope']]);
        $this->assertDatabaseHas('mfa_push_devices', [
            'user_id' => User::where('email', 'admin@unlpam.example')->value('id'),
            'push_token' => $pushToken,
        ]);

        $this->postJson('/api/auth/mobile/login', [
            'email' => 'admin@unlpam.example',
            'password' => 'Demo1234!',
            'push_token' => $pushToken,
        ])->assertOk()
            ->assertJsonPath('push_sent', true)
            ->assertJsonPath('push_status', 'sent');
        $secondCode = Mail::sent(LoginMfaCode::class)->last()->code;
        Http::assertSent(fn (OutgoingRequest $request) =>
            $request->url() === 'https://exp.host/--/api/v2/push/send'
            && $request['to'] === $pushToken
            && str_contains($request['body'], $secondCode)
        );

        $this->postJson('/api/auth/mobile/login', ['email' => 'admin@unlpam.example', 'password' => 'mal'])
            ->assertStatus(422);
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
        $global = $this->as('admin@unlpam.example')->getJson('/api/dashboard')->json('totals.all');
        $unidad = $this->as('consulta.fa@unlpam.example')->getJson('/api/dashboard')->json('totals.all');
        $this->assertGreaterThan($unidad, $global);
        $this->assertSame(Agreement::whereHas('unit', fn ($q) => $q->where('code', 'FA'))->count(), $unidad);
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
