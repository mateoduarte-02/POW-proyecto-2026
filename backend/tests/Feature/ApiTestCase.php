<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

abstract class ApiTestCase extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->seed(DatabaseSeeder::class);
    }

    protected function as(string $email): static
    {
        return $this->actingAs(User::where('email', $email)->firstOrFail(), 'sanctum');
    }

    protected function asGestionForUnit(int $unitId): static
    {
        $user = User::where('email', 'gestion.fi@unlpam.example')->firstOrFail();
        $user->update(['unit_id' => $unitId]);
        return $this->actingAs($user->fresh(), 'sanctum');
    }
}
