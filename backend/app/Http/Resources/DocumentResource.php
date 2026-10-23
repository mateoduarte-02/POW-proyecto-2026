<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Document */
class DocumentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'category' => $this->category,
            'version' => $this->version,
            'original_name' => $this->original_name,
            'size_bytes' => $this->size_bytes,
            'sha256' => $this->sha256,
            'uploaded_by' => $this->uploader?->name,
            'created_at' => $this->created_at?->toIso8601String(),
            // Ruta autenticada; los archivos nunca se sirven desde /public.
            'download_url' => url("/api/documents/{$this->id}/download"),
        ];
    }
}
