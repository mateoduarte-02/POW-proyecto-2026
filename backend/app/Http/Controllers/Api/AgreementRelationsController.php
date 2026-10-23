<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\AgreementLink;
use App\Models\AgreementParty;
use App\Models\AgreementPerson;
use App\Models\Representative;
use App\Services\LinkService;
use App\Support\Audit;
use App\Support\DomainRuleException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** Partes, personas vinculadas y relaciones entre instrumentos de un convenio. */
class AgreementRelationsController extends Controller
{
    // ---------------- Partes ----------------

    public function storeParty(Request $r, Agreement $agreement): JsonResponse
    {
        Gate::authorize('manage', $agreement);
        $data = $r->validate([
            'role' => ['required', Rule::in(['unlpam', 'contraparte'])],
            'unit_id' => ['nullable', 'required_if:role,unlpam', 'exists:units,id'],
            'organization_id' => ['nullable', 'required_if:role,contraparte', 'exists:organizations,id'],
            'representative_id' => ['nullable', 'exists:representatives,id'],
        ]);

        if (! empty($data['representative_id'])) {
            $rep = Representative::find($data['representative_id']);
            $belongs = $data['role'] === 'unlpam'
                ? $rep->unit_id === (int) $data['unit_id']
                : $rep->organization_id === (int) $data['organization_id'];
            if (! $belongs) {
                throw new DomainRuleException('El representante no pertenece a esa parte.', 'representative_mismatch');
            }
        }

        $exists = $agreement->parties()
            ->where('role', $data['role'])
            ->where($data['role'] === 'unlpam' ? 'unit_id' : 'organization_id', $data['role'] === 'unlpam' ? $data['unit_id'] : $data['organization_id'])
            ->first();

        $party = $exists
            ? tap($exists)->update(['representative_id' => $data['representative_id'] ?? $exists->representative_id])
            : $agreement->parties()->create($data);

        $agreement->increment('version');
        Audit::log('agreement.party_saved', $agreement, ['party_id' => $party->id]);
        return response()->json(['data' => $party->load(['unit', 'organization', 'representative'])], $exists ? 200 : 201);
    }

    public function destroyParty(Agreement $agreement, AgreementParty $party): JsonResponse
    {
        Gate::authorize('manage', $agreement);
        abort_unless($party->agreement_id === $agreement->id, 404);
        abort_unless($agreement->status->isEditable(), 422, 'Solo se pueden quitar partes de un borrador.');
        $party->delete();
        $agreement->increment('version');
        Audit::log('agreement.party_removed', $agreement, ['party_id' => $party->id]);
        return response()->json(null, 204);
    }

    // ---------------- Personas ----------------

    public function storePerson(Request $r, Agreement $agreement): JsonResponse
    {
        Gate::authorize('manage', $agreement);
        $data = $r->validate([
            'person_id' => ['required', 'exists:people,id'],
            'role' => ['required', Rule::in(['responsable', 'pasante', 'tutor_docente', 'tutor_organizacion', 'investigador', 'otro'])],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after_or_equal:starts_at'],
            'career' => ['nullable', 'string', 'max:120'],
            'weekly_hours' => ['nullable', 'integer', 'min:1', 'max:60'],
            'stipend_amount' => ['nullable', 'numeric', 'min:0'],
            'insurance_policy' => ['nullable', 'string', 'max:60'],
            'tutor_person_id' => ['nullable', 'exists:people,id', 'different:person_id'],
        ]);
        $link = $agreement->people()->create($data);
        $agreement->increment('version');
        Audit::log('agreement.person_added', $agreement, ['agreement_person_id' => $link->id, 'role' => $link->role]);
        return response()->json(['data' => $link->load(['person', 'tutor'])], 201);
    }

    public function destroyPerson(Agreement $agreement, AgreementPerson $person): JsonResponse
    {
        Gate::authorize('manage', $agreement);
        abort_unless($person->agreement_id === $agreement->id, 404);
        $person->delete();
        $agreement->increment('version');
        Audit::log('agreement.person_removed', $agreement, ['agreement_person_id' => $person->id]);
        return response()->json(null, 204);
    }

    // ---------------- Vínculos ----------------

    /** GET /agreements/{id}/links */
    public function links(Agreement $agreement): JsonResponse
    {
        Gate::authorize('view', $agreement);
        $map = fn (AgreementLink $l, Agreement $other) => [
            'link_id' => $l->id, 'relation' => $l->relation,
            'agreement' => [
                'id' => $other->id, 'code' => $other->code, 'title' => $other->title,
                'type_label' => $other->type->label(), 'status' => $other->status->value, 'status_label' => $other->status->label(),
            ],
        ];
        return response()->json([
            'antecedents' => $agreement->antecedentLinks()->with('related')->get()->map(fn ($l) => $map($l, $l->related)),
            'derived' => $agreement->derivedLinks()->with('agreement')->get()->map(fn ($l) => $map($l, $l->agreement)),
        ]);
    }

    /** POST /agreements/{id}/links */
    public function storeLink(Request $r, Agreement $agreement, LinkService $service): JsonResponse
    {
        Gate::authorize('manage', $agreement);
        $data = $r->validate([
            'related_id' => ['required', 'integer', 'exists:agreements,id'],
            'relation' => ['required', Rule::in(['enmarca', 'modifica', 'renueva', 'sustituye'])],
        ]);
        $related = Agreement::findOrFail($data['related_id']);
        Gate::authorize('view', $related);
        $link = $service->link($agreement, $related, $data['relation'], $r->user());
        return response()->json(['data' => $link], 201);
    }

    public function destroyLink(Agreement $agreement, AgreementLink $link): JsonResponse
    {
        Gate::authorize('manage', $agreement);
        abort_unless($link->agreement_id === $agreement->id, 404);
        abort_unless($agreement->status->isEditable(), 422, 'Solo se pueden quitar vínculos de un borrador.');
        $link->delete();
        Audit::log('agreement.unlinked', $agreement, ['related_id' => $link->related_id, 'relation' => $link->relation]);
        return response()->json(null, 204);
    }
}
