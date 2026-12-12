<?php
declare(strict_types=1);

namespace App\Core;

/**
 * Envío de correos de texto con mail(). Si el servidor no tiene correo configurado (lo normal en XAMPP),
 * el mensaje se guarda en storage/correo/*.eml, que Apache no sirve, para poder abrirlo desde el equipo.
 */
class Mailer
{
    private const FROM = 'tunaderechoalmeria@hotmail.es';

    /**
     * Dirección de la web para los enlaces: TUNA_BASE_URL o, en local, la de la petición.
     * Nunca se usa la cabecera Host de una petición externa, porque la puede falsificar quien la envía.
     */
    public static function baseUrl(): ?string
    {
        $configured = rtrim((string)getenv('TUNA_BASE_URL'), '/');
        if ($configured !== '') {
            return $configured;
        }
        $host = (string)($_SERVER['HTTP_HOST'] ?? '');
        if (!Security::isLocalRequest() || !preg_match('/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/', $host)) {
            return null;
        }
        $https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
        $root = preg_replace('#/prototipo/api\.php$#', '', (string)($_SERVER['SCRIPT_NAME'] ?? ''));
        return ($https ? 'https://' : 'http://') . $host . $root;
    }

    public static function send(string $to, string $subject, string $body): bool
    {
        $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
        $headers = "From: Tuna de Derecho <" . self::FROM . ">\r\n"
            . "MIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit";
        if (@mail($to, $encodedSubject, $body, $headers)) {
            return true;
        }

        $dir = dirname(__DIR__, 2) . '/storage/correo';
        if (!is_dir($dir) && !@mkdir($dir, 0770, true)) {
            return false;
        }
        $file = $dir . '/' . date('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.eml';
        return @file_put_contents($file, "To: {$to}\r\nSubject: {$encodedSubject}\r\n{$headers}\r\n\r\n{$body}") !== false;
    }
}
