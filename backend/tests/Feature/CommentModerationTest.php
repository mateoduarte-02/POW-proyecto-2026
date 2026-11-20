<?php

namespace Tests\Feature;

use App\Models\Agreement;
use App\Models\ReviewObservation;
use App\Models\User;

class CommentModerationTest extends ApiTestCase
{
    public function test_offensive_observation_is_stored_only_as_the_neutral_marker(): void
    {
        $agreement = Agreement::where('code', 'CE-PAS-2026-044')->firstOrFail();

        $response = $this->as('revision@unlpam.example')->postJson(
            "/api/mobile/agreements/{$agreement->id}/observations",
            ['body' => 'Esto es una MIERDA, cambien todo.']
        )->assertCreated();

        $observationId = $response->json('data.id');
        $this->assertSame('comentario ofensivo', $response->json('data.body'));
        $this->assertSame('comentario ofensivo', ReviewObservation::findOrFail($observationId)->body);
        $this->assertDatabaseMissing('review_observations', ['body' => 'Esto es una MIERDA, cambien todo.']);
    }

    public function test_non_offensive_observation_is_preserved(): void
    {
        $agreement = Agreement::where('code', 'CE-PAS-2026-044')->firstOrFail();
        $comment = 'Falta adjuntar el anexo con las fechas.';

        $response = $this->as('revision@unlpam.example')->postJson(
            "/api/mobile/agreements/{$agreement->id}/observations",
            ['body' => $comment]
        )->assertCreated();

        $this->assertSame($comment, $response->json('data.body'));
    }

    public function test_mobile_response_is_moderated_but_web_comments_are_unchanged(): void
    {
        $agreement = Agreement::where('code', 'CE-PAS-2026-044')->firstOrFail();
        $observation = $agreement->observations()->create([
            'status_at' => $agreement->status->value,
            'author_id' => User::where('email', 'revision@unlpam.example')->value('id'),
            'body' => 'Falta aclarar las fechas del convenio.',
        ]);

        $this->asGestionForUnit($agreement->unit_id)->postJson(
            "/api/mobile/observations/{$observation->id}/respond",
            ['response' => 'Esto es una mierda.']
        )->assertOk()->assertJsonPath('data.response', 'comentario ofensivo');

        $webResponse = $this->as('revision@unlpam.example')->postJson(
            "/api/agreements/{$agreement->id}/observations",
            ['body' => 'Esto es una mierda.']
        )->assertCreated();
        $this->assertSame('Esto es una mierda.', $webResponse->json('data.body'));
    }
}
