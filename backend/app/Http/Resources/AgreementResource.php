<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Agreement */
class AgreementResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $window = (int) config('convenios.alert_window_days', 90);
        $counterparts = $this->relationLoaded('parties')
            ? $this->parties->where('role', 'contraparte')->map(fn ($p) => $p->organization?->name)->filter()->values()
            : [];

        return [
            'id' => $this->id,
            'code' => $this->code,
            'title' => $this->title,
            'type' => $this->type->value,
            'type_label' => $this->type->label(),
            'is_internal' => $this->is_internal,
            'status' => $this->status->value,
            'status_label' => $this->status->label(),
            'unit' => $this->whenLoaded('unit', fn () => ['id' => $this->unit->id, 'code' => $this->unit->code, 'name' => $this->unit->name]),
            'unit_id' => $this->unit_id,
            'counterparts' => $counterparts,
            'signed_at' => $this->signed_at?->toDateString(),
            'starts_at' => $this->starts_at?->toDateString(),
            'ends_at' => $this->ends_at?->toDateString(),
            'ends_label' => $this->ends_at ? $this->ends_at->format('d/m/Y') : 'Sin vencimiento registrado',
            'notice_days' => $this->notice_days,
            'notice_date' => $this->noticeDate()?->toDateString(),
            'days_to_end' => $this->daysToEnd(),
            'validity' => $this->validity($window),
            'version' => $this->version,
            'updated_at' => $this->updated_at?->toIso8601String(),

            // Detalle de ficha
            $this->mergeWhen($request->routeIs('agreements.show', 'agreements.update', 'agreements.store', 'agreements.transition', 'qr.resolve'), fn () => [
                'object' => $this->object,
                'scope' => $this->scope,
                'obligations' => $this->obligations,
                'termination_conditions' => $this->termination_conditions,
                'legal_framework' => $this->legal_framework,
                'resolution_body' => $this->resolution_body?->value,
                'resolution_number' => $this->resolution_number,
                'resolution_year' => $this->resolution_year,
                'resolution_label' => $this->resolutionLabel(),
                'signed_at_time' => $this->signed_at_time?->toIso8601String(),
                'signed_latitude' => $this->signed_latitude,
                'signed_longitude' => $this->signed_longitude,
                'signature_data' => $this->signature_data,
                'file_reference' => $this->file_reference,
                'renewal_conditions' => $this->renewal_conditions,
                'confidentiality' => $this->confidentiality,
                'notes' => $this->notes,
                'reviewer' => $this->whenLoaded('reviewer', fn () => $this->reviewer ? ['id' => $this->reviewer->id, 'name' => $this->reviewer->name] : null),
                'parties' => $this->whenLoaded('parties', fn () => $this->parties->map(fn ($p) => [
                    'id' => $p->id,
                    'role' => $p->role,
                    'name' => $p->displayName(),
                    'unit_id' => $p->unit_id,
                    'organization_id' => $p->organization_id,
                    'cuit' => $p->organization?->cuit,
                    'representative' => $p->representative ? [
                        'id' => $p->representative->id,
                        'full_name' => $p->representative->full_name,
                        'position' => $p->representative->position,
                        'valid_from' => $p->representative->valid_from?->toDateString(),
                        'valid_to' => $p->representative->valid_to?->toDateString(),
                    ] : null,
                ])),
                'people' => $this->whenLoaded('people', fn () => $this->people->map(fn ($p) => [
                    'id' => $p->id,
                    'person_id' => $p->person_id,
                    'full_name' => $p->person?->full_name,
                    'role' => $p->role,
                    'starts_at' => $p->starts_at?->toDateString(),
                    'ends_at' => $p->ends_at?->toDateString(),
                    'career' => $p->career,
                    'weekly_hours' => $p->weekly_hours,
                    'stipend_amount' => $p->stipend_amount,
                    'insurance_policy' => $p->insurance_policy,
                    'tutor' => $p->tutor ? ['id' => $p->tutor->id, 'full_name' => $p->tutor->full_name] : null,
                ])),
                'documents' => $this->whenLoaded('documents', fn () => DocumentResource::collection($this->documents->sortByDesc('id')->values())),
                'antecedents' => $this->whenLoaded('antecedentLinks', fn () => $this->antecedentLinks->map(fn ($l) => [
                    'link_id' => $l->id, 'relation' => $l->relation,
                    'agreement' => $this->brief($l->related),
                ])),
                'derived' => $this->whenLoaded('derivedLinks', fn () => $this->derivedLinks->map(fn ($l) => [
                    'link_id' => $l->id, 'relation' => $l->relation,
                    'agreement' => $this->brief($l->agreement),
                ])),
                'transitions' => $this->whenLoaded('transitions', fn () => $this->transitions->sortByDesc('id')->values()->map(fn ($t) => [
                    'from' => $t->from_status, 'to' => $t->to_status, 'reason' => $t->reason,
                    'user' => $t->user?->name, 'at' => $t->created_at?->toIso8601String(),
                ])),
            ]),
        ];
    }

    private function brief($a): ?array
    {
        if (! $a) return null;
        return [
            'id' => $a->id, 'code' => $a->code, 'title' => $a->title,
            'type' => $a->type->value, 'type_label' => $a->type->label(),
            'status' => $a->status->value, 'status_label' => $a->status->label(),
            'unit_id' => $a->unit_id,
        ];
    }
}
