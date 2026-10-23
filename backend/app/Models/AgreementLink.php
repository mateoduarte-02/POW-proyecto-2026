<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AgreementLink extends Model
{
    protected $fillable = ['agreement_id', 'related_id', 'relation', 'created_by'];

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function related(): BelongsTo
    {
        return $this->belongsTo(Agreement::class, 'related_id');
    }
}
