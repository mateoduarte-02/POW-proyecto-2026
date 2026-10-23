<?php

namespace Tests\Feature;

use App\Models\Agreement;

class AuthAndScopeTest extends ApiTestCase
{
    public function test_login_devuelve_token_y_rechaza_credenciales_invalidas(): void
    {
        $this->postJson('/api/auth/login', ['email' => 'admin@unlpam.example', 'password' => 'Demo1234!'])
            ->assertOk()->assertJsonStructure(['token', 'expires_at', 'user' => ['role', 'scope']]);

        $this->postJson('/api/auth/login', ['email' => 'admin@unlpam.example', 'password' => 'mal'])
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

    public function test_consulta_no_puede_crear_convenios(): void
    {
        $this->as('consulta.fa@unlpam.example')->postJson('/api/agreements', [
            'title' => 'Intento sin permiso', 'type' => 'marco_colaboracion', 'unit_id' => 2,
        ])->assertForbidden();
    }
}
