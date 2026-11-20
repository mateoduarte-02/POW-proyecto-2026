<?php

namespace App\Http\Controllers\Api;

use App\Enums\AgreementStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\AgreementResource;
use App\Models\Agreement;
use App\Models\StatusTransition;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class SigningController extends Controller
{
    public function pending(Request $request): JsonResponse
    {
        abort_unless($request->user()->hasRole('revision'), 403, 'Solo la autoridad firmante accede a los pendientes de firma.');

        $approvedAt = StatusTransition::query()
            ->select('created_at')
            ->whereColumn('agreement_id', 'agreements.id')
            ->where('to_status', AgreementStatus::Aprobado->value)
            ->orderByDesc('id')
            ->limit(1);

        $page = Agreement::query()
            ->select('agreements.*')
            ->selectSub($approvedAt, 'pending_since')
            ->with('unit')
            ->visibleTo($request->user())
            ->where('status', AgreementStatus::Aprobado->value)
            ->orderByRaw('COALESCE(pending_since, agreements.updated_at) ASC')
            ->paginate(50);

        return response()->json([
            'data' => $page->getCollection()->map(fn (Agreement $agreement) => [
                'agreement' => (new AgreementResource($agreement))->toArray($request),
                'pending_since' => Carbon::parse($agreement->pending_since ?? $agreement->updated_at)->toIso8601String(),
            ])->values(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
        ]);
    }
}
