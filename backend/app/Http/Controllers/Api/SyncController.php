<?php

namespace App\Http\Controllers\Api;

use App\Enums\AgreementStatus;
use App\Enums\AgreementType;
use App\Http\Controllers\Controller;
use App\Http\Requests\AgreementRules;
use App\Http\Resources\AgreementResource;
use App\Models\Agreement;
use App\Models\Organization;
use App\Services\AgreementCodeGenerator;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/**
 * Sincronización para trabajo sin conexión (IndexedDB en web, almacenamiento
 * local en la app).
 *
 *  - pull: devuelve lo modificado desde `since` dentro del alcance del usuario.
 *  - push: aplica una cola de operaciones pendientes, una por una. Cada edición
 *    lleva la `version` sobre la que se hizo; si en el servidor ya hay una
 *    versión más nueva, la operación vuelve como `conflict` con la copia del
 *    servidor y el cliente decide (conservar la del servidor o reaplicar).
 *    Nunca se sobrescribe en silencio.
 */
class SyncController extends Controller
{
    public function pull(Request $r): JsonResponse
    {
        abort_unless(! $r->user()->hasRole('admin'), 403, 'Administración no tiene permiso para sincronizar cambios.');
        $r->validate(['since' => ['nullable', 'date']]);
        $user = $r->user();
        $since = $r->date('since');

        $q = Agreement::with(['unit', 'parties.organization'])->visibleTo($user);
        if ($since) $q->where('updated_at', '>', $since);

        return response()->json([
            'server_time' => now()->toIso8601String(),
            'agreements' => AgreementResource::collection($q->orderBy('updated_at')->limit(1000)->get()),
            'organizations' => $since ? Organization::where('updated_at', '>', $since)->get(['id', 'name', 'cuit', 'kind']) : Organization::get(['id', 'name', 'cuit', 'kind']),
        ]);
    }

    public function push(Request $r, AgreementCodeGenerator $codes): JsonResponse
    {
        abort_unless(! $r->user()->hasRole('admin'), 403, 'Administración no tiene permiso para sincronizar cambios.');
        $payload = $r->validate([
            'operations' => ['required', 'array', 'max:100'],
            'operations.*.client_op_id' => ['required', 'string', 'max:64'],
            'operations.*.action' => ['required', Rule::in(['create', 'update'])],
            'operations.*.agreement_id' => ['nullable', 'integer'],
            'operations.*.version' => ['nullable', 'integer'],
            'operations.*.data' => ['required', 'array'],
        ]);

        $user = $r->user();
        $results = [];

        foreach ($payload['operations'] as $op) {
            $id = $op['client_op_id'];
            try {
                if ($op['action'] === 'create') {
                    $v = Validator::make($op['data'], AgreementRules::fields(true, $op['data']) + ['type' => ['required', Rule::enum(AgreementType::class)]], AgreementRules::messages());
                    if ($v->fails()) { $results[] = ['client_op_id' => $id, 'status' => 'rejected', 'errors' => $v->errors()]; continue; }
                    $data = $v->validated();
                    if (! Gate::forUser($user)->check('create', [Agreement::class, (int) $data['unit_id']])) {
                        $results[] = ['client_op_id' => $id, 'status' => 'rejected', 'errors' => ['unit_id' => ['Sin permiso para esa unidad.']]]; continue;
                    }
                    $a = DB::transaction(function () use ($data, $user, $codes) {
                        $type = AgreementType::from($data['type']);
                        $a = Agreement::create(collect($data)->only(Agreement::EDITABLE)->all()
                            + Agreement::resolucionNueva($data['resolution_body'] ?? null) + [
                            'type' => $type, 'code' => $codes->next($type), 'status' => AgreementStatus::Borrador,
                            'created_by' => $user->id, 'updated_by' => $user->id,
                        ]);
                        $a->parties()->create(['role' => 'unlpam', 'unit_id' => $a->unit_id]);
                        return $a;
                    });
                    Audit::log('agreement.created', $a, ['via' => 'sync', 'client_op_id' => $id]);
                    $results[] = ['client_op_id' => $id, 'status' => 'applied', 'agreement' => new AgreementResource($a->load('unit'))];
                    continue;
                }

                // update
                $a = Agreement::find($op['agreement_id'] ?? 0);
                if (! $a || ! $user->coversUnit($a->unit_id)) {
                    $results[] = ['client_op_id' => $id, 'status' => 'rejected', 'errors' => ['agreement_id' => ['Convenio inexistente o fuera de tu alcance.']]]; continue;
                }
                if (! Gate::forUser($user)->check('update', $a)) {
                    $results[] = ['client_op_id' => $id, 'status' => 'rejected', 'errors' => ['status' => ['El convenio ya no es editable (estado: ' . $a->status->label() . ').']]]; continue;
                }
                if ((int) ($op['version'] ?? 0) !== $a->version) {
                    $results[] = ['client_op_id' => $id, 'status' => 'conflict', 'server' => new AgreementResource($a->load('unit'))]; continue;
                }
                $v = Validator::make($op['data'], AgreementRules::fields(false, $op['data']), AgreementRules::messages());
                if ($v->fails()) { $results[] = ['client_op_id' => $id, 'status' => 'rejected', 'errors' => $v->errors()]; continue; }

                $changes = collect($v->validated())->only(Agreement::EDITABLE)->all();
                if (! AgreementController::datesAreCoherent($a, $changes)) {
                    $results[] = ['client_op_id' => $id, 'status' => 'rejected', 'errors' => ['ends_at' => ['El vencimiento no puede ser anterior al inicio.']]]; continue;
                }
                if (! AgreementRules::noticeDaysWithinAgreement($a, $changes)) {
                    $results[] = ['client_op_id' => $id, 'status' => 'rejected', 'errors' => ['notice_days' => ['El preaviso no puede superar los días entre inicio y vencimiento.']]]; continue;
                }
                $n = Agreement::whereKey($a->id)->where('version', $a->version)
                    ->update($changes + ['version' => DB::raw('version + 1'), 'updated_by' => $user->id, 'updated_at' => now()]);
                if ($n === 0) {
                    $results[] = ['client_op_id' => $id, 'status' => 'conflict', 'server' => new AgreementResource($a->fresh()->load('unit'))]; continue;
                }
                $fresh = $a->fresh();
                Audit::log('agreement.updated', $fresh, ['via' => 'sync', 'fields' => array_keys($changes)]);
                $results[] = ['client_op_id' => $id, 'status' => 'applied', 'agreement' => new AgreementResource($fresh->load('unit'))];
            } catch (\Throwable $e) {
                report($e);
                $results[] = ['client_op_id' => $id, 'status' => 'error', 'message' => 'No se pudo aplicar la operación.'];
            }
        }

        return response()->json(['results' => $results, 'server_time' => now()->toIso8601String()]);
    }
}
