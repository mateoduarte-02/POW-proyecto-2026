<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Organization extends Model
{
    protected $fillable = ['name', 'cuit', 'kind', 'address', 'email'];

    public function representatives(): HasMany
    {
        return $this->hasMany(Representative::class);
    }
}
