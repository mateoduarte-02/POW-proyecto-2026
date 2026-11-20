<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Document extends Model
{
    public const CATEGORIES = ['principal', 'anexo', 'dictamen', 'resolucion', 'otro'];

    protected $fillable = [
        'agreement_id', 'category', 'version', 'original_name', 'stored_path',
        'mime', 'size_bytes', 'sha256', 'uploaded_by', 'upload_source',
    ];

    protected $hidden = ['stored_path'];

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }
}
