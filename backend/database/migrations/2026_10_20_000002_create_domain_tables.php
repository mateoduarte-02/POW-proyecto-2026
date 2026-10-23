<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tablas del dominio de convenios.
 *
 * Regla central del modelo: adendas, renovaciones y sustituciones son
 * instrumentos NUEVOS (fila propia en `agreements`, con código y ficha propios)
 * vinculados a su antecedente mediante `agreement_links`. Crear el vínculo
 * nunca modifica la fila del instrumento anterior.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Instituciones firmantes externas (contrapartes).
        Schema::create('organizations', function (Blueprint $table) {
            $table->id();
            $table->string('name', 160);
            $table->string('cuit', 13)->nullable()->unique();
            $table->enum('kind', ['publica', 'privada', 'universidad', 'ong', 'otra'])->default('otra');
            $table->string('address', 160)->nullable();
            $table->string('email', 120)->nullable();
            $table->timestamps();
            $table->index('name');
        });

        // Autoridades/representantes con período de vigencia.
        // Pertenecen a una unidad de la UNLPam O a una organización externa.
        Schema::create('representatives', function (Blueprint $table) {
            $table->id();
            $table->foreignId('unit_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('organization_id')->nullable()->constrained()->nullOnDelete();
            $table->string('full_name', 120);
            $table->string('position', 80);               // Rector/a, Decano/a, Presidente...
            $table->date('valid_from');
            $table->date('valid_to')->nullable();          // null = en funciones
            $table->timestamps();
        });

        Schema::create('agreements', function (Blueprint $table) {
            $table->id();
            $table->string('code', 24)->unique();          // CM-COL-2026-001
            $table->string('title', 200);
            $table->string('type', 40);                    // ver App\Enums\AgreementType
            $table->boolean('is_internal')->default(false); // práctica educativa interna (Res. CS 135/2021)
            $table->foreignId('unit_id')->constrained();   // unidad responsable
            $table->text('object')->nullable();
            $table->text('scope')->nullable();
            $table->text('obligations')->nullable();
            $table->text('termination_conditions')->nullable();
            $table->string('legal_framework', 200)->nullable();
            // Resolución aprobatoria estructurada: órgano + número + año
            $table->string('resolution_body', 30)->nullable();
            $table->unsignedInteger('resolution_number')->nullable();
            $table->unsignedSmallInteger('resolution_year')->nullable();
            $table->string('file_reference', 60)->nullable(); // expediente / referencia SUDOCU (texto, sin integración)
            $table->text('renewal_conditions')->nullable();
            $table->enum('confidentiality', ['ninguna', 'estandar', 'reservada'])->default('ninguna');
            $table->text('notes')->nullable();
            $table->date('signed_at')->nullable();
            $table->date('starts_at')->nullable();
            $table->date('ends_at')->nullable();           // null = "sin vencimiento registrado"
            $table->unsignedSmallInteger('notice_days')->nullable();
            $table->string('status', 20)->default('borrador');
            $table->foreignId('reviewer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('qr_token', 48)->unique();      // referencia opaca para el QR
            $table->unsignedInteger('version')->default(1); // bloqueo optimista
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['status', 'type']);
            $table->index(['unit_id', 'status']);
            $table->index('ends_at');
            $table->index('signed_at');
            $table->index('updated_at');
        });

        Schema::create('agreement_links', function (Blueprint $table) {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete(); // instrumento nuevo
            $table->foreignId('related_id')->constrained('agreements');          // antecedente
            $table->enum('relation', ['enmarca', 'modifica', 'renueva', 'sustituye']);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['agreement_id', 'related_id', 'relation']);
        });

        Schema::create('agreement_parties', function (Blueprint $table) {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->enum('role', ['unlpam', 'contraparte']);
            $table->foreignId('unit_id')->nullable()->constrained();           // si role = unlpam
            $table->foreignId('organization_id')->nullable()->constrained();   // si role = contraparte
            $table->foreignId('representative_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('people', function (Blueprint $table) {
            $table->id();
            $table->string('full_name', 120);
            $table->string('document_number', 12)->nullable()->unique(); // ficticio en la demo
            $table->string('email', 120)->nullable();
            $table->timestamps();
        });

        Schema::create('agreement_people', function (Blueprint $table) {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->foreignId('person_id')->constrained();
            $table->enum('role', ['responsable', 'pasante', 'tutor_docente', 'tutor_organizacion', 'investigador', 'otro']);
            $table->date('starts_at')->nullable();
            $table->date('ends_at')->nullable();
            // Datos complementarios de pasantía
            $table->string('career', 120)->nullable();
            $table->unsignedTinyInteger('weekly_hours')->nullable();
            $table->decimal('stipend_amount', 12, 2)->nullable();
            $table->string('insurance_policy', 60)->nullable();
            $table->foreignId('tutor_person_id')->nullable()->constrained('people')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('documents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->enum('category', ['principal', 'anexo', 'dictamen', 'resolucion', 'otro']);
            $table->unsignedSmallInteger('version');       // versión dentro de la categoría
            $table->string('original_name', 200);
            $table->string('stored_path', 255);            // disco privado, nunca público
            $table->string('mime', 60);
            $table->unsignedInteger('size_bytes');
            $table->char('sha256', 64);
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['agreement_id', 'category']);
        });

        Schema::create('status_transitions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->string('from_status', 20)->nullable();
            $table->string('to_status', 20);
            $table->text('reason');                        // fundamento obligatorio
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('created_at')->useCurrent();
        });

        Schema::create('review_observations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->string('status_at', 20);               // estado del trámite al observar
            $table->foreignId('author_id')->nullable()->constrained('users')->nullOnDelete();
            $table->text('body');
            $table->text('response')->nullable();          // respuesta del equipo gestor
            $table->foreignId('responded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('responded_at')->nullable();
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action', 60);                  // agreement.updated, document.downloaded...
            $table->string('subject_type', 60)->nullable();
            $table->unsignedBigInteger('subject_id')->nullable();
            $table->json('meta')->nullable();
            $table->string('ip', 45)->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['subject_type', 'subject_id']);
        });

        Schema::create('alerts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->enum('kind', ['revision_asignada', 'cambio_estado', 'preaviso', 'vencimiento', 'vencido', 'observacion']);
            $table->string('title', 160);
            $table->string('body', 255);
            $table->string('dedupe_key', 120);             // evita duplicar alertas del escaneo diario
            $table->timestamp('read_at')->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'dedupe_key']);
            $table->index(['user_id', 'read_at']);
        });
    }

    public function down(): void
    {
        foreach (['alerts', 'audit_logs', 'review_observations', 'status_transitions', 'documents',
                  'agreement_people', 'people', 'agreement_parties', 'agreement_links', 'agreements',
                  'representatives', 'organizations'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
