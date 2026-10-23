<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AgreementParty extends Model
{
    protected $fillable = ['agreement_id', 'role', 'unit_id', 'organization_id', 'representative_id'];

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function representative(): BelongsTo
    {
        return $this->belongsTo(Representative::class);
    }

    public function displayName(): string
    {
        return $this->role === 'unlpam'
            ? 'Universidad Nacional de La Pampa — ' . ($this->unit?->name ?? '')
            : ($this->organization?->name ?? '');
    }
}
