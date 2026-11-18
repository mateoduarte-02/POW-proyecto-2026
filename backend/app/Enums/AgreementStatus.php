<?php

namespace App\Enums;

/**
 * Circuito de estados. La tabla TRANSITIONS es la única fuente de verdad:
 * qué transición existe y qué roles pueden ejecutarla.
 */
enum AgreementStatus: string
{
    case Borrador = 'borrador';
    case Revision = 'revision';
    case Aprobado = 'aprobado';
    case Firmado = 'firmado';
    case Rescindido = 'rescindido';
    case Archivado = 'archivado';

    /** from => [to => roles permitidos] */
    public const TRANSITIONS = [
        'borrador' => ['revision' => ['admin', 'gestion']],
        'revision' => ['aprobado' => ['admin', 'revision'], 'borrador' => ['admin', 'revision']],
        'aprobado' => ['firmado' => ['revision'], 'borrador' => ['admin']], // firma la autoridad firmante
        'firmado' => ['rescindido' => ['admin', 'gestion'], 'archivado' => ['admin']],
        'rescindido' => ['archivado' => ['admin']],
        'archivado' => [],
    ];

    public function label(): string
    {
        return match ($this) {
            self::Borrador => 'Borrador',
            self::Revision => 'En revisión',
            self::Aprobado => 'Aprobado',
            self::Firmado => 'Firmado',
            self::Rescindido => 'Rescindido',
            self::Archivado => 'Archivado',
        };
    }

    public function canTransitionTo(self $to): bool
    {
        return array_key_exists($to->value, self::TRANSITIONS[$this->value]);
    }

    public function rolesFor(self $to): array
    {
        return self::TRANSITIONS[$this->value][$to->value] ?? [];
    }

    /** Solo un borrador admite edición de la ficha. */
    public function isEditable(): bool
    {
        return $this === self::Borrador;
    }

    public static function options(): array
    {
        return array_map(fn (self $s) => ['value' => $s->value, 'label' => $s->label()], self::cases());
    }
}
