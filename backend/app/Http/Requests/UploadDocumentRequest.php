<?php

namespace App\Http\Requests;

use App\Models\Document;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UploadDocumentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            // Sin regla `mimetypes` para no depender de la extensión fileinfo de PHP:
            // el controlador verifica la firma binaria "%PDF-" del archivo.
            'file' => ['required', 'file', 'extensions:pdf', 'max:' . config('convenios.documents.max_kb')],
            'category' => ['required', Rule::in(Document::CATEGORIES)],
        ];
    }

    public function messages(): array
    {
        return [
            'file.extensions' => 'Solo se admiten archivos PDF.',
            'file.max' => 'El archivo supera el máximo de 20 MB.',
            'category.in' => 'La categoría debe ser principal, anexo, dictamen, resolución u otro.',
        ];
    }
}
