<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MfaPushDevice extends Model
{
    protected $fillable = ['user_id', 'push_token'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
