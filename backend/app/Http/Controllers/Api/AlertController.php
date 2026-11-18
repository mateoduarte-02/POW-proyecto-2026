<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AlertResource;
use App\Models\Alert;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * /alerts — avisos del usuario. La app móvil consulta `since` periódicamente
 * y convierte los nuevos en notificaciones locales del dispositivo.
 */
class AlertController extends Controller
{
    public function index(Request $r)
    {
        abort_unless(! $r->user()->hasRole('admin'), 403, 'Administración no tiene permiso para ver las alertas.');
        $user = $r->user();
        $q = Alert::with('agreement')->where('user_id', $user->id)
            // Solo avisos de convenios que el usuario todavía puede ver
            ->whereHas('agreement', fn ($a) => $a->visibleTo($user))
            ->orderByDesc('id');
        if ($r->boolean('unread')) $q->whereNull('read_at');
        if ($r->filled('since')) $q->where('created_at', '>', $r->date('since'));

        return AlertResource::collection($q->limit(100)->get())->additional([
            'unread' => Alert::where('user_id', $user->id)->whereNull('read_at')->count(),
        ]);
    }

    public function read(Request $r, Alert $alert): JsonResponse
    {
        abort_unless(! $r->user()->hasRole('admin'), 403, 'Administración no tiene permiso para gestionar alertas.');
        abort_unless($alert->user_id === $r->user()->id, 404);
        $alert->update(['read_at' => now()]);
        return response()->json(['ok' => true]);
    }

    public function readAll(Request $r): JsonResponse
    {
        abort_unless(! $r->user()->hasRole('admin'), 403, 'Administración no tiene permiso para gestionar alertas.');
        Alert::where('user_id', $r->user()->id)->whereNull('read_at')->update(['read_at' => now()]);
        return response()->json(['ok' => true]);
    }
}
