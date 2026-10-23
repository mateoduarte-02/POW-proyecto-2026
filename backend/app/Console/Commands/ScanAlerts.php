<?php

namespace App\Console\Commands;

use App\Services\AlertService;
use Illuminate\Console\Command;

class ScanAlerts extends Command
{
    protected $signature = 'alerts:scan';

    protected $description = 'Genera avisos de vencimiento y preaviso de convenios firmados';

    public function handle(AlertService $alerts): int
    {
        $n = $alerts->scanDeadlines();
        $this->info("Alertas nuevas: {$n}");
        return self::SUCCESS;
    }
}
