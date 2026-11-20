<?php

namespace App\Services;

use App\Enums\AgreementStatus;
use App\Models\Agreement;
use App\Models\StatusTransition;
use App\Models\User;
use App\Support\Audit;
use App\Support\DomainRuleException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Ejecuta las transiciones del circuito de estados, valida las reglas de cada
 * paso, registra la transición con su fundamento y dispara los avisos.
 *
 * La aprobación es administrativa: no equivale a firma digital ni a una
 * certificación de legalidad.
 */
class AgreementWorkflow
{
    public function __construct(
        private readonly ComplianceChecker $compliance,
        private readonly AlertService $alerts,
    ) {}

    public function transition(Agreement $a, AgreementStatus $to, string $reason, User $user, array $extra = []): Agreement
    {
        $from = $a->status;

        if (! $from->canTransitionTo($to)) {
            throw new DomainRuleException("No se puede pasar de «{$from->label()}» a «{$to->label()}».", 'invalid_transition');
        }
        if (! $user->hasRole(...$from->rolesFor($to))) {
            throw new DomainRuleException('Tu rol no permite realizar esta transición.', 'forbidden_transition');
        }
        if (trim($reason) === '') {
            throw new DomainRuleException('Toda transición requiere un fundamento.', 'reason_required');
        }

        // Reglas específicas por destino
        if ($to === AgreementStatus::Revision) {
            if ($a->parties()->count() < 2) {
                throw new DomainRuleException('Registrá al menos dos partes antes de enviar a revisión.', 'parties_min');
            }
        }

        if ($to === AgreementStatus::Aprobado) {
            if ($a->observations()->whereNull('resolved_at')->exists()) {
                throw new DomainRuleException('Hay observaciones pendientes. Deben resolverse antes de aprobar.', 'pending_observations');
            }
            $checks = $this->compliance->withResolutions($a, $this->compliance->check($a));
            if ($this->compliance->hasErrors($checks)) {
                throw new DomainRuleException('El convenio no cumple requisitos obligatorios.', 'compliance_failed',
                    array_values(array_filter($checks, fn ($c) => $c['level'] === 'error' && ! ($c['resolved'] ?? false))));
            }
        }

        if ($to === AgreementStatus::Firmado) {
            if (empty($extra['signed_at'])) {
                throw new DomainRuleException('Indicá la fecha de firma.', 'signed_at_required');
            }
            $signed = Carbon::parse($extra['signed_at']);
            if ($signed->isFuture()) {
                throw new DomainRuleException('La fecha de firma no puede ser futura.', 'signed_at_future');
            }
            if (! empty($extra['signed_at_time']) && Carbon::parse($extra['signed_at_time'])->isFuture()) {
                throw new DomainRuleException('La hora de registro de firma no puede ser futura.', 'signed_at_time_future');
            }
        }

        return DB::transaction(function () use ($a, $from, $to, $reason, $user, $extra) {
            $attrs = ['status' => $to, 'updated_by' => $user->id, 'version' => $a->version + 1];
            if ($to === AgreementStatus::Firmado) {
                $attrs['signed_at'] = $extra['signed_at'];
                if (! $a->starts_at) $attrs['starts_at'] = $extra['signed_at'];
                foreach (['signed_at_time', 'signed_latitude', 'signed_longitude', 'signature_data'] as $field) {
                    if (array_key_exists($field, $extra)) $attrs[$field] = $extra[$field];
                }
            }
            if ($to === AgreementStatus::Revision && ! empty($extra['reviewer_id'])) {
                $attrs['reviewer_id'] = $extra['reviewer_id'];
            }
            $a->update($attrs);

            $t = StatusTransition::create([
                'agreement_id' => $a->id,
                'from_status' => $from->value,
                'to_status' => $to->value,
                'reason' => $reason,
                'user_id' => $user->id,
            ]);

            Audit::log('agreement.status_changed', $a, ['from' => $from->value, 'to' => $to->value, 'reason' => $reason]);

            $this->alerts->statusChanged($a, $from->value, $to->value, $user->id, $t->id);
            if ($to === AgreementStatus::Revision && $a->reviewer) {
                $this->alerts->reviewAssigned($a, $a->reviewer);
            }

            return $a->fresh();
        });
    }
}
