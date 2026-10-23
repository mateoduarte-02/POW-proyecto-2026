<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReviewObservation extends Model
{
    protected $fillable = [
        'agreement_id', 'status_at', 'author_id', 'body',
        'response', 'responded_by', 'responded_at', 'resolved_by', 'resolved_at',
    ];

    protected function casts(): array
    {
        return ['responded_at' => 'datetime', 'resolved_at' => 'datetime'];
    }

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_id');
    }

    public function responder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'responded_by');
    }

    public function resolver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by');
    }

    public function isPending(): bool
    {
        return $this->resolved_at === null;
    }
}
