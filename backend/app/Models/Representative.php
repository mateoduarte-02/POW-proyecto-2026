<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Autoridad o representante con período de vigencia.
 * Permite verificar que quien firma estaba en funciones a la fecha de firma.
 */
class Representative extends Model
{
    protected $fillable = ['unit_id', 'organization_id', 'full_name', 'position', 'valid_from', 'valid_to'];

    protected function casts(): array
    {
        return ['valid_from' => 'date', 'valid_to' => 'date'];
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function wasInOfficeOn(CarbonInterface $date): bool
    {
        return $this->valid_from->lte($date) && ($this->valid_to === null || $this->valid_to->gte($date));
    }
}
