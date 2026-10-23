<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Person extends Model
{
    protected $table = 'people';

    protected $fillable = ['full_name', 'document_number', 'email'];

    public function links(): HasMany
    {
        return $this->hasMany(AgreementPerson::class);
    }
}
