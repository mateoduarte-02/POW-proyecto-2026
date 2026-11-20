<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('mfa_push_devices', function (Blueprint $table) {
            $table->string('push_token')->nullable()->change();
            $table->uuid('device_id')->nullable()->unique();
            $table->string('pin_hash')->nullable();
            $table->string('biometric_public_key', 130)->nullable();
        });

        Schema::create('mfa_device_login_challenges', function (Blueprint $table) {
            $table->id();
            $table->uuid('challenge_id')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('device_id')->constrained('mfa_push_devices')->cascadeOnDelete();
            $table->string('method')->nullable();
            $table->string('code_hash')->nullable();
            $table->string('nonce', 64);
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->timestamp('expires_at');
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'verified_at', 'expires_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mfa_device_login_challenges');
        DB::table('mfa_push_devices')->whereNull('push_token')->delete();

        Schema::table('mfa_push_devices', function (Blueprint $table) {
            $table->dropUnique(['device_id']);
            $table->dropColumn(['device_id', 'pin_hash', 'biometric_public_key']);
            $table->string('push_token')->nullable(false)->change();
        });
    }
};
