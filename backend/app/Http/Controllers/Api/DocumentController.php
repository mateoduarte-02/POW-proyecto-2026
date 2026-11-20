<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\UploadDocumentRequest;
use App\Http\Resources\DocumentResource;
use App\Models\Agreement;
use App\Models\Document;
use App\Support\Audit;
use App\Support\DomainRuleException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Documentos PDF de hasta 20 MB.
 *  - Se verifica extensión, tipo MIME y la firma binaria "%PDF-".
 *  - Se calcula SHA-256 para registrar integridad.
 *  - Se guardan en un disco privado con nombre aleatorio: no hay URL pública.
 *  - Nunca se reemplazan: cada carga es una versión nueva dentro de su categoría.
 *  - Cada descarga se valida en el servidor y queda auditada.
 */
class DocumentController extends Controller
{
    public function index(Agreement $agreement)
    {
        Gate::authorize('view', $agreement);
        return DocumentResource::collection($agreement->documents()->with(['uploader', 'agreement'])->orderByDesc('id')->get());
    }

    public function store(UploadDocumentRequest $request, Agreement $agreement): JsonResponse
    {
        Gate::authorize('manage', $agreement);
        $file = $request->file('file');

        $handle = fopen($file->getRealPath(), 'rb');
        $magic = fread($handle, 5);
        fclose($handle);
        if ($magic !== '%PDF-') {
            throw new DomainRuleException('El archivo no es un PDF válido.', 'invalid_pdf');
        }

        $category = $request->input('category');
        $originalName = $request->attributes->get('upload_source') === 'mobile'
            ? $request->input('original_name', $file->getClientOriginalName())
            : $file->getClientOriginalName();
        $sha = hash_file('sha256', $file->getRealPath());
        $disk = config('convenios.documents.disk');
        $path = $file->storeAs("agreements/{$agreement->id}", Str::uuid() . '.pdf', $disk);

        $doc = Document::create([
            'agreement_id' => $agreement->id,
            'category' => $category,
            'version' => (int) $agreement->documents()->where('category', $category)->max('version') + 1,
            'original_name' => Str::limit(basename(str_replace('\\', '/', $originalName)), 190, ''),
            'stored_path' => $path,
            'mime' => 'application/pdf',
            'size_bytes' => $file->getSize(),
            'sha256' => $sha,
            'uploaded_by' => $request->user()->id,
            'upload_source' => $request->attributes->get('upload_source', 'web'),
        ]);

        Audit::log('document.uploaded', $doc, [
            'agreement_id' => $agreement->id,
            'category' => $category,
            'sha256' => $sha,
            'upload_source' => $doc->upload_source,
        ]);
        return (new DocumentResource($doc->load(['uploader', 'agreement'])))->response()->setStatusCode(201);
    }

    public function storeFromMobile(UploadDocumentRequest $request, Agreement $agreement): JsonResponse
    {
        $request->validate(['original_name' => ['nullable', 'string', 'max:255']]);
        $request->attributes->set('upload_source', 'mobile');
        return $this->store($request, $agreement);
    }

    public function download(Document $document): StreamedResponse
    {
        Gate::authorize('view', $document->agreement);
        $disk = Storage::disk(config('convenios.documents.disk'));
        abort_unless($disk->exists($document->stored_path), 404, 'El archivo no está disponible.');

        Audit::log('document.downloaded', $document, ['agreement_id' => $document->agreement_id]);

        $name = $document->agreement->code . '_' . $document->category . '_v' . $document->version . '.pdf';
        return $disk->download($document->stored_path, $name, [
            'Content-Type' => 'application/pdf',
            'X-Content-SHA256' => $document->sha256,
            'Cache-Control' => 'private, no-store',
        ]);
    }
}
