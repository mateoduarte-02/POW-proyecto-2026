<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AgreementPerson extends Model
{
    protected $table = 'agreement_people';

    protected $fillable = [
        'agreement_id', 'person_id', 'role', 'starts_at', 'ends_at',
        'career', 'weekly_hours', 'stipend_amount', 'insurance_policy', 'tutor_person_id',
    ];

    protected function casts(): array
    {
        return ['starts_at' => 'date', 'ends_at' => 'date', 'weekly_hours' => 'integer', 'stipend_amount' => 'decimal:2'];
    }

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function person(): BelongsTo
    {
        return $this->belongsTo(Person::class);
    }

    public function tutor(): BelongsTo
    {
        return $this->belongsTo(Person::class, 'tutor_person_id');
    }
}
