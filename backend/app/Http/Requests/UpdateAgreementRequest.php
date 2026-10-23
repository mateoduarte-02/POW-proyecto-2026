<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateAgreementRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        // `version` es la versión que el cliente leyó: si no coincide con la
        // actual se responde 409 y no se sobrescribe nada (bloqueo optimista).
        return AgreementRules::fields(false, $this->all()) + ['version' => ['required', 'integer', 'min:1']];
    }

    public function messages(): array
    {
        return AgreementRules::messages();
    }
}
