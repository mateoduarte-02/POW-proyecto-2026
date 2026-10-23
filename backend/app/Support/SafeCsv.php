<?php

namespace App\Support;

/**
 * Escritura de CSV segura frente a inyección de fórmulas (CSV/Formula injection).
 * Toda celda que empiece con = + - @ tab o retorno se antepone con un apóstrofo,
 * para que la planilla la trate como texto y no la ejecute.
 */
class SafeCsv
{
    public static function cell(mixed $value): string
    {
        $s = $value === null ? '' : (string) $value;
        if ($s !== '' && in_array($s[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
            $s = "'" . $s;
        }
        return $s;
    }

    /** @param resource $handle */
    public static function row($handle, array $cells): void
    {
        fputcsv($handle, array_map([self::class, 'cell'], $cells), ',', '"', '\\');
    }
}
