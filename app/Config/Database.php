<?php
declare(strict_types=1);

namespace App\Config;

use PDO;
use PDOException;
use RuntimeException;

/**
 * Capa de configuración y conexión PDO a MySQL (XAMPP / MariaDB / MySQL 8).
 * Incluye autoinstalación automática de la BD `tuna` si aún no existe en XAMPP.
 */
class Database
{
    private static ?PDO $pdo = null;
    private static array $activeConfig = [];

    public static function getConnection(): PDO
    {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        $candidates = self::buildCandidateConfigs();
        $lastError = null;

        foreach ($candidates as $cfg) {
            try {
                $dsnWithDb = sprintf(
                    'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
                    $cfg['host'],
                    $cfg['port'],
                    $cfg['dbname']
                );
                self::$pdo = new PDO($dsnWithDb, $cfg['user'], $cfg['pass'], self::pdoOptions());
                self::$activeConfig = $cfg;
                // Asegurar que existen las tablas nuevas de la evaluación final
                self::ensureExtendedTables(self::$pdo);
                return self::$pdo;
            } catch (PDOException $e) {
                // Código 1049 = Base de datos 'tuna' aún no existe -> autoinstalar esquema automáticamente
                $isUnknownDb = (int)$e->getCode() === 1049
                    || (int)($e->errorInfo[1] ?? 0) === 1049
                    || str_contains($e->getMessage(), '[1049]')
                    || str_contains($e->getMessage(), 'Unknown database');

                if ($isUnknownDb) {
                    $dsnServer = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $cfg['host'], $cfg['port']);
                    $serverPdo = new PDO($dsnServer, $cfg['user'], $cfg['pass'], self::pdoOptions());
                    self::installSchemaFromSql($serverPdo);
                    self::$pdo = new PDO($dsnWithDb, $cfg['user'], $cfg['pass'], self::pdoOptions());
                    self::$activeConfig = $cfg;
                    return self::$pdo;
                }
                $lastError = $e;
            }
        }

        throw new RuntimeException(
            'No se pudo conectar a MySQL en XAMPP. Inicia el módulo MySQL en el Panel de Control de XAMPP '
            . 'o configura credenciales en app/Config/db.local.php. Detalle: '
            . ($lastError ? $lastError->getMessage() : 'Sin respuesta')
        );
    }

    public static function getActiveConfig(): array
    {
        return self::$activeConfig;
    }

    private static function pdoOptions(): array
    {
        return [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false, // Seguridad anti-SQLi estricta con sentencias preparadas reales
        ];
    }

    private static function buildCandidateConfigs(): array
    {
        $localFile = __DIR__ . '/db.local.php';
        if (is_file($localFile)) {
            $custom = require $localFile;
            if (is_array($custom)) {
                return [$custom];
            }
        }

        $envHost = getenv('TUNA_DB_HOST') ?: '127.0.0.1';
        $envPort = getenv('TUNA_DB_PORT');
        $envName = getenv('TUNA_DB_NAME') ?: 'tuna';
        $envUser = getenv('TUNA_DB_USER') ?: 'root';
        $envPass = getenv('TUNA_DB_PASS');

        if ($envPort !== false && $envPort !== '') {
            return [[
                'host'   => $envHost,
                'port'   => (int)$envPort,
                'dbname' => $envName,
                'user'   => $envUser,
                'pass'   => $envPass !== false ? $envPass : '',
            ]];
        }

        // Probar puerto estándar XAMPP (3306) y puerto alternativo XAMPP cuando coexiste MySQL80 (3307)
        return [
            ['host' => '127.0.0.1', 'port' => 3306, 'dbname' => $envName, 'user' => 'root', 'pass' => ''],
            ['host' => '127.0.0.1', 'port' => 3307, 'dbname' => $envName, 'user' => 'root', 'pass' => ''],
        ];
    }

    /**
     * Ejecuta el script SQL oficial compatible con XAMPP MariaDB y MySQL 8,
     * soportando bloques DELIMITER // para triggers y funciones.
     */
    public static function installSchemaFromSql(PDO $serverPdo): void
    {
        $sqlPath = dirname(__DIR__, 2) . '/database/mysql/tuna_xampp.sql';
        if (!is_file($sqlPath)) {
            throw new RuntimeException('No se encontró el fichero database/mysql/tuna_xampp.sql');
        }

        $raw = (string)file_get_contents($sqlPath);
        $lines = preg_split('/\R/', $raw) ?: [];
        $delimiter = ';';
        $buffer = '';

        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '--')) {
                continue;
            }
            if (preg_match('/^DELIMITER\s+(\S+)$/i', $trimmed, $m)) {
                $delimiter = $m[1];
                continue;
            }

            // Eliminar comentarios inline "-- ..." que estén fuera de literales de texto '...'
            $cleanLine = self::stripSqlLineComment($line);
            if (trim($cleanLine) === '') {
                continue;
            }

            $buffer .= $cleanLine . "\n";
            $rtrimmed = rtrim($buffer);
            if (str_ends_with($rtrimmed, $delimiter)) {
                $stmt = trim(substr($rtrimmed, 0, -strlen($delimiter)));
                $buffer = '';
                if ($stmt !== '') {
                    $serverPdo->exec($stmt);
                }
            }
        }
    }

    private static function stripSqlLineComment(string $line): string
    {
        $inQuote = false;
        $len = strlen($line);
        for ($i = 0; $i < $len; $i++) {
            $ch = $line[$i];
            if ($ch === "'" && ($i === 0 || $line[$i - 1] !== '\\')) {
                $inQuote = !$inQuote;
            } elseif (!$inQuote && $ch === '-' && ($i + 1 < $len) && $line[$i + 1] === '-') {
                return substr($line, 0, $i);
            }
        }
        return $line;
    }

    /**
     * Si el usuario ya tenía importada una versión previa de `tuna.sql`, crea de forma idempotente
     * las tablas adicionales de pagos, facturas, intentos_login, auditoría y cookies.
     */
    private static function ensureExtendedTables(PDO $pdo): void
    {
        static $checked = false;
        if ($checked) {
            return;
        }
        $checked = true;

        $check = $pdo->query("SHOW TABLES LIKE 'pagos'")->fetchColumn();
        if ($check) {
            return;
        }

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS pagos (
              id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
              pedido_id           INT UNSIGNED NOT NULL,
              metodo              ENUM('Tarjeta','Bizum','Transferencia') NOT NULL,
              importe             DECIMAL(10,2) NOT NULL,
              moneda              CHAR(3) NOT NULL DEFAULT 'EUR',
              referencia_pasarela VARCHAR(80) NOT NULL,
              mascara_medio       VARCHAR(40) NULL,
              estado              ENUM('Completado','Pendiente','Reembolsado') NOT NULL DEFAULT 'Completado',
              pagado_en           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uq_pago_ref (referencia_pasarela),
              KEY ix_pago_pedido (pedido_id),
              CONSTRAINT fk_pago_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE
            ) ENGINE=InnoDB;

            CREATE TABLE IF NOT EXISTS facturas (
              id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
              numero_factura   VARCHAR(25) NOT NULL,
              pedido_id        INT UNSIGNED NOT NULL,
              cliente_nombre   VARCHAR(200) NOT NULL,
              cliente_email    VARCHAR(255) NOT NULL,
              direccion_fiscal VARCHAR(300) NOT NULL,
              base_imponible   DECIMAL(10,2) NOT NULL,
              iva_porcentaje   DECIMAL(4,2) NOT NULL DEFAULT 21.00,
              iva_importe      DECIMAL(10,2) NOT NULL,
              gastos_envio     DECIMAL(10,2) NOT NULL DEFAULT 0.00,
              total            DECIMAL(10,2) NOT NULL,
              emitida_en       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uq_factura_num (numero_factura),
              UNIQUE KEY uq_factura_pedido (pedido_id),
              CONSTRAINT fk_factura_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE
            ) ENGINE=InnoDB;

            CREATE TABLE IF NOT EXISTS intentos_login (
              id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
              email      VARCHAR(255) NOT NULL,
              ip_address VARCHAR(45) NOT NULL,
              exitoso    BOOLEAN NOT NULL DEFAULT FALSE,
              creado_en  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              KEY ix_intentos_email_ip (email, ip_address, creado_en)
            ) ENGINE=InnoDB;

            CREATE TABLE IF NOT EXISTS auditoria_seguridad (
              id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
              usuario_id INT UNSIGNED NULL,
              accion     VARCHAR(60) NOT NULL,
              entidad    VARCHAR(60) NULL,
              entidad_id VARCHAR(40) NULL,
              detalle    VARCHAR(500) NOT NULL,
              ip_address VARCHAR(45) NULL,
              creado_en  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              KEY ix_auditoria_fecha (creado_en)
            ) ENGINE=InnoDB;

            CREATE TABLE IF NOT EXISTS consentimientos_cookies (
              id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
              session_token  VARCHAR(80) NOT NULL,
              usuario_id     INT UNSIGNED NULL,
              necesarias     BOOLEAN NOT NULL DEFAULT TRUE,
              preferencias   BOOLEAN NOT NULL DEFAULT FALSE,
              analiticas     BOOLEAN NOT NULL DEFAULT FALSE,
              idioma         VARCHAR(5) NOT NULL DEFAULT 'es',
              ip_hash        CHAR(64) NULL,
              actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              KEY ix_cookie_session (session_token)
            ) ENGINE=InnoDB;
        ");
    }
}
