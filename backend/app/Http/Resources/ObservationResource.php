<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\ReviewObservation */
class ObservationResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'agreement_id' => $this->agreement_id,
            'status_at' => $this->status_at,
            'author' => $this->author?->name,
            'body' => $this->body,
            'response' => $this->response,
            'responded_by' => $this->responder?->name,
            'responded_at' => $this->responded_at?->toIso8601String(),
            'resolved_by' => $this->resolver?->name,
            'resolved_at' => $this->resolved_at?->toIso8601String(),
            'pending' => $this->resolved_at === null,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
