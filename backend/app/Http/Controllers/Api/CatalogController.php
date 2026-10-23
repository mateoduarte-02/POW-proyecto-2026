<?php

namespace App\Http\Controllers\Api;

use App\Enums\AgreementStatus;
use App\Enums\AgreementType;
use App\Enums\ResolutionBody;
use App\Http\Controllers\Controller;
use App\Models\Document;
use App\Models\Unit;
use Illuminate\Http\JsonResponse;

/** Catálogos para formularios y la geolocalización por sede. */
class CatalogController extends Controller
{
    public function units(): JsonResponse
    {
        return response()->json([
            'data' => Unit::with('campuses')->where('active', true)->orderBy('name')->get()->map(fn ($u) => [
                'id' => $u->id, 'code' => $u->code, 'name' => $u->name, 'kind' => $u->kind,
                'campuses' => $u->campuses->map(fn ($c) => [
                    'id' => $c->id, 'name' => $c->name, 'city' => $c->city, 'address' => $c->address,
                    'latitude' => $c->latitude, 'longitude' => $c->longitude, 'radius_m' => $c->radius_m,
                ]),
            ]),
        ]);
    }

    public function options(): JsonResponse
    {
        return response()->json([
            'types' => AgreementType::options(),
            'statuses' => AgreementStatus::options(),
            'resolution_bodies' => ResolutionBody::options(),
            'document_categories' => Document::CATEGORIES,
            'confidentiality' => ['ninguna', 'estandar', 'reservada'],
            'person_roles' => ['responsable', 'pasante', 'tutor_docente', 'tutor_organizacion', 'investigador', 'otro'],
            'transitions' => AgreementStatus::TRANSITIONS,
            'internship_rules' => config('convenios.internship'),
            'alert_window_days' => config('convenios.alert_window_days'),
        ]);
    }
}
