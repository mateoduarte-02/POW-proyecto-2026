<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->payload($request->user())]);
    }

    public function updatePhoto(Request $request): JsonResponse
    {
        $data = $request->validate([
            'photo' => ['required', 'image', 'mimes:jpeg,png,webp', 'max:5120'],
        ]);
        /** @var User $user */
        $user = $request->user();
        $disk = config('convenios.documents.disk');
        $oldPath = $user->profile_photo_path;
        $user->profile_photo_path = $data['photo']->store('profiles', $disk);
        $user->save();
        if ($oldPath) Storage::disk($disk)->delete($oldPath);

        Audit::log('profile.photo_updated', $user);
        return response()->json(['data' => $this->payload($user)]);
    }

    public function photo(Request $request): StreamedResponse
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($user->profile_photo_path, 404, 'No hay una foto de perfil.');

        return Storage::disk(config('convenios.documents.disk'))->response(
            $user->profile_photo_path,
            null,
            ['Cache-Control' => 'private, no-store'],
        );
    }

    public function updateSignature(Request $request): JsonResponse
    {
        $data = $request->validate([
            'signature' => ['required', 'array'],
            'signature.strokes' => ['required', 'array', 'min:1', 'max:20'],
            'signature.strokes.*' => ['array', 'min:2', 'max:500'],
            'signature.strokes.*.*.x' => ['required', 'numeric', 'min:0', 'max:320'],
            'signature.strokes.*.*.y' => ['required', 'numeric', 'min:0', 'max:110'],
        ]);
        /** @var User $user */
        $user = $request->user();
        $user->profile_signature = $data['signature'];
        $user->save();

        Audit::log('profile.signature_updated', $user);
        return response()->json(['data' => $this->payload($user)]);
    }

    public function deleteSignature(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $user->profile_signature = null;
        $user->save();

        Audit::log('profile.signature_deleted', $user);
        return response()->json(['data' => $this->payload($user)]);
    }

    private function payload(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'photo_url' => $user->profile_photo_path ? url('/api/profile/photo') : null,
            'photo_extension' => $user->profile_photo_path ? pathinfo($user->profile_photo_path, PATHINFO_EXTENSION) : null,
            'signature' => $user->profile_signature,
        ];
    }
}
