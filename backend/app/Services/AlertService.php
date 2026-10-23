<?php

namespace App\Services;

use App\Enums\AgreementStatus;
use App\Models\Agreement;
use App\Models\Alert;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Avisos automáticos del circuito de convenios.
 * Disparadores: revisión asignada, cambio de estado, observación,
 * ingreso en período de preaviso/vencimiento y vencido.
 *
 * Cada alerta guarda solo referencias; el cliente arma el enlace a la ficha
 * y el servidor vuelve a verificar permisos al abrirla.
 */
class AlertService
{
    /** Usuarios activos cuyo alcance cubre la unidad del convenio. */
    private function recipients(Agreement $a, array $roles): Collection
    {
        return User::where('active', true)
            ->whereIn('role', $roles)
            ->where(fn ($q) => $q->whereNull('unit_id')->orWhere('unit_id', $a->unit_id))
            ->get();
    }

    private function push(User $user, Agreement $a, string $kind, string $title, string $body, string $key): bool
    {
        return Alert::firstOrCreate(
            ['user_id' => $user->id, 'dedupe_key' => $key],
            ['agreement_id' => $a->id, 'kind' => $kind, 'title' => $title, 'body' => $body],
        )->wasRecentlyCreated;
    }

    public function reviewAssigned(Agreement $a, User $reviewer): void
    {
        $this->push($reviewer, $a, 'revision_asignada',
            "Revisión asignada: {$a->code}",
            "{$a->title} · {$a->type->label()}",
            "rev:{$a->id}:" . now()->timestamp);
    }

    public function statusChanged(Agreement $a, ?string $from, string $to, ?int $actorId, int $transitionId): void
    {
        $label = AgreementStatus::from($to)->label();
        foreach ($this->recipients($a, ['admin', 'gestion']) as $u) {
            if ($u->id === $actorId) continue;
            $this->push($u, $a, 'cambio_estado',
                "{$a->code} pasó a {$label}",
                "{$a->title} · {$a->type->label()}",
                "st:{$transitionId}");
        }
    }

    public function observationAdded(Agreement $a, int $observationId): void
    {
        foreach ($this->recipients($a, ['admin', 'gestion']) as $u) {
            $this->push($u, $a, 'observacion',
                "Nueva observación en {$a->code}",
                $a->title,
                "obs:{$observationId}");
        }
    }

    /**
     * Escaneo diario de plazos (comando `alerts:scan`, programado en routes/console.php).
     * Devuelve la cantidad de alertas nuevas.
     */
    public function scanDeadlines(): int
    {
        $window = (int) config('convenios.alert_window_days', 90);
        $created = 0;

        Agreement::where('status', AgreementStatus::Firmado->value)
            ->whereNotNull('ends_at')
            ->whereDate('ends_at', '<=', today()->addDays($window))
            ->each(function (Agreement $a) use (&$created) {
                $days = $a->daysToEnd();
                $end = $a->ends_at->format('d/m/Y');
                $notice = $a->noticeDate();

                $events = [];
                if ($days < 0) {
                    $events[] = ['vencido', "{$a->code} venció sin renovación", "Venció el {$end} · {$a->type->label()}"];
                } else {
                    $events[] = ['vencimiento', "{$a->code} vence en {$days} días", "Vence el {$end} · {$a->type->label()}"];
                    if ($notice && today()->gte($notice)) {
                        $events[] = ['preaviso', "{$a->code} ingresó en período de preaviso", "Preaviso desde el {$notice->format('d/m/Y')} · vence el {$end}"];
                    }
                }

                foreach ($this->recipients($a, ['admin', 'gestion', 'consulta']) as $u) {
                    foreach ($events as [$kind, $title, $body]) {
                        if ($this->push($u, $a, $kind, $title, $body, "{$kind}:{$a->id}:{$a->ends_at->toDateString()}")) {
                            $created++;
                        }
                    }
                }
            });

        return $created;
    }
}
