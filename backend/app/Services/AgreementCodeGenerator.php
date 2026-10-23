<?php

namespace App\Services;

use App\Enums\AgreementType;
use App\Models\Agreement;

/**
 * Código único legible: PREFIJO-AÑO-SECUENCIA (p. ej. CE-PAS-2026-007).
 * La secuencia es correlativa por prefijo y año. Se calcula dentro de la
 * transacción de alta con bloqueo para evitar duplicados concurrentes;
 * además la columna `code` tiene índice único.
 */
class AgreementCodeGenerator
{
    public function next(AgreementType $type, ?int $year = null): string
    {
        $year ??= (int) now()->format('Y');
        $prefix = $type->prefix() . '-' . $year . '-';

        $last = Agreement::where('code', 'like', $prefix . '%')
            ->lockForUpdate()
            ->orderByDesc('code')
            ->value('code');

        $seq = $last ? ((int) substr($last, strlen($prefix))) + 1 : 1;

        return $prefix . str_pad((string) $seq, 3, '0', STR_PAD_LEFT);
    }
}
