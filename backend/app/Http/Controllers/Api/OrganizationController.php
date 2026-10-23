<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Organization;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** /parties — registro de instituciones firmantes (contrapartes). */
class OrganizationController extends Controller
{
    public function index(Request $r): JsonResponse
    {
        $q = Organization::query()->withCount('representatives')->orderBy('name');
        if ($term = $r->query('q')) $q->where('name', 'like', '%' . $term . '%');
        return response()->json($q->paginate(min((int) $r->query('per_page', 25), 100)));
    }

    public function store(Request $r): JsonResponse
    {
        abort_unless($r->user()->hasRole('admin', 'gestion'), 403);
        $data = $this->validated($r);
        $org = Organization::create($data);
        Audit::log('organization.created', $org);
        return response()->json(['data' => $org], 201);
    }

    public function update(Request $r, Organization $party): JsonResponse
    {
        abort_unless($r->user()->hasRole('admin', 'gestion'), 403);
        $party->update($this->validated($r, $party->id));
        Audit::log('organization.updated', $party);
        return response()->json(['data' => $party]);
    }

    private function validated(Request $r, ?int $id = null): array
    {
        return $r->validate([
            'name' => ['required', 'string', 'max:160'],
            'cuit' => ['nullable', 'regex:/^\d{2}-\d{8}-\d$/', Rule::unique('organizations', 'cuit')->ignore($id)],
            'kind' => ['required', Rule::in(['publica', 'privada', 'universidad', 'ong', 'otra'])],
            'address' => ['nullable', 'string', 'max:160'],
            'email' => ['nullable', 'email', 'max:120'],
        ], ['cuit.regex' => 'El CUIT debe tener el formato 30-12345678-9.']);
    }
}
