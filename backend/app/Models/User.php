<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    public const ROLES = ['admin', 'gestion', 'revision', 'consulta'];

    protected $fillable = ['name', 'email', 'password', 'role', 'unit_id', 'active'];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'active' => 'boolean',
            'profile_signature' => 'array',
        ];
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }

    public function hasRole(string ...$roles): bool
    {
        return in_array($this->role, $roles, true);
    }

    public function isGlobal(): bool
    {
        return $this->unit_id === null;
    }

    /** ¿La unidad indicada está dentro del alcance de este usuario? */
    public function coversUnit(?int $unitId): bool
    {
        return $this->isGlobal() || ($unitId !== null && $this->unit_id === $unitId);
    }
}
