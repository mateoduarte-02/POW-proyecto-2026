<?php

namespace Database\Seeders;

use App\Enums\AgreementStatus;
use App\Enums\AgreementType;
use App\Models\Agreement;
use App\Models\AgreementLink;
use App\Models\Campus;
use App\Models\Document;
use App\Models\Organization;
use App\Models\Person;
use App\Models\Representative;
use App\Models\ReviewObservation;
use App\Models\StatusTransition;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Datos de demostración.
 *
 * La estructura institucional (unidades y ciudades) refleja la UNLPam.
 * TODO lo demás es ficticio: personas, autoridades, organizaciones,
 * convenios, CUIT y documentos. No se cargan datos personales ni convenios reales.
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // ---------- Unidades y sedes ----------
        // Coordenadas aproximadas, solo para la demo de geolocalización.
        $u = [];
        $units = [
            ['REC', 'Rectorado', 'rectorado', [
                ['Rectorado — Sede Santa Rosa', 'Santa Rosa', 'Coronel Gil 353', -36.6205, -64.2905],
                ['Rectorado — Sede General Pico', 'General Pico', 'Calle 9 N.º 820', -35.6625, -63.7570],
            ]],
            ['FA', 'Facultad de Agronomía', 'facultad', [['Facultad de Agronomía', 'Santa Rosa', 'Ruta Nacional 35 km 334', -36.5455, -64.2975]]],
            ['FCS', 'Facultad de Ciencias de la Salud', 'facultad', [
                ['Ciencias de la Salud — Santa Rosa', 'Santa Rosa', null, -36.6250, -64.2950],
                ['Ciencias de la Salud — General Pico', 'General Pico', null, -35.6600, -63.7600],
            ]],
            ['FCEJ', 'Facultad de Ciencias Económicas y Jurídicas', 'facultad', [['Facultad de Ciencias Económicas y Jurídicas', 'Santa Rosa', null, -36.6400, -64.2940]]],
            ['FCEN', 'Facultad de Ciencias Exactas y Naturales', 'facultad', [['Facultad de Ciencias Exactas y Naturales', 'Santa Rosa', null, -36.6410, -64.2930]]],
            ['FCH', 'Facultad de Ciencias Humanas', 'facultad', [['Facultad de Ciencias Humanas', 'Santa Rosa', null, -36.6395, -64.2950]]],
            ['FCV', 'Facultad de Ciencias Veterinarias', 'facultad', [['Facultad de Ciencias Veterinarias', 'General Pico', null, -35.6460, -63.7560]]],
            ['FI', 'Facultad de Ingeniería', 'facultad', [['Facultad de Ingeniería', 'General Pico', null, -35.6520, -63.7570]]],
        ];
        foreach ($units as [$code, $name, $kind, $campuses]) {
            $unit = Unit::create(compact('code', 'name', 'kind'));
            foreach ($campuses as [$cn, $city, $addr, $lat, $lng]) {
                Campus::create(['unit_id' => $unit->id, 'name' => $cn, 'city' => $city, 'address' => $addr, 'latitude' => $lat, 'longitude' => $lng, 'radius_m' => 300]);
            }
            $u[$code] = $unit;
        }

        // ---------- Usuarios de prueba (contraseña: Demo1234!) ----------
        $pwd = 'Demo1234!';
        $admin = User::create(['name' => 'Lucía Ferreyra', 'email' => 'admin@unlpam.example', 'password' => $pwd, 'role' => 'admin']);
        $gestion = User::create(['name' => 'Tomás Acuña', 'email' => 'gestion.fi@unlpam.example', 'password' => $pwd, 'role' => 'gestion', 'unit_id' => $u['FI']->id]);
        $reviewer = User::create(['name' => 'Mariana Gil', 'email' => 'revision@unlpam.example', 'password' => $pwd, 'role' => 'revision']);
        User::create(['name' => 'Elena Sosa', 'email' => 'consulta.fa@unlpam.example', 'password' => $pwd, 'role' => 'consulta', 'unit_id' => $u['FA']->id]);

        // ---------- Autoridades ficticias con período ----------
        $rep = [];
        $rep['REC'] = Representative::create(['unit_id' => $u['REC']->id, 'full_name' => 'Mg. Ricardo Lanús', 'position' => 'Rector', 'valid_from' => '2022-03-01']);
        Representative::create(['unit_id' => $u['REC']->id, 'full_name' => 'Dr. Alberto Viñas', 'position' => 'Rector', 'valid_from' => '2018-03-01', 'valid_to' => '2022-02-28']);
        foreach (['FA' => 'Ing. Agr. Paula Ríos', 'FCS' => 'Mg. Laura Benegas', 'FCEJ' => 'Cr. Diego Ibarra', 'FCEN' => 'Dra. Silvina Ojeda', 'FCH' => 'Prof. Andrés Medina', 'FCV' => 'MV Julián Prado', 'FI' => 'Ing. Carolina Durán'] as $code => $name) {
            $rep[$code] = Representative::create([
                'unit_id' => $u[$code]->id, 'full_name' => $name,
                'position' => $code === 'FCS' ? 'Decana organizadora' : 'Decano/a',
                'valid_from' => $code === 'FCS' ? '2023-05-15' : '2022-06-01',
            ]);
        }

        // ---------- Organizaciones ficticias ----------
        $org = [];
        foreach ([
            'IDRO' => ['Instituto de Desarrollo Rural del Oeste', '30-71234561-4', 'publica', 'Lic. Marcelo Quiroga', 'Presidente'],
            'MERI' => ['Laboratorio Meridiano S.R.L.', '30-71234562-2', 'privada', 'Bioq. Natalia Ferro', 'Socia gerente'],
            'VARE' => ['Municipalidad de Villa Arenales', '30-71234563-0', 'publica', 'Sr. Héctor Lobos', 'Intendente'],
            'HSUR' => ['Consultora Horizonte Sur S.A.', '30-71234564-9', 'privada', 'Cra. Mónica Pérez', 'Presidenta'],
            'CVDV' => ['Clínica Veterinaria del Valle S.A.', '30-71234565-7', 'privada', 'MV Raúl Domínguez', 'Director'],
            'ULAN' => ['Universidad del Litoral Andino', '30-71234566-5', 'universidad', 'Dra. Inés Castro', 'Rectora'],
            'CALD' => ['Cooperativa Agropecuaria Los Caldenes Ltda.', '30-71234567-3', 'ong', 'Sr. Oscar Miranda', 'Presidente'],
            'MEDA' => ['Fundación Médanos para la Ciencia', '30-71234568-1', 'ong', 'Lic. Sofía Gutiérrez', 'Directora ejecutiva'],
        ] as $k => [$name, $cuit, $kind, $repName, $pos]) {
            $o = Organization::create(compact('name', 'cuit', 'kind'));
            $org[$k] = ['org' => $o, 'rep' => Representative::create(['organization_id' => $o->id, 'full_name' => $repName, 'position' => $pos, 'valid_from' => '2019-01-01'])];
        }

        // ---------- Convenios ficticios ----------
        $make = function (array $d) use ($u, $rep, $org, $admin, $reviewer) {
            $a = Agreement::create([
                'code' => $d['code'], 'title' => $d['title'], 'type' => $d['type'], 'unit_id' => $u[$d['unit']]->id,
                'status' => $d['status'], 'signed_at' => $d['signed'] ?? null, 'starts_at' => $d['starts'] ?? null,
                'ends_at' => $d['ends'] ?? null, 'notice_days' => $d['notice'] ?? null,
                'object' => 'Establecer las condiciones de ' . lcfirst($d['title']) . ' entre las partes.',
                'scope' => $d['type']->isFramework() ? 'Marco general de vinculación. Las acciones concretas se instrumentan mediante convenios específicos.' : 'Acciones, plazos y responsables definidos en el plan de trabajo del anexo.',
                'obligations' => $d['type']->isFramework() ? 'No genera obligaciones económicas ni de hacer de forma directa.' : 'Cada parte designa responsables y presenta informes semestrales.',
                'termination_conditions' => 'Cualquiera de las partes puede rescindir con preaviso fehaciente de 60 días.',
                'legal_framework' => $d['type']->family() === 'pasantia' ? 'Reglamentaciones específicas' : 'Estatuto universitario',
                'resolution_body' => $d['res'][0] ?? null, 'resolution_number' => $d['res'][1] ?? null, 'resolution_year' => $d['res'][2] ?? null,
                'file_reference' => $d['file'] ?? null,
                'renewal_conditions' => ($d['ends'] ?? null) ? 'Renovación expresa por igual período.' : null,
                'confidentiality' => $d['type']->isFramework() ? 'ninguna' : 'estandar',
                'reviewer_id' => $d['status'] === AgreementStatus::Revision ? $reviewer->id : null,
                'created_by' => $admin->id, 'updated_by' => $admin->id,
            ]);
            $a->parties()->create(['role' => 'unlpam', 'unit_id' => $a->unit_id, 'representative_id' => $rep[$d['unit']]->id]);
            $a->parties()->create(['role' => 'contraparte', 'organization_id' => $org[$d['org']]['org']->id, 'representative_id' => $org[$d['org']]['rep']->id]);

            // Historial de transiciones coherente con el estado actual
            $path = ['borrador', 'revision', 'aprobado', 'firmado'];
            $target = $d['status']->value;
            $steps = in_array($target, $path, true) ? array_slice($path, 0, array_search($target, $path, true) + 1) : array_merge($path, [$target]);
            $prev = null;
            foreach ($steps as $s) {
                StatusTransition::create(['agreement_id' => $a->id, 'from_status' => $prev, 'to_status' => $s, 'reason' => match ($s) {
                    'borrador' => 'Alta inicial del instrumento.',
                    'revision' => 'Partes y documento principal completos.',
                    'aprobado' => 'Sin observaciones pendientes. Aprobación administrativa.',
                    'firmado' => 'Se adjuntó el ejemplar firmado por ambas partes.',
                    'rescindido' => 'Rescisión de común acuerdo.',
                    'archivado' => 'Vencido sin renovación registrada.',
                }, 'user_id' => in_array($s, ['aprobado'], true) ? $reviewer->id : $admin->id]);
                $prev = $s;
            }

            $this->fakePdf($a, 'principal', $admin);
            if ($target !== 'borrador') $this->fakePdf($a, 'anexo', $admin);
            if (in_array($target, ['firmado', 'rescindido', 'archivado'], true)) $this->fakePdf($a, 'resolucion', $admin);

            return $a;
        };

        $now = now();
        $a1 = $make(['code' => 'CM-COL-2023-007', 'title' => 'Cooperación académica, científica y técnica', 'type' => AgreementType::MarcoColaboracion, 'unit' => 'REC', 'org' => 'IDRO', 'status' => AgreementStatus::Firmado, 'signed' => '2023-03-14', 'starts' => '2023-03-14', 'ends' => $now->copy()->addDays(145)->toDateString(), 'notice' => 60, 'res' => ['consejo_superior', 112, 2023], 'file' => 'Expte. N.º 410/2023 — Rectorado']);
        $a2 = $make(['code' => 'CE-COL-2025-031', 'title' => 'Monitoreo de calidad de suelos en el norte pampeano', 'type' => AgreementType::EspecificoColaboracion, 'unit' => 'FA', 'org' => 'IDRO', 'status' => AgreementStatus::Firmado, 'signed' => '2025-06-02', 'starts' => '2025-06-15', 'ends' => $now->copy()->addDays(43)->toDateString(), 'notice' => 60, 'res' => ['consejo_directivo', 87, 2025], 'file' => 'Expte. N.º 1022/2025']);
        $a3 = $make(['code' => 'CM-PAS-2024-012', 'title' => 'Pasantías educativas en laboratorio de análisis', 'type' => AgreementType::MarcoPasantia, 'unit' => 'FCEN', 'org' => 'MERI', 'status' => AgreementStatus::Firmado, 'signed' => '2024-11-30', 'starts' => '2024-12-01', 'ends' => $now->copy()->addDays(41)->toDateString(), 'notice' => 30, 'res' => ['consejo_superior', 301, 2024]]);
        $a4 = $make(['code' => 'CE-PAS-2026-044', 'title' => 'Pasantía en análisis de datos clínicos', 'type' => AgreementType::EspecificoPasantia, 'unit' => 'FI', 'org' => 'MERI', 'status' => AgreementStatus::Revision, 'starts' => $now->copy()->addDays(14)->toDateString(), 'ends' => $now->copy()->addMonths(9)->toDateString(), 'notice' => 30]);
        $a5 = $make(['code' => 'AD-2026-009', 'title' => 'Adenda: extensión de plazo del monitoreo de suelos', 'type' => AgreementType::Adenda, 'unit' => 'FA', 'org' => 'IDRO', 'status' => AgreementStatus::Revision, 'ends' => $now->copy()->addMonths(13)->toDateString(), 'notice' => 60]);
        $a6 = $make(['code' => 'CM-COL-2026-018', 'title' => 'Colaboración en planificación urbana y ambiente', 'type' => AgreementType::MarcoColaboracion, 'unit' => 'FI', 'org' => 'VARE', 'status' => AgreementStatus::Aprobado]);
        $a7 = $make(['code' => 'CE-COL-2026-052', 'title' => 'Relevamiento del arbolado urbano', 'type' => AgreementType::EspecificoColaboracion, 'unit' => 'FCEN', 'org' => 'VARE', 'status' => AgreementStatus::Borrador]);
        $make(['code' => 'CM-PAS-2022-003', 'title' => 'Pasantías en consultoría contable', 'type' => AgreementType::MarcoPasantia, 'unit' => 'FCEJ', 'org' => 'HSUR', 'status' => AgreementStatus::Firmado, 'signed' => '2022-10-05', 'starts' => '2022-10-05', 'ends' => $now->copy()->subDays(15)->toDateString(), 'notice' => 60, 'res' => ['consejo_directivo', 140, 2022]]);
        $make(['code' => 'CE-COL-2021-015', 'title' => 'Asistencia técnica en sanidad animal', 'type' => AgreementType::EspecificoColaboracion, 'unit' => 'FCV', 'org' => 'CVDV', 'status' => AgreementStatus::Rescindido, 'signed' => '2021-08-10', 'starts' => '2021-09-01', 'ends' => '2024-08-31', 'notice' => 30, 'res' => ['consejo_directivo', 61, 2021]]);
        $make(['code' => 'CM-COL-2019-002', 'title' => 'Intercambio docente y estudiantil', 'type' => AgreementType::MarcoColaboracion, 'unit' => 'REC', 'org' => 'ULAN', 'status' => AgreementStatus::Archivado, 'signed' => '2019-04-22', 'starts' => '2019-04-22', 'ends' => '2024-04-22', 'notice' => 90, 'res' => ['consejo_superior', 77, 2019]]);
        $a11 = $make(['code' => 'CE-PAS-2026-047', 'title' => 'Pasantía en soporte de infraestructura TI', 'type' => AgreementType::EspecificoPasantia, 'unit' => 'FI', 'org' => 'CALD', 'status' => AgreementStatus::Firmado, 'signed' => '2026-03-10', 'starts' => '2026-03-16', 'ends' => '2027-03-15', 'notice' => 30, 'res' => ['decanato', 45, 2026]]);
        $make(['code' => 'CM-COL-2025-021', 'title' => 'Divulgación científica en escuelas rurales', 'type' => AgreementType::MarcoColaboracion, 'unit' => 'FCH', 'org' => 'MEDA', 'status' => AgreementStatus::Revision, 'ends' => $now->copy()->addYears(3)->toDateString(), 'notice' => 90]);
        $make(['code' => 'CE-COL-2026-058', 'title' => 'Formación de agentes sanitarios comunitarios', 'type' => AgreementType::EspecificoColaboracion, 'unit' => 'FCS', 'org' => 'VARE', 'status' => AgreementStatus::Borrador]);

        // ---------- Vínculos (no alteran el antecedente) ----------
        AgreementLink::create(['agreement_id' => $a2->id, 'related_id' => $a1->id, 'relation' => 'enmarca', 'created_by' => $admin->id]);
        AgreementLink::create(['agreement_id' => $a4->id, 'related_id' => $a3->id, 'relation' => 'enmarca', 'created_by' => $admin->id]);
        AgreementLink::create(['agreement_id' => $a5->id, 'related_id' => $a2->id, 'relation' => 'modifica', 'created_by' => $admin->id]);
        AgreementLink::create(['agreement_id' => $a7->id, 'related_id' => $a6->id, 'relation' => 'enmarca', 'created_by' => $admin->id]);

        // ---------- Personas ficticias y pasantías ----------
        $tutorDoc = Person::create(['full_name' => 'Mg. Pablo Arregui', 'document_number' => '20111222']);
        $tutorOrg = Person::create(['full_name' => 'Lic. Carolina Benítez', 'document_number' => '27333444']);
        $p1 = Person::create(['full_name' => 'Valentina Rosales', 'document_number' => '44555666']);
        $p2 = Person::create(['full_name' => 'Joaquín Herrera', 'document_number' => '43777888']);
        $p3 = Person::create(['full_name' => 'Camila Ortiz', 'document_number' => '42999000']);

        // Una pasante con 24 h semanales: el verificador la marca como error.
        $a4->people()->create(['person_id' => $p1->id, 'role' => 'pasante', 'career' => 'Ingeniería en Sistemas', 'weekly_hours' => 24, 'stipend_amount' => null, 'insurance_policy' => 'POL-000123', 'tutor_person_id' => $tutorDoc->id, 'starts_at' => $a4->starts_at, 'ends_at' => $a4->ends_at]);
        $a4->people()->create(['person_id' => $tutorDoc->id, 'role' => 'tutor_docente']);
        $a4->people()->create(['person_id' => $tutorOrg->id, 'role' => 'tutor_organizacion']);
        $a11->people()->create(['person_id' => $p2->id, 'role' => 'pasante', 'career' => 'Analista Programador', 'weekly_hours' => 20, 'insurance_policy' => 'POL-000456', 'tutor_person_id' => $tutorDoc->id, 'starts_at' => '2026-03-16', 'ends_at' => '2027-03-15']);
        $a11->people()->create(['person_id' => $tutorDoc->id, 'role' => 'tutor_docente']);
        $a2->people()->create(['person_id' => $p3->id, 'role' => 'investigador']);
        $a2->people()->create(['person_id' => $tutorOrg->id, 'role' => 'responsable']);

        // ---------- Observaciones de revisión ----------
        ReviewObservation::create(['agreement_id' => $a4->id, 'status_at' => 'revision', 'author_id' => $reviewer->id, 'body' => 'La carga horaria del anexo (24 h semanales) supera el máximo permitido de 20 h. Corregir el acuerdo individual.']);
        ReviewObservation::create(['agreement_id' => $a4->id, 'status_at' => 'revision', 'author_id' => $reviewer->id, 'body' => 'Falta el número de póliza del seguro de la pasante.', 'response' => 'Se agregó la póliza en el anexo v2.', 'responded_by' => $admin->id, 'responded_at' => now()->subDays(3), 'resolved_by' => $reviewer->id, 'resolved_at' => now()->subDays(2)]);

        $this->command?->info('Datos de demostración cargados. Usuarios: admin@, gestion.fi@, revision@, consulta.fa@ (unlpam.example) — contraseña Demo1234!');
    }

    /** Genera un PDF mínimo válido para la demo y registra su SHA-256. */
    private function fakePdf(Agreement $a, string $category, User $by): void
    {
        $text = "Documento de demostracion - {$a->code} - {$category}. Contenido ficticio.";
        $pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
            . "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n"
            . '4 0 obj<</Length ' . (strlen($text) + 30) . ">>stream\nBT /F1 12 Tf 50 780 Td ({$text}) Tj ET\nendstream endobj\n"
            . "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";
        $path = "agreements/{$a->id}/" . Str::uuid() . '.pdf';
        Storage::disk(config('convenios.documents.disk'))->put($path, $pdf);
        Document::create([
            'agreement_id' => $a->id, 'category' => $category, 'version' => 1,
            'original_name' => Str::slug($a->code . ' ' . $category) . '.pdf', 'stored_path' => $path,
            'mime' => 'application/pdf', 'size_bytes' => strlen($pdf), 'sha256' => hash('sha256', $pdf), 'uploaded_by' => $by->id,
        ]);
    }
}
