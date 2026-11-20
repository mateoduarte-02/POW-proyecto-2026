<?php

namespace App\Http\Controllers\Api;

use App\Enums\AgreementStatus;
use App\Enums\AgreementType;
use App\Http\Controllers\Controller;
use App\Http\Requests\AgreementRules;
use App\Http\Requests\StoreAgreementRequest;
use App\Http\Requests\UpdateAgreementRequest;
use App\Http\Resources\AgreementResource;
use App\Models\Agreement;
use App\Models\AuditLog;
use App\Models\User;
use App\Services\AgreementCodeGenerator;
use App\Services\AgreementWorkflow;
use App\Services\ComplianceChecker;
use App\Services\LinkService;
use App\Support\Audit;
use App\Support\DomainRuleException;
use App\Support\SafeCsv;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AgreementController extends Controller
{
    private const DETAIL = [
        'unit', 'reviewer', 'parties.unit', 'parties.organization', 'parties.representative',
        'people.person', 'people.tutor', 'documents.uploader', 'documents.agreement',
        'antecedentLinks.related', 'derivedLinks.agreement', 'transitions.user',
    ];

    /** GET /agreements — registro con búsqueda, filtros y paginación. */
    public function index(Request $r)
    {
        $filters = $r->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'type' => ['nullable'], 'status' => ['nullable'], 'unit_id' => ['nullable'],
            'signed_from' => ['nullable', 'date'], 'signed_to' => ['nullable', 'date'],
            'ends_from' => ['nullable', 'date'], 'ends_to' => ['nullable', 'date'],
            'expiring_days' => ['nullable', 'integer', 'min:1', 'max:730'],
            'expired' => ['nullable', 'boolean'],
            'sort' => ['nullable', Rule::in(['code', '-code', 'ends_at', '-ends_at', 'signed_at', '-signed_at', 'updated_at', '-updated_at', 'title'])],
            'per_page' => ['nullable', 'integer', 'min:5', 'max:50'],
        ]);

        $sort = $filters['sort'] ?? '-updated_at';
        $q = Agreement::query()
            ->with(['unit', 'parties.organization'])
            ->visibleTo($r->user())
            ->filter($filters)
            ->orderBy(ltrim($sort, '-'), str_starts_with($sort, '-') ? 'desc' : 'asc');

        return AgreementResource::collection($q->paginate($filters['per_page'] ?? 20)->withQueryString());
    }

    public function show(Request $r, Agreement $agreement): AgreementResource
    {
        Gate::authorize('view', $agreement);
        Audit::log('agreement.viewed', $agreement);
        return new AgreementResource($agreement->load(self::DETAIL));
    }

    /** POST /agreements — alta como borrador con código único. */
    public function store(StoreAgreementRequest $request, AgreementCodeGenerator $codes, LinkService $links): JsonResponse
    {
        $data = $request->validated();
        $user = $request->user();
        abort_unless(Gate::forUser($user)->check('create', [Agreement::class, (int) $data['unit_id']]), 403,
            'No podés crear convenios para esa unidad.');

        $agreement = DB::transaction(function () use ($data, $user, $codes, $links) {
            $type = AgreementType::from($data['type']);
            $a = Agreement::create(array_merge(
                collect($data)->only(Agreement::EDITABLE)->all(),
                Agreement::resolucionNueva($data['resolution_body'] ?? null), // número de resolución automático
                [
                    'type' => $type,
                    'code' => $codes->next($type),
                    'status' => AgreementStatus::Borrador,
                    'created_by' => $user->id,
                    'updated_by' => $user->id,
                ],
            ));

            if (! empty($data['related_id'])) {
                $related = Agreement::findOrFail($data['related_id']);
                abort_unless($user->coversUnit($related->unit_id), 403);
                $links->link($a, $related, $data['relation'], $user);
            }

            // La unidad responsable se registra como primera parte (UNLPam).
            $a->parties()->create(['role' => 'unlpam', 'unit_id' => $a->unit_id]);

            Audit::log('agreement.created', $a, ['code' => $a->code]);
            return $a;
        });

        return (new AgreementResource($agreement->load(self::DETAIL)))->response()->setStatusCode(201);
    }

    /**
     * PUT /agreements/{id} — edición con bloqueo optimista.
     * Si `version` no coincide, responde 409 con la versión vigente y no
     * sobrescribe cambios más recientes.
     */
    public function update(UpdateAgreementRequest $request, Agreement $agreement): JsonResponse|AgreementResource
    {
        Gate::authorize('update', $agreement);
        $data = $request->validated();

        if (isset($data['unit_id']) && ! $request->user()->coversUnit((int) $data['unit_id'])) {
            abort(403, 'No podés asignar el convenio a esa unidad.');
        }

        $changes = collect($data)->only(Agreement::EDITABLE)->all();
        if (! self::datesAreCoherent($agreement, $changes)) {
            return response()->json(['message' => 'El vencimiento no puede ser anterior al inicio.', 'errors' => ['ends_at' => ['El vencimiento no puede ser anterior al inicio.']]], 422);
        }
        if (! AgreementRules::noticeDaysWithinAgreement($agreement, $changes)) {
            return response()->json(['message' => 'El preaviso no puede superar los días entre inicio y vencimiento.', 'errors' => ['notice_days' => ['El preaviso no puede superar los días entre inicio y vencimiento.']]], 422);
        }

        $updated = Agreement::whereKey($agreement->id)
            ->where('version', $data['version'])
            ->update($changes + [
                'version' => DB::raw('version + 1'),
                'updated_by' => $request->user()->id,
                'updated_at' => now(),
            ]);

        if ($updated === 0) {
            return response()->json([
                'message' => 'El convenio fue modificado por otra persona después de que lo abriste. Revisá la versión actual antes de guardar.',
                'code' => 'version_conflict',
                'current' => new AgreementResource($agreement->fresh()->load(self::DETAIL)),
            ], 409);
        }

        $fresh = $agreement->fresh();
        Audit::log('agreement.updated', $fresh, ['fields' => array_keys($changes), 'version' => $fresh->version]);
        return new AgreementResource($fresh->load(self::DETAIL));
    }

    /** Compara inicio y vencimiento combinando lo guardado con los cambios recibidos. */
    public static function datesAreCoherent(Agreement $a, array $changes): bool
    {
        $start = array_key_exists('starts_at', $changes) ? $changes['starts_at'] : $a->starts_at?->toDateString();
        $end = array_key_exists('ends_at', $changes) ? $changes['ends_at'] : $a->ends_at?->toDateString();
        return ! $start || ! $end || strtotime($end) >= strtotime($start);
    }

    /** POST /agreements/{id}/transition */
    public function transition(Request $r, Agreement $agreement, AgreementWorkflow $workflow): AgreementResource
    {
        Gate::authorize('view', $agreement);
        $data = $r->validate([
            'to' => ['required', Rule::enum(AgreementStatus::class)],
            'reason' => ['required', 'string', 'min:5', 'max:2000'],
            'signed_at' => ['nullable', 'date'],
            'signed_at_time' => ['nullable', 'date', 'required_with:signature_data'],
            'signed_latitude' => ['nullable', 'numeric', 'between:-90,90', 'required_with:signature_data'],
            'signed_longitude' => ['nullable', 'numeric', 'between:-180,180', 'required_with:signature_data'],
            'signature_data' => ['nullable', 'array'],
            'signature_data.strokes' => ['required_with:signature_data', 'array', 'min:1', 'max:20'],
            'signature_data.strokes.*' => ['array', 'min:2', 'max:500'],
            'signature_data.strokes.*.*.x' => ['required', 'numeric', 'min:0', 'max:320'],
            'signature_data.strokes.*.*.y' => ['required', 'numeric', 'min:0', 'max:110'],
            'reviewer_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('role', 'revision')],
            'version' => ['nullable', 'integer'],
        ], ['reason.required' => 'Toda transición requiere un fundamento.', 'reason.min' => 'El fundamento debe tener al menos 5 caracteres.']);

        if (isset($data['version']) && (int) $data['version'] !== $agreement->version) {
            abort(409, 'El convenio cambió desde que lo abriste. Recargá la ficha.');
        }

        $a = $workflow->transition($agreement, AgreementStatus::from($data['to']), $data['reason'], $r->user(), $data);
        return new AgreementResource($a->load(self::DETAIL));
    }

    /** GET /agreements/{id}/compliance — verificador de requisitos. */
    public function compliance(Agreement $agreement, ComplianceChecker $checker): JsonResponse
    {
        Gate::authorize('view', $agreement);
        $checks = $checker->withResolutions($agreement, $checker->check($agreement));
        return response()->json(['data' => $checks, 'blocking' => $checker->hasErrors($checks)]);
    }

    /** POST /agreements/{id}/compliance-resolutions — registrar una excepción fundada. */
    public function resolveCompliance(Request $r, Agreement $agreement, ComplianceChecker $checker): JsonResponse
    {
        Gate::authorize('review', $agreement);
        $data = $r->validate([
            'check_key' => ['required', 'string', 'max:255'],
            'reason' => ['required', 'string', 'min:5', 'max:2000'],
        ]);
        $reason = trim($data['reason']);
        if (mb_strlen($reason) < 5) {
            throw ValidationException::withMessages(['reason' => 'El fundamento debe tener al menos 5 caracteres.']);
        }

        $resolution = DB::transaction(function () use ($agreement, $checker, $data, $reason, $r) {
            $current = Agreement::query()->lockForUpdate()->findOrFail($agreement->id);
            Gate::authorize('review', $current);
            if ($current->status !== AgreementStatus::Revision) {
                throw new DomainRuleException('Solo se pueden resolver requisitos durante la revisión.', 'invalid_compliance_resolution');
            }

            $check = collect($checker->check($current))->first(
                fn (array $candidate) => $candidate['key'] === $data['check_key'] && $candidate['level'] === 'error'
            );
            if (! $check) {
                throw new DomainRuleException('El requisito ya no está bloqueando la aprobación. Actualizá la ficha.', 'compliance_check_stale');
            }

            return $current->complianceResolutions()->firstOrCreate(
                ['check_key' => $check['key']],
                [
                    'check_code' => $check['code'],
                    'check_message' => $check['message'],
                    'reason' => $reason,
                    'resolved_by' => $r->user()->id,
                    'resolved_at' => now(),
                ],
            );
        });

        if ($resolution->wasRecentlyCreated) {
            Audit::log('compliance.resolved', $agreement, [
                'resolution_id' => $resolution->id,
                'check_key' => $resolution->check_key,
                'check_code' => $resolution->check_code,
            ]);
        }

        $resolution->load('resolver');
        return response()->json([
            'data' => [
                'check_key' => $resolution->check_key,
                'reason' => $resolution->reason,
                'resolved_by' => $resolution->resolver?->name,
                'resolved_at' => $resolution->resolved_at?->toIso8601String(),
            ],
        ], $resolution->wasRecentlyCreated ? 201 : 200);
    }

    /** GET /agreements/{id}/qr — contenido del QR: solo una referencia opaca. */
    public function qr(Agreement $agreement): JsonResponse
    {
        Gate::authorize('view', $agreement);
        abort_unless($agreement->status === AgreementStatus::Firmado, 422, 'El código QR se genera cuando el convenio está firmado.');
        return response()->json(['payload' => config('convenios.qr_prefix') . $agreement->qr_token]);
    }

    /** POST /agreements/{id}/qr/rotate — invalida el QR anterior. */
    public function rotateQr(Request $r, Agreement $agreement): JsonResponse
    {
        Gate::authorize('manage', $agreement);
        $agreement->update(['qr_token' => \Illuminate\Support\Str::random(40)]);
        Audit::log('agreement.qr_rotated', $agreement);
        return response()->json(['payload' => config('convenios.qr_prefix') . $agreement->qr_token]);
    }

    /**
     * GET /qr/{token} — resuelve un QR. Devuelve 404 tanto si no existe como si
     * el usuario no tiene permiso, para no revelar la existencia del convenio.
     */
    public function resolveQr(Request $r, string $token): AgreementResource
    {
        $token = str_starts_with($token, config('convenios.qr_prefix')) ? substr($token, strlen(config('convenios.qr_prefix'))) : $token;
        $a = Agreement::where('qr_token', $token)->first();
        if (! $a || ! $r->user()->coversUnit($a->unit_id)) {
            abort(404, 'Código no reconocido o sin permiso para ver este convenio.');
        }
        Audit::log('agreement.qr_opened', $a);
        return new AgreementResource($a->load(self::DETAIL));
    }

    /** GET /agreements/export — CSV de los resultados filtrados autorizados. */
    public function export(Request $r): StreamedResponse
    {
        $filters = $r->only(['q', 'type', 'status', 'unit_id', 'signed_from', 'signed_to', 'ends_from', 'ends_to', 'expiring_days', 'expired']);
        $user = $r->user();
        $q = Agreement::query()->with(['unit', 'parties.organization'])->visibleTo($user)->filter($filters)->orderBy('code');

        Audit::log('agreement.exported', null, ['filters' => $filters, 'count' => (clone $q)->count()]);

        return response()->streamDownload(function () use ($q) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF"); // BOM para que Excel respete UTF-8
            SafeCsv::row($out, ['codigo', 'titulo', 'tipo', 'estado', 'unidad', 'contrapartes', 'firma', 'inicio', 'vencimiento', 'preaviso', 'resolucion', 'expediente']);
            $q->chunk(200, function ($rows) use ($out) {
                foreach ($rows as $a) {
                    SafeCsv::row($out, [
                        $a->code, $a->title, $a->type->label(), $a->status->label(), $a->unit?->name,
                        $a->parties->where('role', 'contraparte')->map(fn ($p) => $p->organization?->name)->implode(' | '),
                        $a->signed_at?->toDateString(), $a->starts_at?->toDateString(),
                        $a->ends_at?->toDateString() ?? 'Sin vencimiento registrado',
                        $a->noticeDate()?->toDateString(), $a->resolutionLabel(), $a->file_reference,
                    ]);
                }
            });
            fclose($out);
        }, 'convenios-' . now()->format('Ymd-His') . '.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** GET /agreements/{id}/audit — registro de auditoría del convenio (admin). */
    public function audit(Agreement $agreement): JsonResponse
    {
        Gate::authorize('audit', $agreement);
        $docIds = $agreement->documents()->pluck('id');
        $logs = AuditLog::with('user:id,name')
            ->where(fn ($q) => $q->where(fn ($w) => $w->where('subject_type', 'Agreement')->where('subject_id', $agreement->id))
                ->orWhere(fn ($w) => $w->where('subject_type', 'Document')->whereIn('subject_id', $docIds)))
            ->orderByDesc('id')->limit(200)->get();
        return response()->json(['data' => $logs->map(fn ($l) => [
            'action' => $l->action, 'user' => $l->user?->name, 'meta' => $l->meta, 'at' => $l->created_at?->toIso8601String(),
        ])]);
    }
}
