<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class LoginMfaCode extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public string $code) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Código para ingresar a Convenios UNLPam');
    }

    public function content(): Content
    {
        return new Content(
            htmlString: '<p>Tu código para ingresar a Convenios UNLPam es:</p>'
                . '<p style="font-size: 24px; font-weight: bold; letter-spacing: 6px">' . $this->code . '</p>'
                . '<p>Vence en 5 minutos. Si no solicitaste este código, podés ignorar este mensaje.</p>',
        );
    }
}
