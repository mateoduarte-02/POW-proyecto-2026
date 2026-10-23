<?php

namespace App\Enums;

/**
 * Órganos que emiten actos resolutivos en la UNLPam
 * (tomados de la clasificación del Sistema de Actos Resolutivos).
 * La resolución de un convenio se registra como órgano + número + año.
 */
enum ResolutionBody: string
{
    case AsambleaUniversitaria = 'asamblea';
    case ConsejoSuperior = 'consejo_superior';
    case Rector = 'rector';
    case ConsejoDirectivo = 'consejo_directivo';
    case Decanato = 'decanato';

    public function label(): string
    {
        return match ($this) {
            self::AsambleaUniversitaria => 'Asamblea Universitaria',
            self::ConsejoSuperior => 'Consejo Superior',
            self::Rector => 'Rector',
            self::ConsejoDirectivo => 'Consejo Directivo',
            self::Decanato => 'Decanato',
        };
    }

    public function abbreviation(): string
    {
        return match ($this) {
            self::AsambleaUniversitaria => 'AU',
            self::ConsejoSuperior => 'CS',
            self::Rector => 'R',
            self::ConsejoDirectivo => 'CD',
            self::Decanato => 'D',
        };
    }

    public static function options(): array
    {
        return array_map(fn (self $b) => ['value' => $b->value, 'label' => $b->label()], self::cases());
    }
}
