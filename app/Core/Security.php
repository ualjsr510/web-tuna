<?php
declare(strict_types=1);

namespace App\Core;

use App\Config\Database;
use PDO;

/**
 * Núcleo de Seguridad Web (8 medidas de seguridad en codificación y explotación):
 *  1. Sentencias preparadas PDO estrictas (en Database.php y todos los Modelos).
 *  2. Hashing criptográfico de contraseñas con Bcrypt (password_hash / password_verify).
 *  3. Sanitización de entradas y escape anti-XSS (htmlspecialchars UTF-8).
 *  4. Protección Anti-CSRF con token criptográfico por sesión y hash_equals().
 *  5. Sesiones seguras (HttpOnly, SameSite=Lax, strict_mode, regeneración anti-fixation e inactividad 15 min).
 *  6. Control de Acceso Basado en Roles (RBAC) en el servidor (cliente vs admin).
 *  7. Protección contra Fuerza Bruta (Rate Limiting en tabla MySQL `intentos_login`).
 *  8. Cabeceras HTTP de seguridad (CSP, X-Frame-Options, nosniff) + Registro de Auditoría en MySQL.
 */
class Security
{
    public const MAX_LOGIN_ATTEMPTS = 5;
    public const MAX_LOGIN_ATTEMPTS_PER_IP = 20;
    public const LOCKOUT_WINDOW_MINUTES = 5;
    public const SESSION_TIMEOUT_SECONDS = 900; // 15 minutos

    public static function startSecureSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }

        ini_set('session.use_strict_mode', '1');
        ini_set('session.cookie_httponly', '1');

        session_set_cookie_params([
            'lifetime' => 0,
            'path'     => '/',
            'secure'   => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);

        session_name('TUNA_SESSID');
        session_start();

        // Expiración por inactividad (15 min)
        if (!empty($_SESSION['user']) && isset($_SESSION['last_activity'])) {
            if ((time() - (int)$_SESSION['last_activity']) > self::SESSION_TIMEOUT_SECONDS) {
                $expiredEmail = $_SESSION['user']['email'] ?? 'desconocido';
                unset($_SESSION['user']);
                $_SESSION['session_expired'] = true;
                self::audit(null, 'SESSION_EXPIRED', 'usuarios', null, "Sesión expirada por inactividad ({$expiredEmail})");
            }
        }
        $_SESSION['last_activity'] = time();

        if (empty($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }
    }

    public static function sendSecurityHeaders(): void
    {
        if (headers_sent()) {
            return;
        }
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('X-XSS-Protection: 1; mode=block');
        header(
            "Content-Security-Policy: default-src 'self'; "
            . "script-src 'self' 'unsafe-inline'; "
            . "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; "
            . "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com data:; "
            . "img-src 'self' data: https:; "
            . "connect-src 'self'; "
            . "frame-ancestors 'self';"
        );
    }

    public static function getCsrfToken(): string
    {
        self::startSecureSession();
        return (string)$_SESSION['csrf_token'];
    }

    public static function verifyCsrf(?string $providedToken = null): bool
    {
        self::startSecureSession();
        $expected = $_SESSION['csrf_token'] ?? '';
        $token = $providedToken
            ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null)
            ?? ($_POST['_csrf'] ?? null)
            ?? '';

        return $expected !== '' && $token !== '' && hash_equals((string)$expected, (string)$token);
    }

    public static function hashPassword(string $plain): string
    {
        return password_hash($plain, PASSWORD_BCRYPT, ['cost' => 10]);
    }

    public static function verifyPassword(string $plain, string $hash): bool
    {
        return password_verify($plain, $hash);
    }

    public static function clean(mixed $value): string
    {
        $str = trim((string)($value ?? ''));
        // Eliminar etiquetas <script>, atributos de eventos inline y esquemas javascript:
        $str = (string)preg_replace('/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/i', '', $str);
        $str = (string)preg_replace('/on\w+\s*=\s*(["\']).*?\1/i', '', $str);
        $str = (string)preg_replace('/javascript\s*:/i', '', $str);
        return $str;
    }

    public static function esc(mixed $value): string
    {
        return htmlspecialchars((string)($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    /** true si la petición viene del propio equipo y no ha pasado por un proxy. */
    /**
     * Mensaje de error apto para el navegador. Los errores de negocio (RuntimeException propias:
     * «stock insuficiente», «pedido no encontrado»...) se muestran tal cual; los fallos internos
     * de MySQL o de PHP no revelan tablas ni columnas salvo en local (XAMPP), y quedan en el log.
     */
    public static function publicErrorMessage(\Throwable $e): string
    {
        $msg = $e->getMessage();
        $isInternal = $e instanceof \PDOException
            || !($e instanceof \RuntimeException || $e instanceof \InvalidArgumentException)
            || str_contains($msg, 'SQLSTATE')
            || str_contains($msg, 'MySQL');
        if (!$isInternal) {
            return $msg;
        }
        error_log('[Tuna] ' . get_class($e) . ': ' . $msg . ' en ' . $e->getFile() . ':' . $e->getLine());
        return self::isLocalRequest()
            ? 'Error interno (solo visible en local): ' . $msg
            : 'No se pudo completar la operación por un error del servidor. Inténtalo de nuevo más tarde.';
    }

    public static function isLocalRequest(): bool
    {
        return in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)
            && empty($_SERVER['HTTP_X_FORWARDED_FOR'])
            && empty($_SERVER['HTTP_FORWARDED']);
    }

    public static function clientIp(): string
    {
        $remote = trim((string)($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1'));
        $isBehindProxy = getenv('RAILWAY_ENVIRONMENT') !== false
            || getenv('RAILWAY_PROJECT_ID') !== false
            || filter_var($remote, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false;

        if ($isBehindProxy && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
            $parts = array_map('trim', explode(',', (string)$_SERVER['HTTP_X_FORWARDED_FOR']));
            foreach ($parts as $candidate) {
                if (filter_var($candidate, FILTER_VALIDATE_IP)) {
                    return substr($candidate, 0, 45);
                }
            }
        }
        return substr($remote ?: '127.0.0.1', 0, 45);
    }

    /**
     * Comprueba si un email o IP ha superado los intentos máximos de login en la ventana activa.
     */
    public static function checkLoginLockout(string $email): array
    {
        try {
            $pdo = Database::getConnection();
            // Por cuenta: 5 fallos. Por IP: 20 fallos (en una red compartida, como la wifi de la
            // universidad, los errores de una persona no deben bloquear el acceso a todas las demás)
            $stmt = $pdo->prepare("
                SELECT SUM(LOWER(email) = LOWER(:email)) AS fallos_cuenta,
                       SUM(ip_address = :ip)            AS fallos_ip,
                       TIMESTAMPDIFF(SECOND, MAX(creado_en), NOW()) AS seg_desde_ultimo
                  FROM intentos_login
                 WHERE (LOWER(email) = LOWER(:email2) OR ip_address = :ip2)
                   AND exitoso = 0
                   AND creado_en >= (NOW() - INTERVAL :mins MINUTE)
            ");
            $stmt->execute([
                ':email'  => trim($email),
                ':email2' => trim($email),
                ':ip'     => self::clientIp(),
                ':ip2'    => self::clientIp(),
                ':mins'   => self::LOCKOUT_WINDOW_MINUTES,
            ]);
            $row = $stmt->fetch() ?: [];
            $fallos = (int)($row['fallos_cuenta'] ?? 0);
            $fallosIp = (int)($row['fallos_ip'] ?? 0);
            if ($fallos >= self::MAX_LOGIN_ATTEMPTS || $fallosIp >= self::MAX_LOGIN_ATTEMPTS_PER_IP) {
                $wait = max(5, (self::LOCKOUT_WINDOW_MINUTES * 60) - (int)($row['seg_desde_ultimo'] ?? 0));
                return ['locked' => true, 'attempts' => max($fallos, $fallosIp), 'retryAfterSec' => $wait];
            }
            return ['locked' => false, 'attempts' => $fallos, 'retryAfterSec' => 0];
        } catch (\Throwable) {
            return ['locked' => false, 'attempts' => 0, 'retryAfterSec' => 0];
        }
    }

    public static function recordLoginAttempt(string $email, bool $success): void
    {
        try {
            $pdo = Database::getConnection();
            if ($success) {
                $del = $pdo->prepare("DELETE FROM intentos_login WHERE LOWER(email) = LOWER(:email) AND exitoso = 0");
                $del->execute([':email' => trim($email)]);
            }
            $ins = $pdo->prepare("INSERT INTO intentos_login (email, ip_address, exitoso) VALUES (:email, :ip, :ok)");
            $ins->execute([
                ':email' => trim($email),
                ':ip'    => self::clientIp(),
                ':ok'    => $success ? 1 : 0,
            ]);
        } catch (\Throwable) {
        }
    }

    /** Veces que se ha registrado una acción sobre una entidad en los últimos minutos. */
    /** Veces que esta IP ha hecho una acción en los últimos $minutes minutos (límites antispam). */
    public static function countRecentByIp(string $action, int $minutes): int
    {
        try {
            $stmt = Database::getConnection()->prepare("
                SELECT COUNT(*) FROM auditoria_seguridad
                 WHERE accion = :accion AND ip_address = :ip AND creado_en >= (NOW() - INTERVAL :mins MINUTE)
            ");
            $stmt->execute([':accion' => $action, ':ip' => self::clientIp(), ':mins' => $minutes]);
            return (int)$stmt->fetchColumn();
        } catch (\Throwable) {
            return 0;
        }
    }

    public static function countRecentAudit(string $action, string $entityId, int $minutes): int
    {
        $stmt = Database::getConnection()->prepare("
            SELECT COUNT(*) FROM auditoria_seguridad
             WHERE accion = :accion AND entidad_id = :eid AND creado_en >= (NOW() - INTERVAL :mins MINUTE)
        ");
        $stmt->execute([':accion' => $action, ':eid' => $entityId, ':mins' => $minutes]);
        return (int)$stmt->fetchColumn();
    }

    public static function audit(?int $userId, string $action, ?string $entity, ?string $entityId, string $detail): void
    {
        try {
            $pdo = Database::getConnection();
            $stmt = $pdo->prepare("
                INSERT INTO auditoria_seguridad (usuario_id, accion, entidad, entidad_id, detalle, ip_address)
                VALUES (:uid, :accion, :entidad, :eid, :detalle, :ip)
            ");
            $stmt->execute([
                ':uid'     => $userId,
                ':accion'  => substr($action, 0, 60),
                ':entidad' => $entity ? substr($entity, 0, 60) : null,
                ':eid'     => $entityId ? substr($entityId, 0, 40) : null,
                ':detalle' => substr(self::clean($detail), 0, 500),
                ':ip'      => self::clientIp(),
            ]);
        } catch (\Throwable) {
        }
    }
}
