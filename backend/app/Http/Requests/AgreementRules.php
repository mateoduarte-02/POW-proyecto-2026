<?php

namespace App\Http\Requests;

use App\Enums\AgreementType;
use App\Enums\ResolutionBody;
use Illuminate\Validation\Rule;

/** Reglas compartidas por alta, edición y sincronización. */
class AgreementRules
{
    /** Opciones del select "Marco legal". */
    public const MARCOS_LEGALES = [
        'Estatuto universitario',
        'Resolución de Consejo Superior',
        'Régimen académico',
        'Reglamentaciones específicas',
    ];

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
            'legal_framework' => ['nullable', Rule::in(self::MARCOS_LEGALES)],
            // El número y el año de la resolución se asignan solos al crear el convenio.
            'resolution_body' => ['nullable', Rule::enum(ResolutionBody::class)],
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
            'legal_framework.in' => 'Elegí un marco legal de la lista.',
            'version.required' => 'Falta la versión del registro sobre la que se editó.',
        ];
    }
}
