<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('agreement_compliance_resolutions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('agreement_id')->constrained()->cascadeOnDelete();
            $table->string('check_key', 255);
            $table->string('check_code', 64);
            $table->text('check_message');
            $table->text('reason');
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at');
            $table->timestamps();
            $table->unique(['agreement_id', 'check_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('agreement_compliance_resolutions');
    }
};
