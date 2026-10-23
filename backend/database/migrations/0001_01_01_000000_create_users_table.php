<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Unidades (Rectorado y facultades), sedes físicas y usuarios.
 *
 * Una unidad puede funcionar en más de una sede (p. ej. Rectorado y la
 * Facultad de Ciencias de la Salud tienen sede en Santa Rosa y General Pico),
 * por eso las sedes son una tabla aparte y no un campo de la unidad.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('units', function (Blueprint $table) {
            $table->id();
            $table->string('code', 12)->unique();          // FI, FA, FCS, REC...
            $table->string('name', 120)->unique();         // "Facultad de Ingeniería"
            $table->enum('kind', ['rectorado', 'facultad', 'organo']);
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('campuses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('unit_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('city', 80);
            $table->string('address', 160)->nullable();
            $table->decimal('latitude', 10, 7);
            $table->decimal('longitude', 10, 7);
            $table->unsignedSmallInteger('radius_m')->default(250);
            $table->timestamps();
        });

        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            // administracion | gestion | revision | consulta
            $table->enum('role', ['admin', 'gestion', 'revision', 'consulta'])->default('consulta');
            // null = alcance global; con valor = solo esa unidad
            $table->foreignId('unit_id')->nullable()->constrained()->nullOnDelete();
            $table->boolean('active')->default(true);
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('password_reset_tokens', function (Blueprint $table) {
            $table->string('email')->primary();
            $table->string('token');
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('sessions', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->foreignId('user_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->longText('payload');
            $table->integer('last_activity')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sessions');
        Schema::dropIfExists('password_reset_tokens');
        Schema::dropIfExists('users');
        Schema::dropIfExists('campuses');
        Schema::dropIfExists('units');
    }
};
