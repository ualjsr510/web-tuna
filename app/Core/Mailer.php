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

    /**
     * @param array<int, array{name: string, mime: string, data: string}> $attachments Ficheros adjuntos (p. ej. la factura PDF)
     */
    public static function send(string $to, string $subject, string $body, array $attachments = []): bool
    {
        // Evitar inyección de cabeceras: ni el destinatario ni el asunto pueden llevar saltos de línea
        if (preg_match('/[\r\n]/', $to . $subject) || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
            return false;
        }
        $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
        $headers = "From: Tuna de Derecho <" . self::FROM . ">\r\nMIME-Version: 1.0\r\n";

        if ($attachments === []) {
            $headers .= "Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit";
            $message = $body;
        } else {
            $boundary = 'tuna_' . bin2hex(random_bytes(12));
            $headers .= "Content-Type: multipart/mixed; boundary=\"{$boundary}\"";
            $message = "--{$boundary}\r\n"
                . "Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n"
                . $body . "\r\n";
            foreach ($attachments as $att) {
                $name = preg_replace('/[^A-Za-z0-9._\-]/', '_', (string)$att['name']);
                $mime = preg_match('#^[a-z]+/[a-z0-9.+\-]+$#i', (string)$att['mime']) ? $att['mime'] : 'application/octet-stream';
                $message .= "--{$boundary}\r\n"
                    . "Content-Type: {$mime}; name=\"{$name}\"\r\n"
                    . "Content-Transfer-Encoding: base64\r\n"
                    . "Content-Disposition: attachment; filename=\"{$name}\"\r\n\r\n"
                    . chunk_split(base64_encode((string)$att['data'])) ;
            }
            $message .= "--{$boundary}--\r\n";
        }

        if (@mail($to, $encodedSubject, $message, $headers)) {
            return true;
        }

        $dir = dirname(__DIR__, 2) . '/storage/correo';
        if (!is_dir($dir) && !@mkdir($dir, 0770, true)) {
            return false;
        }
        $file = $dir . '/' . date('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.eml';
        return @file_put_contents($file, "To: {$to}\r\nSubject: {$encodedSubject}\r\n{$headers}\r\n\r\n{$message}") !== false;
    }
}
