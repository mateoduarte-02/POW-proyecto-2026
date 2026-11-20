<?php

namespace Tests\Feature;

use App\Models\Agreement;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class MobileProfileAndSigningTest extends ApiTestCase
{
    public function test_usuario_puede_guardar_su_firma_de_perfil_y_su_foto_privada(): void
    {
        $signature = ['strokes' => [[['x' => 12, 'y' => 18], ['x' => 42, 'y' => 30]]]];
        $this->as('consulta.fa@unlpam.example')
            ->putJson('/api/profile/signature', ['signature' => $signature])
            ->assertOk()
            ->assertJsonPath('data.signature.strokes.0.0.x', 12);

        $this->as('consulta.fa@unlpam.example')
            ->post('/api/profile/photo', [
                'photo' => UploadedFile::fake()->createWithContent(
                    'perfil.png',
                    base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/rWQAAAAASUVORK5CYII='),
                ),
            ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.photo_url', url('/api/profile/photo'));

        $this->as('consulta.fa@unlpam.example')->get('/api/profile/photo')->assertOk();
        Storage::disk('local')->assertExists(
            User::where('email', 'consulta.fa@unlpam.example')->value('profile_photo_path')
        );
    }

    public function test_firma_registra_hora_ubicacion_y_trazo_sin_exigirlos_a_clientes_existentes(): void
    {
        $agreement = Agreement::where('code', 'CM-COL-2026-018')->firstOrFail();
        $signature = ['strokes' => [[['x' => 10, 'y' => 20], ['x' => 80, 'y' => 45]]]];

        $this->as('revision@unlpam.example')
            ->postJson("/api/agreements/{$agreement->id}/transition", [
                'to' => 'firmado',
                'reason' => 'Firma presencial registrada',
                'signed_at' => now()->toDateString(),
                'signed_at_time' => now()->toIso8601String(),
                'signed_latitude' => -36.6201,
                'signed_longitude' => -64.2902,
                'signature_data' => $signature,
                'version' => $agreement->version,
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'firmado')
            ->assertJsonPath('data.signature_data.strokes.0.0.x', 10)
            ->assertJsonPath('data.signed_latitude', -36.6201);

        $this->assertDatabaseHas('agreements', [
            'id' => $agreement->id,
            'signed_longitude' => -64.2902,
        ]);
    }

    public function test_bandeja_de_firma_solo_esta_disponible_para_autoridad_firmante(): void
    {
        $this->as('revision@unlpam.example')
            ->getJson('/api/signatures/pending')
            ->assertOk()
            ->assertJsonStructure(['data', 'meta' => ['current_page', 'last_page', 'per_page', 'total']]);

        $this->as('gestion.fi@unlpam.example')->getJson('/api/signatures/pending')->assertForbidden();
        $this->as('admin@unlpam.example')->getJson('/api/signatures/pending')->assertForbidden();
    }

    public function test_firma_dibujada_rechaza_puntos_fuera_del_canvas(): void
    {
        $agreement = Agreement::where('code', 'CM-COL-2026-018')->firstOrFail();
        $this->as('revision@unlpam.example')
            ->postJson("/api/agreements/{$agreement->id}/transition", [
                'to' => 'firmado',
                'reason' => 'Firma presencial registrada',
                'signed_at' => now()->toDateString(),
                'signature_data' => ['strokes' => [[['x' => 500, 'y' => 20], ['x' => 80, 'y' => 45]]]],
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('signature_data.strokes.0.0.x');
    }
}
