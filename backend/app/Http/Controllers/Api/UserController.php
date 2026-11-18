<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/** Administración de usuarios (solo rol admin con alcance global). */
class UserController extends Controller
{
    private function guard(Request $r): void
    {
        abort_unless($r->user()->hasRole('admin') && $r->user()->isGlobal(), 403, 'Solo la administración global gestiona usuarios.');
    }

    public function index(Request $r): JsonResponse
    {
        // Revisores visibles para asignar revisiones (cualquier gestor puede listarlos).
        if ($r->query('role') === 'revision') {
            return response()->json(['data' => User::where('role', 'revision')->where('active', true)
                ->where(fn ($q) => $r->user()->isGlobal() ? $q : $q->whereNull('unit_id')->orWhere('unit_id', $r->user()->unit_id))
                ->get(['id', 'name', 'unit_id'])]);
        }
        $this->guard($r);
        return response()->json(['data' => User::where('active', true)->with('unit')->orderBy('name')->get()->map(fn ($u) => [
            'id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'role' => $u->role,
            'unit' => $u->unit?->name, 'unit_id' => $u->unit_id, 'active' => $u->active,
        ])]);
    }

    public function store(Request $r): JsonResponse
    {
        $this->guard($r);
        $data = $r->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:120', 'unique:users,email'],
            'password' => ['required', Password::min(10)->letters()->numbers()],
            'role' => ['required', Rule::in(User::ROLES)],
            'unit_id' => ['nullable', 'exists:units,id'],
        ]);
        $u = User::create($data);
        Audit::log('user.created', $u, ['role' => $u->role, 'unit_id' => $u->unit_id]);
        return response()->json(['data' => $u->only(['id', 'name', 'email', 'role', 'unit_id', 'active'])], 201);
    }

    public function update(Request $r, User $user): JsonResponse
    {
        $this->guard($r);
        $data = $r->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'role' => ['sometimes', Rule::in(User::ROLES)],
            'unit_id' => ['sometimes', 'nullable', 'exists:units,id'],
            'active' => ['sometimes', 'boolean'],
            'password' => ['sometimes', Password::min(10)->letters()->numbers()],
        ]);
        $user->update($data);
        if (array_key_exists('active', $data) && ! $data['active']) {
            $user->tokens()->delete(); // corta sesiones abiertas
        }
        Audit::log('user.updated', $user, array_diff_key($data, ['password' => 1]));
        return response()->json(['data' => $user->only(['id', 'name', 'email', 'role', 'unit_id', 'active'])]);
    }
}
