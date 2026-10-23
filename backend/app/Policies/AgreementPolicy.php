<?php

namespace App\Policies;

use App\Enums\AgreementStatus;
use App\Models\Agreement;
use App\Models\User;

/**
 * Matriz de permisos por rol y alcance (global o unidad asignada).
 * Se aplica en el servidor a fichas, búsquedas, estadísticas y descargas.
 */
class AgreementPolicy
{
    public function view(User $u, Agreement $a): bool
    {
        return $u->coversUnit($a->unit_id);
    }

    public function create(User $u, ?int $unitId = null): bool
    {
        return $u->hasRole('admin', 'gestion') && ($unitId === null || $u->coversUnit($unitId));
    }

    public function update(User $u, Agreement $a): bool
    {
        return $u->hasRole('admin', 'gestion') && $u->coversUnit($a->unit_id) && $a->status->isEditable();
    }

    /** Partes, personas, vínculos y documentos. */
    public function manage(User $u, Agreement $a): bool
    {
        return $u->hasRole('admin', 'gestion') && $u->coversUnit($a->unit_id)
            && ! in_array($a->status, [AgreementStatus::Archivado, AgreementStatus::Rescindido], true);
    }

    public function review(User $u, Agreement $a): bool
    {
        return $u->hasRole('admin', 'revision') && $u->coversUnit($a->unit_id);
    }

    public function respond(User $u, Agreement $a): bool
    {
        return $u->hasRole('admin', 'gestion') && $u->coversUnit($a->unit_id);
    }

    public function audit(User $u, Agreement $a): bool
    {
        return $u->hasRole('admin') && $u->coversUnit($a->unit_id);
    }
}
