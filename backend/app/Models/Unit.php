<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Unit extends Model
{
    protected $fillable = ['code', 'name', 'kind', 'active'];

    protected function casts(): array
    {
        return ['active' => 'boolean'];
    }

    public function campuses(): HasMany
    {
        return $this->hasMany(Campus::class);
    }

    public function agreements(): HasMany
    {
        return $this->hasMany(Agreement::class);
    }

    public function representatives(): HasMany
    {
        return $this->hasMany(Representative::class);
    }
}
