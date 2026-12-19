<?php
declare(strict_types=1);

namespace App\Core;

/**
 * Filtros y validaciones de entrada de formularios con mensajes de error orientativos
 * para guiar al usuario en la corrección de cada campo.
 */
class Validator
{
    private array $errors = [];

    public function addError(string $field, string $message): void
    {
        if (!isset($this->errors[$field])) {
            $this->errors[$field] = $message;
        }
    }

    public function hasErrors(): bool
    {
        return !empty($this->errors);
    }

    public function getErrors(): array
    {
        return $this->errors;
    }

    public function firstError(): string
    {
        return (string)(reset($this->errors) ?: 'Revisa los campos marcados en el formulario.');
    }

    public function email(string $field, mixed $value): string
    {
        $clean = strtolower(Security::clean($value));
        if ($clean === '') {
            $this->addError($field, 'El correo electrónico es obligatorio. Ejemplo: marta.gil@ual.es');
        } elseif (mb_strlen($clean) > 254 || !filter_var($clean, FILTER_VALIDATE_EMAIL)) {
            $this->addError($field, 'Introduce un formato de correo válido con @ y dominio (ej. nombre@ual.es).');
        }
        return $clean;
    }

    public function personName(string $field, mixed $value, string $label = 'El nombre', int $min = 2, int $max = 120): string
    {
        $clean = Security::clean($value);
        $verb = preg_match('/^(Los|Las)\b/u', $label) ? 'deben' : 'debe';
        if (mb_strlen($clean) < $min) {
            $this->addError($field, "{$label} {$verb} contener al menos {$min} caracteres (ej. Marta Gil).");
        } elseif (mb_strlen($clean) > $max) {
            $this->addError($field, "{$label} no puede superar los {$max} caracteres.");
        } elseif (!preg_match('/^[\p{L}\s\'\x{2019}\-\.]+$/u', $clean) || !preg_match('/\p{L}.*\p{L}/u', $clean)) {
            $this->addError($field, "{$label} solo puede contener letras y espacios válidos, sin números ni símbolos especiales.");
        }
        return $clean;
    }

    public function phone(string $field, mixed $value, bool $required = true): string
    {
        $clean = Security::clean($value);
        if ($clean === '') {
            if ($required) {
                $this->addError($field, 'El teléfono de contacto es obligatorio. Introduce un número válido (ej. +34 600 123 456).');
            }
            return '';
        }
        $normalized = preg_replace('/[\s\-\.\(\)]/', '', $clean) ?? '';
        if (str_starts_with($normalized, '+34') || !str_starts_with($normalized, '+')) {
            if (!preg_match('/^(\+34)?([6789]\d{8})$/', $normalized, $m)) {
                $this->addError($field, 'Introduce un teléfono español válido de 9 dígitos que empiece por 6, 7, 8 o 9 (ej. +34 685 99 55 10).');
                return $clean;
            }
            $d = $m[2];
            $prefix = $m[1] !== '' ? '+34 ' : '';
            return $prefix . substr($d, 0, 3) . ' ' . substr($d, 3, 3) . ' ' . substr($d, 6, 3);
        }
        if (!preg_match('/^(\+\d{1,3})(\d{7,14})$/', $normalized, $m)) {
            $this->addError($field, 'Introduce un teléfono internacional válido con prefijo y entre 7 y 14 dígitos (ej. +33 612 345 678).');
            return $clean;
        }
        return $m[1] . ' ' . $m[2];
    }

    public function postalCode(string $field, mixed $value): string
    {
        $clean = Security::clean($value);
        if (!preg_match('/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/', $clean)) {
            $this->addError($field, 'El código postal debe tener exactamente 5 dígitos válidos en España (01000 a 52999, ej. 04001).');
        }
        return $clean;
    }

    public function dni(string $field, mixed $value, bool $required = true): string
    {
        $clean = strtoupper(preg_replace('/[\s\-]/', '', Security::clean($value)) ?? '');
        if ($clean === '') {
            if ($required) {
                $this->addError($field, 'El DNI/NIE es obligatorio para la facturación (ej. 12345678Z).');
            }
            return '';
        }
        if (!preg_match('/^([0-9]{8}|[XYZ][0-9]{7})[A-Z]$/', $clean)) {
            $this->addError($field, 'Formato de DNI/NIE no válido: 8 dígitos + letra o X/Y/Z + 7 dígitos + letra (ej. 12345678Z).');
            return $clean;
        }
        $numPart = strtr(substr($clean, 0, 8), ['X' => '0', 'Y' => '1', 'Z' => '2']);
        $letters = 'TRWAGMYFPDXBNJZSQVHLCKE';
        $expected = $letters[(int)$numPart % 23];
        if ($clean[8] !== $expected) {
            $this->addError($field, "La letra del DNI/NIE no es correcta (para ese número corresponde la letra {$expected}).");
        }
        return $clean;
    }

    public function birthDate(string $field, mixed $value, bool $required = true): string
    {
        $clean = trim((string)($value ?? ''));
        if ($clean === '') {
            if ($required) {
                $this->addError($field, 'La fecha de nacimiento es obligatoria.');
            }
            return '';
        }
        $dt = \DateTimeImmutable::createFromFormat('Y-m-d', $clean);
        if (!$dt || $dt->format('Y-m-d') !== $clean) {
            $this->addError($field, 'Introduce una fecha de nacimiento válida (AAAA-MM-DD).');
            return $clean;
        }
        $today = new \DateTimeImmutable('today');
        $age = $dt->diff($today)->y;
        if ($dt >= $today) {
            $this->addError($field, 'La fecha de nacimiento no puede ser hoy ni una fecha futura.');
        } elseif ($age > 120) {
            $this->addError($field, "Esa fecha supone una edad de {$age} años, que no es realista: revisa el año de nacimiento.");
        } elseif ($age < 14) {
            $this->addError($field, 'Debes tener al menos 14 años para crear una cuenta.');
        }
        return $clean;
    }

    public function strongPassword(string $field, mixed $value, int $min = 6): string
    {
        $raw = (string)($value ?? '');
        $weakList = ['password1', '123456a', '1234567a', '12345678a', 'qwerty1', 'abc123', 'abc1234', '111111a', '000000a'];
        if (strlen($raw) < $min) {
            $this->addError($field, "La contraseña es demasiado corta: usa al menos {$min} caracteres combinando letras y números.");
        } elseif (strlen($raw) > 72) {
            $this->addError($field, 'La contraseña no puede superar los 72 caracteres.');
        } elseif (!preg_match('/[A-Za-z]/', $raw) || !preg_match('/\d/', $raw)) {
            $this->addError($field, 'Para mayor seguridad, la contraseña debe incluir al menos una letra y un número (ej. Tuna2026).');
        } elseif (in_array(strtolower(trim($raw)), $weakList, true)) {
            $this->addError($field, 'Esa contraseña es demasiado común y fácil de adivinar. Elige una clave más segura.');
        }
        return $raw;
    }

    public function requiredText(string $field, mixed $value, string $label, int $min = 2, int $max = 500): string
    {
        $clean = Security::clean($value);
        $len = mb_strlen($clean);
        $isFem = (bool)preg_match('/^(La|Las)\b/u', $label);
        $isPlural = (bool)preg_match('/^(Los|Las)\b/u', $label);
        $obl = $isPlural ? ($isFem ? 'son obligatorias y deben' : 'son obligatorios y deben') : ($isFem ? 'es obligatoria y debe' : 'es obligatorio y debe');
        if ($len < $min) {
            $this->addError($field, "{$label} {$obl} tener al menos {$min} caracteres.");
        } elseif ($len > $max) {
            $this->addError($field, "{$label} no puede superar los {$max} caracteres (actualmente {$len}).");
        }
        return $clean;
    }

    public function positiveFloat(string $field, mixed $value, string $label, float $min = 0.01, float $max = 99999.99): float
    {
        $normalized = str_replace(',', '.', trim((string)($value ?? '')));
        if ($normalized === '' || !is_numeric($normalized)) {
            $this->addError($field, "{$label} debe ser un importe numérico válido (ej. 25.00).");
            return 0.0;
        }
        $num = round((float)$normalized, 2);
        if ($num < $min || $num > $max) {
            $this->addError($field, "{$label} debe situarse entre {$min} € y {$max} €.");
        }
        return $num;
    }

    public function intRange(string $field, mixed $value, string $label, int $min, int $max): int
    {
        $raw = trim((string)($value ?? ''));
        if ($raw === '' || filter_var($raw, FILTER_VALIDATE_INT) === false) {
            $this->addError($field, "{$label} debe ser un número entero entre {$min} y {$max}.");
            return $min;
        }
        $num = (int)$raw;
        if ($num < $min || $num > $max) {
            $this->addError($field, "{$label} debe estar comprendido entre {$min} y {$max}.");
        }
        return $num;
    }

    /**
     * Fecha AAAA-MM-DD real. $min y $max aceptan cualquier expresión de DateTime
     * ('today', '+2 years', '1993-01-01'...) para rechazar valores absurdos como el año 9999.
     */
    public function dateFormat(string $field, mixed $value, string $label, bool $mustBeFuture = false, ?string $min = null, ?string $max = null): string
    {
        $clean = Security::clean($value);
        $dt = \DateTime::createFromFormat('!Y-m-d', $clean);
        if (!$dt || $dt->format('Y-m-d') !== $clean) {
            $this->addError($field, "{$label} no tiene un formato de fecha válido (AAAA-MM-DD).");
            return $clean;
        }
        if ($mustBeFuture) {
            $today = new \DateTime('today');
            if ($dt < $today) {
                $this->addError($field, "{$label} debe ser igual o posterior a hoy (" . $today->format('d/m/Y') . ").");
                return $clean;
            }
        }
        if ($min !== null) {
            $minDt = new \DateTime($min);
            $minDt->setTime(0, 0);
            if ($dt < $minDt) {
                $this->addError($field, "{$label} no puede ser anterior al " . $minDt->format('d/m/Y') . '.');
                return $clean;
            }
        }
        if ($max !== null) {
            $maxDt = new \DateTime($max);
            $maxDt->setTime(0, 0);
            if ($dt > $maxDt) {
                $this->addError($field, "{$label} no puede ser posterior al " . $maxDt->format('d/m/Y') . ' (revisa el año).');
            }
        }
        return $clean;
    }

    /** Hora HH:MM entre 00:00 y 23:59 (vacía si no es obligatoria). */
    public function time(string $field, mixed $value, string $label, bool $required = false): string
    {
        $clean = trim((string)($value ?? ''));
        if ($clean === '') {
            if ($required) {
                $this->addError($field, "{$label} es obligatoria (HH:MM).");
            }
            return '';
        }
        if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $clean)) {
            $this->addError($field, "{$label} debe tener el formato HH:MM entre 00:00 y 23:59 (ej. 20:30).");
        }
        return $clean;
    }

    /** Cifra corta para los contadores de la portada: número entero con «+» opcional (ej. 18, +150). */
    public function counter(string $field, mixed $value, string $label, int $max = 9999): string
    {
        $clean = trim((string)($value ?? ''));
        if (!preg_match('/^\+?(\d{1,5})$/', $clean, $m)) {
            $this->addError($field, "{$label} debe ser un número entero, con «+» delante si quieres (ej. 18 o +150).");
        } elseif ((int)$m[1] > $max) {
            $this->addError($field, "{$label} no puede superar {$max}: revisa que la cifra sea realista.");
        }
        return $clean;
    }

    public function privacyAccepted(string $field, mixed $value): bool
    {
        $ok = in_array($value, [true, 1, '1', 'true', 'on', 'yes'], true);
        if (!$ok) {
            $this->addError($field, 'Debes leer y marcar la casilla de aceptación de la Política de Privacidad para continuar.');
        }
        return $ok;
    }

    /**
     * Valida datos del medio de pago (Tarjeta con Luhn / Bizum / Transferencia IBAN)
     * y devuelve una máscara segura para guardar en la tabla `pagos`.
     */
    public function validatePaymentDetails(string $method, array $details): string
    {
        if ($method === 'Tarjeta') {
            $pan = preg_replace('/\D/', '', (string)($details['cardNumber'] ?? '')) ?? '';
            $exp = trim((string)($details['cardExpiry'] ?? ''));
            $cvv = preg_replace('/\D/', '', (string)($details['cardCvv'] ?? '')) ?? '';

            if ($pan !== '') {
                if (strlen($pan) < 13 || strlen($pan) > 19 || !self::passesLuhn($pan)) {
                    $this->addError('cardNumber', 'El número de tarjeta no es válido. Introduce los 16 dígitos sin errores.');
                }
                if ($exp !== '') {
                    if (!preg_match('/^(0[1-9]|1[0-2])\/(\d{2})$/', $exp, $em)) {
                        $this->addError('cardExpiry', 'La caducidad debe tener el formato MM/AA (ej. 09/28).');
                    } else {
                        $expMonth = (int)$em[1];
                        $expYear = 2000 + (int)$em[2];
                        $nowY = (int)date('Y');
                        $nowM = (int)date('n');
                        if ($expYear < $nowY || ($expYear === $nowY && $expMonth < $nowM)) {
                            $this->addError('cardExpiry', 'La tarjeta indicada está caducada. Introduce una fecha futura.');
                        }
                    }
                }
                if ($cvv !== '' && !preg_match('/^\d{3,4}$/', $cvv)) {
                    $this->addError('cardCvv', 'El código CVV debe tener 3 o 4 dígitos numéricos.');
                }
                return '**** **** **** ' . substr($pan, -4);
            }
            // El navegador valida la tarjeta y solo envía sus 4 últimos dígitos
            $last4 = (string)($details['cardLast4'] ?? '');
            if (!preg_match('/^\d{4}$/', $last4)) {
                $this->addError('cardNumber', 'Vuelve al paso «Método de pago» e introduce los datos de la tarjeta.');
                return '';
            }
            return '**** **** **** ' . $last4;
        }

        if ($method === 'Bizum') {
            $bizumPhone = preg_replace('/[\s\-\.]/', '', (string)($details['bizumPhone'] ?? '')) ?? '';
            if (!preg_match('/^(\+34)?[67]\d{8}$/', $bizumPhone)) {
                $this->addError('bizumPhone', 'Para Bizum debes indicar un móvil válido de 9 dígitos que empiece por 6 o 7.');
            }
            return '+34 *** *** ' . substr($bizumPhone, -3);
        }

        if ($method === 'Transferencia') {
            $iban = strtoupper(preg_replace('/\s+/', '', (string)($details['iban'] ?? '')) ?? '');
            if ($iban !== '' && !preg_match('/^ES\d{22}$/', $iban)) {
                $this->addError('iban', 'El IBAN español debe comenzar por ES seguido de 22 dígitos (ej. ES9121000418450200012345).');
            }
            return $iban !== '' ? (substr($iban, 0, 4) . ' **** **** ' . substr($iban, -4)) : 'ES91 **** **** 2345';
        }

        $this->addError('metodo_pago', 'Selecciona un método de pago admitido: Tarjeta, Bizum o Transferencia.');
        return '';
    }

    public static function passesLuhn(string $digits): bool
    {
        $sum = 0;
        $alt = false;
        for ($i = strlen($digits) - 1; $i >= 0; $i--) {
            $n = (int)$digits[$i];
            if ($alt) {
                $n *= 2;
                if ($n > 9) {
                    $n -= 9;
                }
            }
            $sum += $n;
            $alt = !$alt;
        }
        return ($sum % 10) === 0;
    }
}
