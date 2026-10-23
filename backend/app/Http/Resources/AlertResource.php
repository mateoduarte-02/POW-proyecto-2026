<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Contenido mínimo del aviso: código y título, tipo, estado o fecha relevante
 * y un enlace a la pantalla autorizada (`link`, ruta del cliente).
 *
 * @mixin \App\Models\Alert
 */
class AlertResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $a = $this->agreement;
        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'title' => $this->title,
            'body' => $this->body,
            'read' => $this->read_at !== null,
            'created_at' => $this->created_at?->toIso8601String(),
            'agreement' => $a ? [
                'id' => $a->id,
                'code' => $a->code,
                'title' => $a->title,
                'type_label' => $a->type->label(),
                'status_label' => $a->status->label(),
                'ends_at' => $a->ends_at?->toDateString(),
            ] : null,
            'link' => $a ? "/convenios/{$a->id}" : null,
        ];
    }
}
