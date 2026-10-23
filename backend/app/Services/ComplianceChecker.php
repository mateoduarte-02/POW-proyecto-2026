<?php

namespace App\Services;

use App\Enums\AgreementStatus;
use App\Enums\AgreementType;
use App\Models\Agreement;
use App\Models\AgreementPerson;
use Carbon\CarbonInterface;

/**
 * Verificador de requisitos del instrumento (innovación del proyecto).
 *
 * Devuelve una lista de controles con nivel:
 *  - error:   bloquea la aprobación
 *  - warning: se informa pero no bloquea
 *  - ok:      control cumplido
 *
 * Incluye las reglas de pasantías (carga horaria, duración, tutores) y la
 * verificación de que cada representante estaba en funciones a la fecha de firma.
 */
class ComplianceChecker
{
    /** @return array<int, array{code:string, level:string, message:string}> */
    public function check(Agreement $a): array
    {
        $a->loadMissing(['parties.representative', 'documents', 'antecedentLinks.related', 'people.person']);
        $checks = [];

        // 1. Al menos dos partes antes de aprobar.
        $n = $a->parties->count();
        $checks[] = $n >= 2
            ? $this->ok('parties_min', "Partes registradas: {$n}.")
            : $this->error('parties_min', 'Deben registrarse al menos dos partes antes de aprobar.');

        // 2. Documento principal.
        $checks[] = $a->documents->contains('category', 'principal')
            ? $this->ok('principal_document', 'Documento principal adjunto.')
            : $this->error('principal_document', 'Falta adjuntar el documento principal (PDF).');

        // 3. Coherencia de fechas.
        if ($a->starts_at && $a->ends_at && $a->ends_at->lt($a->starts_at)) {
            $checks[] = $this->error('dates', 'El vencimiento es anterior a la fecha de inicio.');
        }

        // 4. Relaciones obligatorias según tipo.
        $relations = $a->antecedentLinks->pluck('relation')->all();
        if ($a->type->isSpecific() && ! in_array('enmarca', $relations, true)) {
            $checks[] = $this->warning('framework_link', 'El convenio específico no está vinculado a un convenio marco compatible.');
        }
        if ($a->type === AgreementType::Adenda && ! in_array('modifica', $relations, true)) {
            $checks[] = $this->error('amendment_target', 'La adenda debe vincularse con el instrumento que modifica.');
        }

        // 5. Reglas de pasantía.
        if ($a->type === AgreementType::EspecificoPasantia) {
            array_push($checks, ...$this->internshipChecks($a));
        }

        // 6. Firmantes en funciones a la fecha de firma.
        if ($a->signed_at) {
            array_push($checks, ...$this->signatoryChecks($a, $a->signed_at));
        }

        return $checks;
    }

    public function hasErrors(array $checks): bool
    {
        return collect($checks)->contains('level', 'error');
    }

    private function internshipChecks(Agreement $a): array
    {
        $cfg = config('convenios.internship');
        $out = [];
        $interns = $a->people->where('role', 'pasante');

        if ($interns->isEmpty()) {
            return [$this->warning('interns', 'No hay pasantes registrados en el convenio específico.')];
        }

        foreach ($interns as $p) {
            $name = $p->person?->full_name ?? 'Pasante';

            if ($p->weekly_hours === null) {
                $out[] = $this->warning('weekly_hours', "{$name}: falta la carga horaria semanal.");
            } elseif ($p->weekly_hours > $cfg['max_weekly_hours']) {
                $out[] = $this->error('weekly_hours', "{$name}: {$p->weekly_hours} h semanales supera el máximo de {$cfg['max_weekly_hours']} h.");
            }

            $from = $p->starts_at ?? $a->starts_at;
            $to = $p->ends_at ?? $a->ends_at;
            if ($from && $to) {
                $months = $from->diffInMonths($to);
                if ($months < $cfg['min_months']) {
                    $out[] = $this->error('duration', "{$name}: la duración es menor a {$cfg['min_months']} meses.");
                } elseif ($months > $cfg['max_months']) {
                    $out[] = $this->error('duration', "{$name}: la duración supera {$cfg['max_months']} meses. Una extensión debe registrarse como renovación.");
                }
            } else {
                $out[] = $this->warning('duration', "{$name}: faltan fechas de inicio o fin de la pasantía.");
            }

            if (! $p->insurance_policy) {
                $out[] = $this->warning('insurance', "{$name}: falta registrar la póliza de seguro.");
            }

            if ($p->tutor_person_id) {
                $count = $this->activeInternsForTutor($p->tutor_person_id);
                if ($count > $cfg['max_interns_per_tutor']) {
                    $out[] = $this->error('tutor_load', "La persona tutora de {$name} tiene {$count} pasantes activos (máximo {$cfg['max_interns_per_tutor']}).");
                }
            } else {
                $out[] = $this->warning('tutor', "{$name}: no tiene tutor/a asignado/a.");
            }
        }

        if (! collect($out)->contains('level', 'error')) {
            $out[] = $this->ok('internship_rules', 'Carga horaria y duración dentro de los límites.');
        }
        return $out;
    }

    private function activeInternsForTutor(int $tutorId): int
    {
        return AgreementPerson::where('role', 'pasante')
            ->where('tutor_person_id', $tutorId)
            ->whereHas('agreement', fn ($q) => $q->whereIn('status', [
                AgreementStatus::Revision->value, AgreementStatus::Aprobado->value, AgreementStatus::Firmado->value,
            ]))
            ->where(fn ($q) => $q->whereNull('ends_at')->orWhereDate('ends_at', '>=', today()))
            ->count();
    }

    private function signatoryChecks(Agreement $a, CarbonInterface $date): array
    {
        $out = [];
        foreach ($a->parties as $party) {
            $label = $party->displayName();
            if (! $party->representative) {
                $out[] = $this->warning('signatory', "{$label}: sin representante registrado.");
            } elseif (! $party->representative->wasInOfficeOn($date)) {
                $out[] = $this->warning('signatory', "{$party->representative->full_name} no figura en funciones el {$date->format('d/m/Y')} ({$label}).");
            }
        }
        return $out;
    }

    private function ok(string $code, string $m): array { return ['code' => $code, 'level' => 'ok', 'message' => $m]; }
    private function warning(string $code, string $m): array { return ['code' => $code, 'level' => 'warning', 'message' => $m]; }
    private function error(string $code, string $m): array { return ['code' => $code, 'level' => 'error', 'message' => $m]; }
}
