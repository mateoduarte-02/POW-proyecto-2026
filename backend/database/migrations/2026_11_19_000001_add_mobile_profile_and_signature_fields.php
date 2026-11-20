<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('profile_photo_path')->nullable();
            $table->json('profile_signature')->nullable();
        });

        Schema::table('agreements', function (Blueprint $table) {
            $table->timestamp('signed_at_time')->nullable();
            $table->decimal('signed_latitude', 10, 7)->nullable();
            $table->decimal('signed_longitude', 11, 7)->nullable();
            $table->json('signature_data')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('agreements', function (Blueprint $table) {
            $table->dropColumn(['signed_at_time', 'signed_latitude', 'signed_longitude', 'signature_data']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['profile_photo_path', 'profile_signature']);
        });
    }
};
