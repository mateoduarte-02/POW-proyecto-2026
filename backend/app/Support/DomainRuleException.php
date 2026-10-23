<?php

namespace App\Support;

use RuntimeException;

/**
 * Violación de una regla de negocio. Se responde 422 con un código estable
 * para que web y app muestren el mismo mensaje.
 */
class DomainRuleException extends RuntimeException
{
    public function __construct(string $message, public readonly string $ruleCode = 'domain_rule', public readonly array $details = [])
    {
        parent::__construct($message);
    }
}
