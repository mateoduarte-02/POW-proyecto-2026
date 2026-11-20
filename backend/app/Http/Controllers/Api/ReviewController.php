<?php

namespace App\Http\Controllers\Api;

use App\Enums\AgreementStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\AgreementResource;
use App\Http\Resources\ObservationResource;
use App\Models\Agreement;
use App\Models\ReviewObservation;
use App\Services\AgreementWorkflow;
use App\Services\AlertService;
use App\Services\OffensiveCommentFilter;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/**
 * Circuito de revisión: observaciones vinculadas al trámite y a su estado.
 * No son comentarios públicos: solo las ven usuarios con acceso al convenio.
 */
class ReviewController extends Controller
{
    /** GET /reviews — bandeja: convenios en revisión dentro del alcance. */
    public function queue(Request $r)
    {
        abort_unless(! $r->user()->hasRole('admin'), 403, 'Administración no tiene permiso para ver la bandeja de revisión.');
        $q = Agreement::with(['unit', 'parties.organization'])
            ->withCount(['observations as pending_observations' => fn ($o) => $o->whereNull('resolved_at')])
            ->visibleTo($r->user())
            ->where('status', AgreementStatus::Revision->value)
            ->orderBy('updated_at');
        if ($r->boolean('mine')) $q->where('reviewer_id', $r->user()->id);
        return AgreementResource::collection($q->get())->additional([
            'pending' => $q->get()->pluck('pending_observations', 'id'),
        ]);
    }

    public function index(Agreement $agreement)
    {
        Gate::authorize('view', $agreement);
        return ObservationResource::collection(
            $agreement->observations()->with(['author', 'responder', 'resolver'])->orderBy('id')->get()
        );
    }

    /** POST /agreements/{id}/observations */
    public function store(Request $r, Agreement $agreement, AlertService $alerts): JsonResponse
    {
        return $this->createObservation($r, $agreement, $alerts);
    }

    /** POST /mobile/agreements/{id}/observations */
    public function storeMobile(Request $r, Agreement $agreement, AlertService $alerts, OffensiveCommentFilter $filter): JsonResponse
    {
        return $this->createObservation($r, $agreement, $alerts, $filter);
    }

    /** POST /observations/{id}/respond — respuesta/corrección del equipo gestor. */
    public function respond(Request $r, ReviewObservation $observation): ObservationResource
    {
        return $this->saveResponse($r, $observation);
    }

    /** POST /mobile/observations/{id}/respond */
    public function respondMobile(Request $r, ReviewObservation $observation, OffensiveCommentFilter $filter): ObservationResource
    {
        return $this->saveResponse($r, $observation, $filter);
    }

    private function saveResponse(Request $r, ReviewObservation $observation, ?OffensiveCommentFilter $filter = null): ObservationResource
    {
        Gate::authorize('respond', $observation->agreement);
        $data = $r->validate(['response' => ['required', 'string', 'min:3', 'max:3000']]);
        $observation->update([
            'response' => $filter?->sanitize($data['response']) ?? $data['response'],
            'responded_by' => $r->user()->id,
            'responded_at' => now(),
        ]);
        Audit::log('observation.responded', $observation->agreement, ['observation_id' => $observation->id]);
        return new ObservationResource($observation->fresh(['author', 'responder', 'resolver']));
    }

    /** POST /observations/{id}/resolve — el equipo revisor da por resuelta la observación. */
    public function resolve(Request $r, ReviewObservation $observation): ObservationResource
    {
        Gate::authorize('review', $observation->agreement);
        $observation->update(['resolved_by' => $r->user()->id, 'resolved_at' => now()]);
        Audit::log('observation.resolved', $observation->agreement, ['observation_id' => $observation->id]);
        return new ObservationResource($observation->fresh(['author', 'responder', 'resolver']));
    }

    /** POST /agreements/{id}/return — devolver para corrección con observaciones. */
    public function returnForCorrection(Request $r, Agreement $agreement, AgreementWorkflow $workflow, AlertService $alerts): AgreementResource
    {
        Gate::authorize('review', $agreement);
        $data = $r->validate(['body' => ['required', 'string', 'min:5', 'max:3000']],
            ['body.required' => 'Escribí al menos una observación para devolver el convenio.']);

        $a = DB::transaction(function () use ($r, $agreement, $workflow, $alerts, $data) {
            $obs = $agreement->observations()->create([
                'status_at' => $agreement->status->value,
                'author_id' => $r->user()->id,
                'body' => $data['body'],
            ]);
            $alerts->observationAdded($agreement, $obs->id);
            return $workflow->transition($agreement, AgreementStatus::Borrador, 'Devuelto para corrección: ' . $data['body'], $r->user());
        });

        return new AgreementResource($a->load(['unit', 'parties.organization']));
    }

    private function createObservation(Request $r, Agreement $agreement, AlertService $alerts, ?OffensiveCommentFilter $filter = null): JsonResponse
    {
        Gate::authorize('review', $agreement);
        $data = $r->validate(['body' => ['required', 'string', 'min:5', 'max:3000']]);
        $obs = $agreement->observations()->create([
            'status_at' => $agreement->status->value,
            'author_id' => $r->user()->id,
            'body' => $filter?->sanitize($data['body']) ?? $data['body'],
        ]);
        Audit::log('observation.created', $agreement, ['observation_id' => $obs->id]);
        $alerts->observationAdded($agreement, $obs->id);
        return (new ObservationResource($obs->load('author')))->response()->setStatusCode(201);
    }
}
