<?php

namespace App\Services;

use App\Enums\AgreementStatus;
use App\Enums\AgreementType;
use App\Models\Agreement;
use App\Models\AgreementLink;
use App\Models\User;
use App\Support\Audit;
use App\Support\DomainRuleException;

/**
 * Relaciones entre instrumentos.
 *  - enmarca:   específico → marco compatible (misma familia)
 *  - modifica:  adenda → instrumento que modifica
 *  - renueva / sustituye: instrumento nuevo → antecedente de la misma familia
 *
 * Crear un vínculo NO altera el registro del antecedente.
 */
class LinkService
{
    public function link(Agreement $new, Agreement $antecedent, string $relation, User $user): AgreementLink
    {
        if ($new->id === $antecedent->id) {
            throw new DomainRuleException('Un instrumento no puede vincularse consigo mismo.', 'self_link');
        }

        match ($relation) {
            'enmarca' => $this->assertFramework($new, $antecedent),
            'modifica' => $this->assertAmendment($new, $antecedent),
            'renueva', 'sustituye' => $this->assertSuccession($new, $antecedent),
            default => throw new DomainRuleException('Relación desconocida.', 'unknown_relation'),
        };

        // Evita ciclos directos (A modifica B y B modifica A).
        if (AgreementLink::where('agreement_id', $antecedent->id)->where('related_id', $new->id)->exists()) {
            throw new DomainRuleException('El vínculo generaría una relación circular.', 'circular_link');
        }

        $link = AgreementLink::firstOrCreate(
            ['agreement_id' => $new->id, 'related_id' => $antecedent->id, 'relation' => $relation],
            ['created_by' => $user->id],
        );
        Audit::log('agreement.linked', $new, ['related_id' => $antecedent->id, 'relation' => $relation]);

        return $link;
    }

    private function assertFramework(Agreement $new, Agreement $marco): void
    {
        $expected = $new->type->compatibleFramework();
        if (! $expected) {
            throw new DomainRuleException('Solo un convenio específico puede enmarcarse en un convenio marco.', 'not_specific');
        }
        if ($marco->type !== $expected) {
            throw new DomainRuleException("El marco debe ser de tipo «{$expected->label()}».", 'incompatible_framework');
        }
        if (in_array($marco->status, [AgreementStatus::Rescindido, AgreementStatus::Archivado], true)) {
            throw new DomainRuleException('No se puede enmarcar en un convenio rescindido o archivado.', 'inactive_framework');
        }
    }

    private function assertAmendment(Agreement $new, Agreement $target): void
    {
        if ($new->type !== AgreementType::Adenda) {
            throw new DomainRuleException('Solo una adenda puede modificar otro instrumento.', 'not_amendment');
        }
        if ($target->status === AgreementStatus::Borrador) {
            throw new DomainRuleException('No se puede modificar un instrumento que todavía es borrador.', 'target_draft');
        }
    }

    private function assertSuccession(Agreement $new, Agreement $old): void
    {
        if ($new->type !== $old->type) {
            throw new DomainRuleException('La renovación o sustitución debe ser del mismo tipo que su antecedente.', 'type_mismatch');
        }
        if (! in_array($old->status, [AgreementStatus::Firmado, AgreementStatus::Rescindido, AgreementStatus::Archivado], true)) {
            throw new DomainRuleException('Solo se puede renovar o sustituir un instrumento firmado, rescindido o archivado.', 'antecedent_not_signed');
        }
    }
}
