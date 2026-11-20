<?php

namespace App\Services;

class OffensiveCommentFilter
{
    private const TERMS = [
        'bastard', 'bitch', 'boluda', 'boludo', 'cabron', 'cagada', 'chota', 'choto',
        'concha', 'conchudo', 'cunt',
        'fuck', 'fucking', 'hijodeputa', 'hijo de puta', 'idiota', 'imbecil',
        'estupida', 'estupido', 'forra', 'forro', 'garca', 'mierda', 'motherfucker',
        'pajera', 'pajero', 'pendejo', 'pelotudo', 'puta', 'puto', 'shit', 'sorete',
        'verga',
    ];

    public function sanitize(string $comment): string
    {
        $normalized = mb_strtolower($comment, 'UTF-8');
        $normalized = strtr($normalized, [
            'á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u',
            '0' => 'o', '1' => 'i', '3' => 'e', '4' => 'a', '5' => 's', '7' => 't',
            '@' => 'a', '$' => 's',
        ]);
        $normalized = preg_replace('/[^a-z]+/u', ' ', $normalized) ?? $normalized;
        $normalized = ' '.trim($normalized).' ';

        foreach (self::TERMS as $term) {
            $normalizedTerm = preg_replace('/[^a-z]+/u', ' ', $term) ?? $term;
            if (str_contains($normalized, ' '.trim($normalizedTerm).' ')) {
                return 'comentario ofensivo';
            }
        }

        return $comment;
    }
}
