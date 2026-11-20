<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE mfa_device_login_challenges MODIFY expires_at DATETIME NOT NULL');

            return;
        }

        Schema::table('mfa_device_login_challenges', function (Blueprint $table) {
            $table->dateTime('expires_at')->change();
        });
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE mfa_device_login_challenges MODIFY expires_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP');

            return;
        }

        Schema::table('mfa_device_login_challenges', function (Blueprint $table) {
            $table->timestamp('expires_at')->useCurrent()->change();
        });
    }
};
