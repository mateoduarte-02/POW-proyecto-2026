<?php

namespace App\Http\Requests;

use App\Enums\AgreementType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreAgreementRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // la policy se evalúa en el controlador con la unidad elegida
    }

    public function rules(): array
    {
        return AgreementRules::fields(true, $this->all()) + [
            'type' => ['required', Rule::enum(AgreementType::class)],
            // vínculo inicial opcional: específico→marco o adenda→instrumento
            'related_id' => ['nullable', 'integer', 'exists:agreements,id'],
            'relation' => ['nullable', 'required_with:related_id', Rule::in(['enmarca', 'modifica', 'renueva', 'sustituye'])],
        ];
    }

    public function messages(): array
    {
        return AgreementRules::messages();
    }
}
