<?php

namespace Tests\Feature;

use App\Models\Agreement;
use App\Models\AuditLog;
use App\Models\Document;
use App\Support\SafeCsv;
use Illuminate\Http\UploadedFile;

class DocumentsExportQrTest extends ApiTestCase
{
    public function test_rechaza_archivos_que_no_son_pdf(): void
    {
        $a = Agreement::where('code', 'CE-COL-2026-052')->first();
        $fake = UploadedFile::fake()->createWithContent('falso.pdf', 'no soy un pdf');
        $this->asGestionForUnit($a->unit_id)->post("/api/agreements/{$a->id}/documents", ['file' => $fake, 'category' => 'anexo'], ['Accept' => 'application/json'])
            ->assertStatus(422);
    }

    public function test_conserva_versiones_y_registra_sha256(): void
    {
        $a = Agreement::where('code', 'CE-COL-2026-052')->first();
        $content = "%PDF-1.4\nversion2\n%%EOF";
        $res = $this->asGestionForUnit($a->unit_id)->post("/api/agreements/{$a->id}/documents",
            ['file' => UploadedFile::fake()->createWithContent('v2.pdf', $content), 'category' => 'principal'], ['Accept' => 'application/json'])
            ->assertCreated();
        $this->assertSame(2, $res->json('data.version'));
        $this->assertSame(hash('sha256', $content), $res->json('data.sha256'));
        $this->assertSame(2, Document::where('agreement_id', $a->id)->where('category', 'principal')->count());
    }

    public function test_carga_movil_registra_y_devuelve_la_marca_de_verificacion_del_api(): void
    {
        $a = Agreement::where('code', 'CE-COL-2026-052')->first();
        $content = "%PDF-1.4\nmobile\n%%EOF";

        $response = $this->asGestionForUnit($a->unit_id)->post(
            "/api/mobile/agreements/{$a->id}/documents",
            [
                'file' => UploadedFile::fake()->createWithContent('temporal.pdf', $content),
                'category' => 'anexo',
                'original_name' => 'anexo-original.pdf',
            ],
            ['Accept' => 'application/json']
        )->assertCreated();

        $this->assertSame('anexo-original.pdf', $response->json('data.original_name'));
        $this->assertSame('api', $response->json('data.verification_mark.generated_by'));
        $this->assertSame('mobile', $response->json('data.verification_mark.source'));
        $this->assertSame('App móvil', $response->json('data.verification_mark.source_label'));
        $this->assertSame($a->code, $response->json('data.verification_mark.agreement_code'));
        $this->assertSame($response->json('data.created_at'), $response->json('data.verification_mark.uploaded_at'));
        $this->assertSame(hash('sha256', $content), $response->json('data.verification_mark.sha256'));
        $this->assertSame('gestion.fi@unlpam.example', $response->json('data.verification_mark.uploaded_by_email'));
        $this->assertDatabaseHas('documents', [
            'id' => $response->json('data.id'),
            'upload_source' => 'mobile',
        ]);
    }

    public function test_descarga_exige_permiso_y_queda_auditada(): void
    {
        $doc = Document::whereHas('agreement', fn ($q) => $q->where('code', 'CE-PAS-2026-044'))->first(); // Fac. Ingeniería
        $this->as('consulta.fa@unlpam.example')->get("/api/documents/{$doc->id}/download", ['Accept' => 'application/json'])->assertForbidden();
        $this->as('admin@unlpam.example')->get("/api/documents/{$doc->id}/download")->assertOk();
        $this->assertTrue(AuditLog::where('action', 'document.downloaded')->where('subject_id', $doc->id)->exists());
    }

    public function test_csv_neutraliza_formulas(): void
    {
        $this->assertSame("'=HYPERLINK(\"x\")", SafeCsv::cell('=HYPERLINK("x")'));
        $this->assertSame("'+1", SafeCsv::cell('+1'));
        $this->assertSame("'@SUM(A1)", SafeCsv::cell('@SUM(A1)'));
        $this->assertSame('Texto normal', SafeCsv::cell('Texto normal'));
    }

    public function test_exportacion_solo_incluye_lo_autorizado(): void
    {
        $csv = $this->as('consulta.fa@unlpam.example')->get('/api/agreements/export')->assertOk()->streamedContent();
        $this->assertStringContainsString('CE-COL-2025-031', $csv);       // Agronomía
        $this->assertStringNotContainsString('CE-PAS-2026-044', $csv);    // Ingeniería
    }

    public function test_qr_es_opaco_y_respeta_permisos(): void
    {
        $borrador = Agreement::where('code', 'CE-PAS-2026-044')->first();
        $this->as('admin@unlpam.example')->getJson("/api/agreements/{$borrador->id}/qr")->assertStatus(422); // sin firmar no hay QR

        $a = Agreement::where('code', 'CM-COL-2023-007')->first(); // firmado, fuera de Agronomía
        $payload = $this->as('admin@unlpam.example')->getJson("/api/agreements/{$a->id}/qr")->json('payload');
        $this->assertStringNotContainsString($a->code, $payload);
        $this->assertMatchesRegularExpression('/^UNLPAM-CONV:[A-Za-z0-9]{40}$/', $payload);

        $this->as('admin@unlpam.example')->getJson('/api/qr/' . urlencode($payload))->assertOk()->assertJsonPath('data.code', $a->code);
        $this->as('consulta.fa@unlpam.example')->getJson('/api/qr/' . urlencode($payload))->assertNotFound();
    }

    public function test_sync_detecta_conflicto_de_version(): void
    {
        $a = Agreement::where('code', 'CE-COL-2026-052')->first();
        $res = $this->asGestionForUnit($a->unit_id)->postJson('/api/sync/push', ['operations' => [
            ['client_op_id' => 'op-1', 'action' => 'update', 'agreement_id' => $a->id, 'version' => $a->version, 'data' => ['title' => 'Editado sin conexión']],
            ['client_op_id' => 'op-2', 'action' => 'update', 'agreement_id' => $a->id, 'version' => $a->version, 'data' => ['title' => 'Otra edición vieja']],
        ]])->assertOk();
        $this->assertSame(['applied', 'conflict'], collect($res->json('results'))->pluck('status')->all());
        $this->assertSame('Editado sin conexión', $a->fresh()->title);
    }

    public function test_escaneo_genera_alertas_de_vencimiento_sin_duplicar(): void
    {
        $first = app(\App\Services\AlertService::class)->scanDeadlines();
        $second = app(\App\Services\AlertService::class)->scanDeadlines();
        $this->assertGreaterThan(0, $first);
        $this->assertSame(0, $second);
    }
}
