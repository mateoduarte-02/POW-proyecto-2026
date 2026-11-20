<?php

namespace App\Http\Resources;

use App\Models\Document;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Document */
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
            'verification_mark' => [
                'generated_by' => 'api',
                'source' => $this->upload_source,
                'source_label' => $this->upload_source === 'mobile' ? 'App móvil' : 'Web/API',
                'uploaded_by' => $this->uploader?->name,
                'uploaded_by_email' => $this->uploader?->email,
                'agreement_code' => $this->agreement?->code,
                'uploaded_at' => $this->created_at?->toIso8601String(),
                'sha256' => $this->sha256,
            ],
            // Ruta autenticada; los archivos nunca se sirven desde /public.
            'download_url' => url("/api/documents/{$this->id}/download"),
        ];
    }
}
