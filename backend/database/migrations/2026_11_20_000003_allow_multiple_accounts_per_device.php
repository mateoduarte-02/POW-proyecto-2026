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
            $table->dropUnique(['push_token']);
            $table->dropUnique(['device_id']);
            $table->unique(['user_id', 'device_id'], 'mfa_push_devices_user_device_unique');
            $table->index(['user_id', 'push_token'], 'mfa_push_devices_user_push_token_index');
        });
    }

    public function down(): void
    {
        $duplicateDeviceIds = DB::table('mfa_push_devices')
            ->whereNotNull('device_id')
            ->select('device_id')
            ->groupBy('device_id')
            ->havingRaw('COUNT(*) > 1')
            ->exists();
        $duplicatePushTokens = DB::table('mfa_push_devices')
            ->whereNotNull('push_token')
            ->select('push_token')
            ->groupBy('push_token')
            ->havingRaw('COUNT(*) > 1')
            ->exists();

        if ($duplicateDeviceIds || $duplicatePushTokens) {
            throw new RuntimeException('Cannot restore global device and push-token uniqueness while duplicate account registrations exist.');
        }

        Schema::table('mfa_push_devices', function (Blueprint $table) {
            $table->dropUnique('mfa_push_devices_user_device_unique');
            $table->dropIndex('mfa_push_devices_user_push_token_index');
            $table->unique('device_id');
            $table->unique('push_token');
        });
    }
};
