<?php

namespace App\Services;

use App\Enums\AgreementType;
use App\Models\Agreement;

/**
 * Verificador de requisitos (innovación del proyecto).
 *
 * Revisa tres reglas antes de aprobar un convenio:
 *  1. Que tenga al menos dos partes.
 *  2. Que tenga el documento principal en PDF.
 *  3. En pasantías: que ningún pasante supere las 20 h semanales (Ley 26.427, art. 13).
 *
 * Cada control vuelve con nivel "ok" (cumplido) o "error" (bloquea la aprobación).
 */
class ComplianceChecker
{
    /** @return array<int, array{code:string, level:string, message:string}> */
    public function check(Agreement $a): array
    {
        $a->loadMissing(['parties', 'documents', 'people.person']);
        $checks = [];

        // 1. Al menos dos partes.
        $n = $a->parties->count();
        $checks[] = $n >= 2
            ? $this->ok('parties_min', "Partes registradas: {$n}.")
            : $this->error('parties_min', 'Deben registrarse al menos dos partes antes de aprobar.');

        // 2. Documento principal.
        $checks[] = $a->documents->contains('category', 'principal')
            ? $this->ok('principal_document', 'Documento principal adjunto.')
            : $this->error('principal_document', 'Falta adjuntar el documento principal (PDF).');

        // 3. Carga horaria de los pasantes.
        if ($a->type === AgreementType::EspecificoPasantia) {
            $max = config('convenios.internship.max_weekly_hours');
            $over = $a->people->where('role', 'pasante')->filter(fn ($p) => $p->weekly_hours > $max);
            foreach ($over as $p) {
                $name = $p->person?->full_name ?? 'Pasante';
                $checks[] = $this->error('weekly_hours', "{$name}: {$p->weekly_hours} h semanales supera el máximo de {$max} h.");
            }
            if ($over->isEmpty()) {
                $checks[] = $this->ok('weekly_hours', "Pasantes dentro del máximo de {$max} h semanales.");
            }
        }

        return $checks;
    }

    public function hasErrors(array $checks): bool
    {
        return collect($checks)->contains('level', 'error');
    }

    private function ok(string $code, string $m): array { return ['code' => $code, 'level' => 'ok', 'message' => $m]; }
    private function error(string $code, string $m): array { return ['code' => $code, 'level' => 'error', 'message' => $m]; }
}
