<?php

namespace Tests\Feature;

use App\Models\Agreement;
use App\Models\Organization;
use App\Models\Unit;

class AgreementRulesTest extends ApiTestCase
{
    private function fi(): int
    {
        return Unit::where('code', 'FI')->value('id');
    }

    public function test_alta_genera_codigo_unico_y_queda_en_borrador(): void
    {
        $a = $this->as('gestion.fi@unlpam.example')->postJson('/api/agreements', [
            'title' => 'Prácticas en desarrollo de software', 'type' => 'especifico_pasantia', 'unit_id' => $this->fi(),
        ])->assertCreated()->json('data');

        $this->assertMatchesRegularExpression('/^CE-PAS-\d{4}-\d{3}$/', $a['code']);
        $this->assertSame('borrador', $a['status']);
        $this->assertSame('Sin vencimiento registrado', $a['ends_label']);
    }

    public function test_alta_asigna_numero_de_resolucion_automatico(): void
    {
        $gestion = $this->as('gestion.fi@unlpam.example');
        $a = $gestion->postJson('/api/agreements', ['title' => 'Primer convenio del año', 'type' => 'marco_colaboracion', 'unit_id' => $this->fi()])->json('data');
        $b = $gestion->postJson('/api/agreements', ['title' => 'Segundo convenio del año', 'type' => 'marco_colaboracion', 'unit_id' => $this->fi(),
            'resolution_number' => 9999])->json('data'); // el número que mande el usuario se ignora

        $this->assertSame((int) date('Y'), $a['resolution_year']);
        $this->assertSame('consejo_superior', $a['resolution_body']);
        $this->assertSame($a['resolution_number'] + 1, $b['resolution_number']);
    }

    public function test_preaviso_no_supera_la_duracion_del_convenio(): void
    {
        $gestion = $this->as('gestion.fi@unlpam.example');
        $data = [
            'title' => 'Convenio con preaviso limitado',
            'type' => 'marco_colaboracion',
            'unit_id' => $this->fi(),
            'starts_at' => '2026-11-20',
            'ends_at' => '2026-11-30',
            'notice_days' => 11,
        ];

        $gestion->postJson('/api/agreements', $data)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('notice_days');

        $data['notice_days'] = 10;
        $created = $gestion->postJson('/api/agreements', $data)
            ->assertCreated()
            ->json('data');
        $agreement = Agreement::findOrFail($created['id']);

        $gestion->putJson("/api/agreements/{$created['id']}", [
            'version' => $agreement->version,
            'notice_days' => 11,
        ])->assertUnprocessable()->assertJsonValidationErrors('notice_days');
    }

    public function test_marco_legal_solo_acepta_las_opciones_de_la_lista(): void
    {
        $this->as('gestion.fi@unlpam.example')->postJson('/api/agreements', [
            'title' => 'Convenio con marco legal inventado', 'type' => 'marco_colaboracion', 'unit_id' => $this->fi(), 'legal_framework' => 'Cualquier cosa',
        ])->assertStatus(422)->assertJsonValidationErrors('legal_framework');
    }

    public function test_edicion_con_version_vieja_responde_409_y_no_sobrescribe(): void
    {
        $a = Agreement::where('code', 'CE-COL-2026-052')->first(); // borrador
        $manager = $this->asGestionForUnit($a->unit_id);
        $manager->putJson("/api/agreements/{$a->id}", ['title' => 'Primera edición válida', 'version' => $a->version])->assertOk();
        $manager->putJson("/api/agreements/{$a->id}", ['title' => 'Edición basada en versión vieja', 'version' => $a->version])
            ->assertStatus(409)->assertJsonPath('code', 'version_conflict');

        $this->assertSame('Primera edición válida', $a->fresh()->title);
    }

    public function test_no_se_aprueba_con_menos_de_dos_partes(): void
    {
        $a = $this->as('gestion.fi@unlpam.example')->postJson('/api/agreements', [
            'title' => 'Convenio con una sola parte', 'type' => 'marco_colaboracion', 'unit_id' => $this->fi(),
        ])->json('data');

        $this->as('gestion.fi@unlpam.example')->postJson("/api/agreements/{$a['id']}/transition", ['to' => 'revision', 'reason' => 'Envío a revisión'])
            ->assertStatus(422)->assertJsonPath('code', 'parties_min');
    }

    public function test_circuito_completo_registra_transiciones_con_fundamento(): void
    {
        $gestion = $this->as('gestion.fi@unlpam.example');
        $a = $gestion->postJson('/api/agreements', ['title' => 'Circuito completo de prueba', 'type' => 'marco_colaboracion', 'unit_id' => $this->fi()])->json('data');
        $org = Organization::first();
        $gestion->postJson("/api/agreements/{$a['id']}/parties", ['role' => 'contraparte', 'organization_id' => $org->id])->assertCreated();

        $pdf = \Illuminate\Http\UploadedFile::fake()->createWithContent('texto.pdf', "%PDF-1.4\n%%EOF");
        $gestion->post("/api/agreements/{$a['id']}/documents", ['file' => $pdf, 'category' => 'principal'], ['Accept' => 'application/json'])->assertCreated();

        $gestion->postJson("/api/agreements/{$a['id']}/transition", ['to' => 'revision', 'reason' => 'Documentación completa'])->assertOk();
        $this->as('revision@unlpam.example')->postJson("/api/agreements/{$a['id']}/transition", ['to' => 'aprobado', 'reason' => 'Sin observaciones'])->assertOk();
        $this->as('revision@unlpam.example')->postJson("/api/agreements/{$a['id']}/transition", ['to' => 'firmado', 'reason' => 'Firma registrada', 'signed_at' => now()->toDateString()])
            ->assertOk()->assertJsonPath('data.status', 'firmado');

        $this->assertSame(3, \App\Models\StatusTransition::where('agreement_id', $a['id'])->count());
    }

    public function test_gestion_ya_no_puede_registrar_firma(): void
    {
        $a = Agreement::where('code', 'CM-COL-2026-018')->first(); // aprobado, de Ingeniería
        $this->as('gestion.fi@unlpam.example')->postJson("/api/agreements/{$a->id}/transition", ['to' => 'firmado', 'reason' => 'Intento', 'signed_at' => now()->toDateString()])
            ->assertStatus(422)->assertJsonPath('code', 'forbidden_transition');
    }

    public function test_verificador_bloquea_pasantia_con_mas_de_20_horas(): void
    {
        $a = Agreement::where('code', 'CE-PAS-2026-044')->first();
        $res = $this->as('admin@unlpam.example')->getJson("/api/agreements/{$a->id}/compliance")->assertOk();
        $this->assertTrue($res->json('blocking'));
        $this->assertContains('weekly_hours', collect($res->json('data'))->where('level', 'error')->pluck('code')->all());
    }

    public function test_aprobacion_bloqueada_por_observacion_pendiente(): void
    {
        $a = Agreement::where('code', 'CE-PAS-2026-044')->first();
        $this->as('revision@unlpam.example')->postJson("/api/agreements/{$a->id}/transition", ['to' => 'aprobado', 'reason' => 'Aprobación'])
            ->assertStatus(422)->assertJsonPath('code', 'pending_observations');
    }

    public function test_requisito_de_cumplimiento_puede_resolverse_con_fundamento_y_aprobarse(): void
    {
        $a = Agreement::where('code', 'CE-PAS-2026-044')->firstOrFail();
        $reviewer = $this->as('revision@unlpam.example');
        $observation = $a->observations()->whereNull('resolved_at')->firstOrFail();

        $reviewer->postJson("/api/observations/{$observation->id}/resolve")
            ->assertOk()->assertJsonPath('data.pending', false);
        $reviewer->postJson("/api/agreements/{$a->id}/transition", [
            'to' => 'aprobado',
            'reason' => 'Intento antes de resolver el requisito',
        ])->assertUnprocessable()->assertJsonPath('code', 'compliance_failed');

        $checks = $reviewer->getJson("/api/agreements/{$a->id}/compliance")->assertOk()->json('data');
        $weeklyHoursCheck = collect($checks)->firstWhere('code', 'weekly_hours');
        $this->assertNotNull($weeklyHoursCheck);

        $reviewer->postJson("/api/agreements/{$a->id}/compliance-resolutions", [
            'check_key' => $weeklyHoursCheck['key'],
            'reason' => 'Se acepta la carga horaria indicada en el documento ficticio.',
        ])->assertCreated()
            ->assertJsonPath('data.check_key', $weeklyHoursCheck['key'])
            ->assertJsonPath('data.resolved_by', 'Mariana Gil');

        $reviewer->getJson("/api/agreements/{$a->id}/compliance")
            ->assertOk()
            ->assertJsonPath('blocking', false)
            ->assertJsonPath('data.2.resolved', true);

        $reviewer->postJson("/api/agreements/{$a->id}/transition", [
            'to' => 'aprobado',
            'reason' => 'Aprobación con excepción fundada',
        ])->assertOk()->assertJsonPath('data.status', 'aprobado');

        $this->assertDatabaseHas('agreement_compliance_resolutions', [
            'agreement_id' => $a->id,
            'check_key' => $weeklyHoursCheck['key'],
            'reason' => 'Se acepta la carga horaria indicada en el documento ficticio.',
        ]);
    }

    public function test_fundamento_de_resolucion_de_requisito_no_puede_ser_vacio(): void
    {
        $a = Agreement::where('code', 'CE-PAS-2026-044')->firstOrFail();
        $reviewer = $this->as('revision@unlpam.example');
        $checks = $reviewer
            ->getJson("/api/agreements/{$a->id}/compliance")->assertOk()->json('data');
        $weeklyHoursCheck = collect($checks)->firstWhere('code', 'weekly_hours');
        $this->assertNotNull($weeklyHoursCheck);

        $reviewer->postJson("/api/agreements/{$a->id}/compliance-resolutions", [
            'check_key' => $weeklyHoursCheck['key'],
            'reason' => '     ',
        ])->assertUnprocessable()->assertJsonValidationErrors('reason');

        $reviewer->postJson("/api/agreements/{$a->id}/compliance-resolutions", [
            'check_key' => 'unknown-check',
            'reason' => 'Fundamento suficientemente extenso.',
        ])->assertUnprocessable()->assertJsonPath('code', 'compliance_check_stale');
    }

    public function test_solo_autoridad_firmante_puede_resolver_requisitos(): void
    {
        $a = Agreement::where('code', 'CE-PAS-2026-044')->firstOrFail();
        $checks = $this->as('admin@unlpam.example')
            ->getJson("/api/agreements/{$a->id}/compliance")->assertOk()->json('data');
        $weeklyHoursCheck = collect($checks)->firstWhere('code', 'weekly_hours');
        $this->assertNotNull($weeklyHoursCheck);

        $this->postJson("/api/agreements/{$a->id}/compliance-resolutions", [
            'check_key' => $weeklyHoursCheck['key'],
            'reason' => 'Fundamento de una excepción.',
        ])->assertForbidden();
    }

    public function test_resolucion_no_se_reutiliza_si_cambia_el_requisito(): void
    {
        $a = Agreement::where('code', 'CE-PAS-2026-044')->firstOrFail();
        $reviewer = $this->as('revision@unlpam.example');
        $checks = $reviewer->getJson("/api/agreements/{$a->id}/compliance")->assertOk()->json('data');
        $weeklyHoursCheck = collect($checks)->firstWhere('code', 'weekly_hours');
        $this->assertNotNull($weeklyHoursCheck);

        $reviewer->postJson("/api/agreements/{$a->id}/compliance-resolutions", [
            'check_key' => $weeklyHoursCheck['key'],
            'reason' => 'Se acepta el dato ficticio actual.',
        ])->assertCreated();

        $a->people()->where('role', 'pasante')->firstOrFail()->update(['weekly_hours' => 22]);

        $reviewer->getJson("/api/agreements/{$a->id}/compliance")
            ->assertOk()
            ->assertJsonPath('blocking', true);
    }

    public function test_especifico_solo_se_enmarca_en_marco_compatible(): void
    {
        $esp = Agreement::where('code', 'CE-COL-2026-052')->first();           // específico de colaboración
        $marcoPas = Agreement::where('code', 'CM-PAS-2024-012')->first();      // marco de pasantía
        $this->asGestionForUnit($esp->unit_id)->postJson("/api/agreements/{$esp->id}/links", ['related_id' => $marcoPas->id, 'relation' => 'enmarca'])
            ->assertStatus(422)->assertJsonPath('code', 'incompatible_framework');
    }

    public function test_adenda_no_modifica_el_registro_anterior(): void
    {
        $original = Agreement::where('code', 'CE-COL-2025-031')->first();
        $before = $original->only(['title', 'ends_at', 'status', 'version']);
        $this->asGestionForUnit($original->unit_id)->postJson('/api/agreements', [
            'title' => 'Adenda de prueba sobre suelos', 'type' => 'adenda', 'unit_id' => $original->unit_id,
            'related_id' => $original->id, 'relation' => 'modifica',
        ])->assertCreated();
        $this->assertEquals($before, $original->fresh()->only(['title', 'ends_at', 'status', 'version']));
    }

    public function test_administracion_no_puede_operar_convenios(): void
    {
        $this->as('admin@unlpam.example')->postJson('/api/agreements', [
            'title' => 'Alta no permitida', 'type' => 'marco_colaboracion', 'unit_id' => $this->fi(),
        ])->assertForbidden();

        $draft = Agreement::where('code', 'CE-COL-2026-052')->first();
        $this->as('admin@unlpam.example')->putJson("/api/agreements/{$draft->id}", [
            'title' => 'Edición no permitida', 'version' => $draft->version,
        ])->assertForbidden();
        $this->as('admin@unlpam.example')->postJson("/api/agreements/{$draft->id}/parties", [
            'role' => 'contraparte', 'organization_id' => Organization::first()->id,
        ])->assertForbidden();

        $revision = Agreement::where('code', 'CE-PAS-2026-044')->first();
        $this->as('admin@unlpam.example')->postJson("/api/agreements/{$revision->id}/transition", [
            'to' => 'aprobado', 'reason' => 'Intento de aprobación',
        ])->assertStatus(422)->assertJsonPath('code', 'forbidden_transition');
        $this->as('admin@unlpam.example')->postJson("/api/agreements/{$revision->id}/transition", [
            'to' => 'borrador', 'reason' => 'Intento de devolución',
        ])->assertStatus(422)->assertJsonPath('code', 'forbidden_transition');

        $approved = Agreement::where('code', 'CM-COL-2026-018')->first();
        $this->as('admin@unlpam.example')->postJson("/api/agreements/{$approved->id}/transition", [
            'to' => 'firmado', 'reason' => 'Intento de firma', 'signed_at' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonPath('code', 'forbidden_transition');
    }
}
