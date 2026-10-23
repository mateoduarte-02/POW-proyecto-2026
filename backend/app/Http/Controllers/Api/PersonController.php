<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Person;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * /people — personas vinculadas.
 * Privacidad: solo se listan personas vinculadas a convenios dentro del
 * alcance del usuario; el número de documento se enmascara en listados.
 */
class PersonController extends Controller
{
    public function index(Request $r): JsonResponse
    {
        $user = $r->user();
        $q = Person::query()->orderBy('full_name');
        if (! $user->isGlobal()) {
            $q->whereHas('links.agreement', fn ($a) => $a->where('unit_id', $user->unit_id));
        }
        if ($term = $r->query('q')) $q->where('full_name', 'like', '%' . $term . '%');

        $page = $q->paginate(min((int) $r->query('per_page', 25), 100));
        $page->getCollection()->transform(fn ($p) => [
            'id' => $p->id,
            'full_name' => $p->full_name,
            'document_masked' => $p->document_number ? str_repeat('•', max(0, strlen($p->document_number) - 3)) . substr($p->document_number, -3) : null,
        ]);
        return response()->json($page);
    }

    public function store(Request $r): JsonResponse
    {
        abort_unless($r->user()->hasRole('admin', 'gestion'), 403);
        $data = $r->validate([
            'full_name' => ['required', 'string', 'max:120'],
            'document_number' => ['nullable', 'digits_between:7,9', 'unique:people,document_number'],
            'email' => ['nullable', 'email', 'max:120'],
        ]);
        $p = Person::create($data);
        Audit::log('person.created', $p);
        return response()->json(['data' => ['id' => $p->id, 'full_name' => $p->full_name]], 201);
    }
}
