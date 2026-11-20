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
            ? $this->ok('parties_min', "Partes registradas: {$n}.", "parties_min:{$n}")
            : $this->error('parties_min', 'Deben registrarse al menos dos partes antes de aprobar.', "parties_min:{$n}");

        // 2. Documento principal.
        $hasPrincipalDocument = $a->documents->contains('category', 'principal');
        $checks[] = $hasPrincipalDocument
            ? $this->ok('principal_document', 'Documento principal adjunto.', 'principal_document:present')
            : $this->error('principal_document', 'Falta adjuntar el documento principal (PDF).', 'principal_document:missing');

        // 3. Carga horaria de los pasantes.
        if ($a->type === AgreementType::EspecificoPasantia) {
            $max = config('convenios.internship.max_weekly_hours');
            $over = $a->people->where('role', 'pasante')->filter(fn ($p) => $p->weekly_hours > $max);
            foreach ($over as $p) {
                $name = $p->person?->full_name ?? 'Pasante';
                $hours = number_format((float) $p->weekly_hours, 2, '.', '');
                $checks[] = $this->error('weekly_hours', "{$name}: {$p->weekly_hours} h semanales supera el máximo de {$max} h.", "weekly_hours:{$p->id}:{$hours}");
            }
            if ($over->isEmpty()) {
                $checks[] = $this->ok('weekly_hours', "Pasantes dentro del máximo de {$max} h semanales.", 'weekly_hours:ok');
            }
        }

        return $checks;
    }

    public function withResolutions(Agreement $agreement, array $checks): array
    {
        $resolutions = $agreement->complianceResolutions()
            ->with('resolver')
            ->whereIn('check_key', array_column($checks, 'key'))
            ->get()
            ->keyBy('check_key');

        return array_map(function (array $check) use ($resolutions): array {
            $resolution = $resolutions->get($check['key']);
            return $check + [
                'resolved' => $resolution !== null,
                'resolution' => $resolution ? [
                    'reason' => $resolution->reason,
                    'resolved_by' => $resolution->resolver?->name,
                    'resolved_at' => $resolution->resolved_at?->toIso8601String(),
                ] : null,
            ];
        }, $checks);
    }

    public function hasErrors(array $checks): bool
    {
        return collect($checks)->contains(fn (array $check) => $check['level'] === 'error' && ! ($check['resolved'] ?? false));
    }

    private function ok(string $code, string $message, string $key): array { return ['key' => $key, 'code' => $code, 'level' => 'ok', 'message' => $message]; }
    private function error(string $code, string $message, string $key): array { return ['key' => $key, 'code' => $code, 'level' => 'error', 'message' => $message]; }
}
