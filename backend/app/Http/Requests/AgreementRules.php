<?php

namespace App\Http\Requests;

use App\Enums\AgreementType;
use App\Enums\ResolutionBody;
use Illuminate\Validation\Rule;

/** Reglas compartidas por alta, edición y sincronización. */
class AgreementRules
{
    public static function fields(bool $creating, array $input = []): array
    {
        $req = $creating ? 'required' : 'sometimes';
        // after_or_equal solo si llegan ambas fechas; en ediciones parciales el
        // controlador compara contra la fecha ya guardada.
        $endsRule = ['nullable', 'date'];
        if (! empty($input['starts_at'])) $endsRule[] = 'after_or_equal:starts_at';
        return [
            'title' => [$req, 'string', 'min:5', 'max:200'],
            'unit_id' => [$req, 'integer', 'exists:units,id'],
            'is_internal' => ['sometimes', 'boolean'],
            'object' => ['nullable', 'string', 'max:5000'],
            'scope' => ['nullable', 'string', 'max:5000'],
            'obligations' => ['nullable', 'string', 'max:5000'],
            'termination_conditions' => ['nullable', 'string', 'max:3000'],
            'legal_framework' => ['nullable', 'string', 'max:200'],
            'resolution_body' => ['nullable', Rule::enum(ResolutionBody::class), 'required_with:resolution_number'],
            'resolution_number' => ['nullable', 'integer', 'min:1', 'max:99999', 'required_with:resolution_body'],
            'resolution_year' => ['nullable', 'integer', 'min:1958', 'max:' . (date('Y') + 1), 'required_with:resolution_number'],
            'file_reference' => ['nullable', 'string', 'max:60'],
            'renewal_conditions' => ['nullable', 'string', 'max:3000'],
            'confidentiality' => ['sometimes', Rule::in(['ninguna', 'estandar', 'reservada'])],
            'notes' => ['nullable', 'string', 'max:3000'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => $endsRule,
            'notice_days' => ['nullable', 'integer', 'min:0', 'max:730'],
        ];
    }

    public static function messages(): array
    {
        return [
            'title.required' => 'Ingresá un título para identificar el convenio.',
            'title.min' => 'El título debe tener al menos 5 caracteres.',
            'ends_at.after_or_equal' => 'El vencimiento no puede ser anterior al inicio.',
            'resolution_number.required_with' => 'Completá número y año de la resolución.',
            'resolution_year.required_with' => 'Completá el año de la resolución.',
            'resolution_body.required_with' => 'Indicá el órgano que emitió la resolución.',
            'version.required' => 'Falta la versión del registro sobre la que se editó.',
        ];
    }
}
