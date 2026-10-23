<?php

namespace App\Enums;

/**
 * Tipos de instrumento. Para incorporar un tipo nuevo alcanza con agregar
 * un caso aquí (prefijo de código, familia y si es marco).
 */
enum AgreementType: string
{
    case MarcoColaboracion = 'marco_colaboracion';
    case EspecificoColaboracion = 'especifico_colaboracion';
    case MarcoPasantia = 'marco_pasantia';
    case EspecificoPasantia = 'especifico_pasantia';
    case Adenda = 'adenda';

    public function label(): string
    {
        return match ($this) {
            self::MarcoColaboracion => 'Marco de colaboración',
            self::EspecificoColaboracion => 'Específico de colaboración',
            self::MarcoPasantia => 'Marco de pasantía',
            self::EspecificoPasantia => 'Específico de pasantía',
            self::Adenda => 'Adenda',
        };
    }

    /** Prefijo del código único: CM-COL-2026-001 */
    public function prefix(): string
    {
        return match ($this) {
            self::MarcoColaboracion => 'CM-COL',
            self::EspecificoColaboracion => 'CE-COL',
            self::MarcoPasantia => 'CM-PAS',
            self::EspecificoPasantia => 'CE-PAS',
            self::Adenda => 'AD',
        };
    }

    /** Familia: colaboracion | pasantia | adenda */
    public function family(): string
    {
        return match ($this) {
            self::MarcoColaboracion, self::EspecificoColaboracion => 'colaboracion',
            self::MarcoPasantia, self::EspecificoPasantia => 'pasantia',
            self::Adenda => 'adenda',
        };
    }

    public function isFramework(): bool
    {
        return $this === self::MarcoColaboracion || $this === self::MarcoPasantia;
    }

    public function isSpecific(): bool
    {
        return $this === self::EspecificoColaboracion || $this === self::EspecificoPasantia;
    }

    /** Marco compatible para un específico (misma familia). */
    public function compatibleFramework(): ?self
    {
        return match ($this) {
            self::EspecificoColaboracion => self::MarcoColaboracion,
            self::EspecificoPasantia => self::MarcoPasantia,
            default => null,
        };
    }

    public static function options(): array
    {
        return array_map(fn (self $t) => ['value' => $t->value, 'label' => $t->label()], self::cases());
    }
}
