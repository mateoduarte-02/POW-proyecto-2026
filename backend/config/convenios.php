<?php

/*
| Parámetros de negocio del sistema de convenios.
| Se dejan configurables para adaptarlos sin tocar código.
*/
return [

    // Días antes del vencimiento/preaviso en que se generan alertas.
    'alert_window_days' => (int) env('CONVENIOS_ALERT_WINDOW_DAYS', 90),

    // Reglas de pasantías (validador). Valores de referencia:
    // Ley 26.427 de Pasantías Educativas y Res. CS UNLPam 135/2021
    // (Régimen General de Prácticas Educativas Internas).
    'internship' => [
        'max_weekly_hours' => 20,
        'min_months' => 2,
        'max_months' => 12,
        'max_interns_per_tutor' => 10,
    ],

    // Documentos
    'documents' => [
        'max_kb' => 20480, // 20 MB
        'disk' => env('CONVENIOS_DOCUMENTS_DISK', 'local'), // disco privado
    ],

    // Prefijo del contenido del QR. El QR solo lleva este prefijo + un token opaco.
    'qr_prefix' => 'UNLPAM-CONV:',
];
