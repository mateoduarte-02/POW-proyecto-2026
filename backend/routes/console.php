<?php

use Illuminate\Support\Facades\Schedule;

// Escaneo diario de vencimientos y preavisos (requiere `php artisan schedule:work`
// en desarrollo o un cron con `schedule:run` en producción).
Schedule::command('alerts:scan')->dailyAt('07:00');
