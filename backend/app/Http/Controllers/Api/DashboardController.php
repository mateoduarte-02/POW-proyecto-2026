<?php

namespace App\Http\Controllers\Api;

use App\Enums\AgreementStatus;
use App\Enums\AgreementType;
use App\Http\Controllers\Controller;
use App\Http\Resources\AgreementResource;
use App\Models\Agreement;
use App\Models\AgreementPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Panel de estadísticas, siempre limitado al alcance autorizado. */
class DashboardController extends Controller
{
    public function __invoke(Request $r): JsonResponse
    {
        $user = $r->user();
        $base = fn () => Agreement::query()->visibleTo($user);
        $window = (int) config('convenios.alert_window_days', 90);

        $byStatus = $base()->select('status', DB::raw('count(*) as n'))->groupBy('status')->pluck('n', 'status');
        $byType = $base()->select('type', DB::raw('count(*) as n'))->groupBy('type')->pluck('n', 'type');
        $byUnit = $base()->join('units', 'units.id', '=', 'agreements.unit_id')
            ->select('units.id', 'units.name', DB::raw('count(*) as n'))
            ->groupBy('units.id', 'units.name')->orderByDesc('n')->get();

        // Año de firma: se calcula en PHP para ser portable entre MySQL y SQLite.
        $byYear = $base()->whereNotNull('signed_at')->pluck('signed_at')
            ->groupBy(fn ($d) => $d->format('Y'))->map->count()->sortKeys();

        $signed = $base()->where('status', AgreementStatus::Firmado->value);
        $current = (clone $signed)->where(fn ($q) => $q->whereNull('ends_at')->orWhereDate('ends_at', '>=', today()))->count();

        $uniquePeople = AgreementPerson::whereHas('agreement', fn ($q) => $q->visibleTo($user))
            ->distinct('person_id')->count('person_id');

        $upcoming = $base()->with('unit')->filter(['expiring_days' => $window])->orderBy('ends_at')->limit(8)->get();
        $expired = $base()->with('unit')->filter(['expired' => true])->orderBy('ends_at')->limit(8)->get();

        return response()->json([
            'totals' => [
                'all' => $base()->count(),
                'signed' => (clone $signed)->count(),
                'current' => $current,
                'in_review' => (int) ($byStatus[AgreementStatus::Revision->value] ?? 0),
                'expiring' => $base()->filter(['expiring_days' => $window])->count(),
                'expired' => $base()->filter(['expired' => true])->count(),
                'unique_people' => $uniquePeople,
            ],
            'by_status' => collect(AgreementStatus::cases())->map(fn ($s) => ['value' => $s->value, 'label' => $s->label(), 'n' => (int) ($byStatus[$s->value] ?? 0)]),
            'by_type' => collect(AgreementType::cases())->map(fn ($t) => ['value' => $t->value, 'label' => $t->label(), 'n' => (int) ($byType[$t->value] ?? 0)]),
            'by_unit' => $byUnit,
            'by_signing_year' => $byYear->map(fn ($n, $y) => ['year' => (int) $y, 'n' => $n])->values(),
            'upcoming' => AgreementResource::collection($upcoming),
            'expired_list' => AgreementResource::collection($expired),
            'alert_window_days' => $window,
            'scope' => $user->isGlobal() ? 'global' : ($user->unit?->name),
        ]);
    }
}
