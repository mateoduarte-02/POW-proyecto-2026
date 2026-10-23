<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Representative;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Autoridades y representantes con período de vigencia. */
class RepresentativeController extends Controller
{
    public function index(Request $r): JsonResponse
    {
        $q = Representative::with(['unit:id,name', 'organization:id,name'])->orderByDesc('valid_from');
        if ($r->filled('unit_id')) $q->where('unit_id', $r->integer('unit_id'));
        if ($r->filled('organization_id')) $q->where('organization_id', $r->integer('organization_id'));
        return response()->json(['data' => $q->get()]);
    }

    public function store(Request $r): JsonResponse
    {
        abort_unless($r->user()->hasRole('admin', 'gestion'), 403);
        $data = $r->validate([
            'unit_id' => ['nullable', 'required_without:organization_id', 'exists:units,id'],
            'organization_id' => ['nullable', 'required_without:unit_id', 'exists:organizations,id'],
            'full_name' => ['required', 'string', 'max:120'],
            'position' => ['required', 'string', 'max:80'],
            'valid_from' => ['required', 'date'],
            'valid_to' => ['nullable', 'date', 'after_or_equal:valid_from'],
        ]);
        $rep = Representative::create($data);
        Audit::log('representative.created', $rep);
        return response()->json(['data' => $rep], 201);
    }
}
