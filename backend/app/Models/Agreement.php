<?php

namespace App\Models;

use App\Enums\AgreementStatus;
use App\Enums\AgreementType;
use App\Enums\ResolutionBody;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Agreement extends Model
{
    /** Campos que el equipo gestor puede editar en la ficha. */
    public const EDITABLE = [
        'title', 'unit_id', 'is_internal', 'object', 'scope', 'obligations', 'termination_conditions',
        'legal_framework', 'resolution_body', 'file_reference',
        'renewal_conditions', 'confidentiality', 'notes', 'starts_at', 'ends_at', 'notice_days',
    ];

    protected $fillable = [
        'code', 'type', 'status', 'signed_at', 'reviewer_id', 'qr_token', 'version',
        'created_by', 'updated_by', 'resolution_number', 'resolution_year',
        'signed_at_time', 'signed_latitude', 'signed_longitude', 'signature_data', ...self::EDITABLE,
    ];

    protected $hidden = ['qr_token'];

    /**
     * Datos de la resolución que se ponen solos al crear un convenio:
     * año actual y el número siguiente al último de ese año (1, 2, 3...).
     * Si no se eligió órgano emisor, se usa Consejo Superior.
     */
    public static function resolucionNueva(?string $organo): array
    {
        $anio = (int) date('Y');
        $ultimo = (int) self::where('resolution_year', $anio)->max('resolution_number');
        return [
            'resolution_body' => $organo ?: 'consejo_superior',
            'resolution_year' => $anio,
            'resolution_number' => $ultimo + 1,
        ];
    }

    protected function casts(): array
    {
        return [
            'type' => AgreementType::class,
            'status' => AgreementStatus::class,
            'resolution_body' => ResolutionBody::class,
            'is_internal' => 'boolean',
            'signed_at' => 'date',
            'signed_at_time' => 'immutable_datetime',
            'signed_latitude' => 'float',
            'signed_longitude' => 'float',
            'signature_data' => 'array',
            'starts_at' => 'date',
            'ends_at' => 'date',
            'notice_days' => 'integer',
            'version' => 'integer',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Agreement $a) {
            $a->qr_token ??= Str::random(40);
        });
    }

    // ---------- Relaciones ----------

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewer_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function parties(): HasMany
    {
        return $this->hasMany(AgreementParty::class);
    }

    public function people(): HasMany
    {
        return $this->hasMany(AgreementPerson::class);
    }

    public function documents(): HasMany
    {
        return $this->hasMany(Document::class);
    }

    public function transitions(): HasMany
    {
        return $this->hasMany(StatusTransition::class);
    }

    public function observations(): HasMany
    {
        return $this->hasMany(ReviewObservation::class);
    }

    public function complianceResolutions(): HasMany
    {
        return $this->hasMany(AgreementComplianceResolution::class);
    }

    /** Vínculos donde este instrumento es el nuevo (apunta a sus antecedentes). */
    public function antecedentLinks(): HasMany
    {
        return $this->hasMany(AgreementLink::class, 'agreement_id');
    }

    /** Vínculos donde este instrumento es el antecedente (instrumentos derivados). */
    public function derivedLinks(): HasMany
    {
        return $this->hasMany(AgreementLink::class, 'related_id');
    }

    // ---------- Alcance por rol y unidad ----------

    public function scopeVisibleTo(Builder $q, User $user): Builder
    {
        return $user->isGlobal() ? $q : $q->where('unit_id', $user->unit_id);
    }

    public function scopeFilter(Builder $q, array $f): Builder
    {
        if (! empty($f['q'])) {
            $term = '%' . str_replace(['%', '_'], ['\%', '\_'], $f['q']) . '%';
            $q->where(function (Builder $w) use ($term) {
                $w->where('code', 'like', $term)
                    ->orWhere('title', 'like', $term)
                    ->orWhere('object', 'like', $term)
                    ->orWhereHas('parties.organization', fn (Builder $o) => $o->where('name', 'like', $term));
            });
        }
        foreach (['type', 'status', 'unit_id'] as $col) {
            if (! empty($f[$col])) {
                $q->whereIn($col, (array) $f[$col]);
            }
        }
        if (! empty($f['signed_from'])) $q->whereDate('signed_at', '>=', $f['signed_from']);
        if (! empty($f['signed_to'])) $q->whereDate('signed_at', '<=', $f['signed_to']);
        if (! empty($f['ends_from'])) $q->whereDate('ends_at', '>=', $f['ends_from']);
        if (! empty($f['ends_to'])) $q->whereDate('ends_at', '<=', $f['ends_to']);
        if (! empty($f['expiring_days'])) {
            $q->where('status', AgreementStatus::Firmado->value)
                ->whereNotNull('ends_at')
                ->whereDate('ends_at', '>=', today())
                ->whereDate('ends_at', '<=', today()->addDays((int) $f['expiring_days']));
        }
        if (! empty($f['expired'])) {
            $q->where('status', AgreementStatus::Firmado->value)->whereDate('ends_at', '<', today());
        }
        return $q;
    }

    // ---------- Plazos ----------

    /** Fecha de preaviso = vencimiento - días de preaviso. */
    public function noticeDate(): ?Carbon
    {
        if (! $this->ends_at || ! $this->notice_days) return null;
        return $this->ends_at->copy()->subDays($this->notice_days);
    }

    public function daysToEnd(): ?int
    {
        return $this->ends_at ? (int) today()->diffInDays($this->ends_at, false) : null;
    }

    /** vigente | por_vencer | vencido | sin_vencimiento | no_aplica */
    public function validity(int $alertWindow = 90): string
    {
        if ($this->status !== AgreementStatus::Firmado) return 'no_aplica';
        $d = $this->daysToEnd();
        if ($d === null) return 'sin_vencimiento';
        if ($d < 0) return 'vencido';
        return $d <= $alertWindow ? 'por_vencer' : 'vigente';
    }

    public function resolutionLabel(): ?string
    {
        if (! $this->resolution_body || ! $this->resolution_number || ! $this->resolution_year) return null;
        return sprintf('Resolución %s N.º %03d/%d', $this->resolution_body->abbreviation(), $this->resolution_number, $this->resolution_year);
    }
}
