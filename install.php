<?php
declare(strict_types=1);

require_once __DIR__ . '/app/Core/Autoloader.php';

use App\Config\Database;
use App\Core\Security;

Security::startSecureSession();
Security::sendSecurityHeaders();

$message = '';
$error = '';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    if (!Security::verifyCsrf($_POST['_csrf'] ?? null)) {
        $error = 'Token anti-CSRF no válido.';
    } else {
        $action = $_POST['action'] ?? '';
        if ($action === 'save_config') {
            $cfg = [
                'host'   => trim((string)($_POST['host'] ?? '127.0.0.1')),
                'port'   => (int)($_POST['port'] ?? 3306),
                'dbname' => trim((string)($_POST['dbname'] ?? 'tuna')),
                'user'   => trim((string)($_POST['user'] ?? 'root')),
                'pass'   => (string)($_POST['pass'] ?? ''),
            ];
            $export = "<?php\nreturn " . var_export($cfg, true) . ";\n";
            file_put_contents(__DIR__ . '/app/Config/db.local.php', $export);
            $message = 'Configuración guardada en app/Config/db.local.php.';
        } elseif ($action === 'reinstall_db') {
            try {
                $pdo = Database::getConnection();
                $cfg = Database::getActiveConfig();
                $serverPdo = new \PDO(
                    sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $cfg['host'], $cfg['port']),
                    $cfg['user'],
                    $cfg['pass'],
                    [\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION]
                );
                Database::installSchemaFromSql($serverPdo);
                $message = 'Base de datos «tuna» reinstalada y poblada con éxito en MySQL.';
            } catch (\Throwable $e) {
                $error = 'Error al reinstalar esquema SQL: ' . $e->getMessage();
            }
        }
    }
}

$connected = false;
$tables = [];
$counts = [];
$activeCfg = [];

try {
    $pdo = Database::getConnection();
    $connected = true;
    $activeCfg = Database::getActiveConfig();
    $tables = $pdo->query("SHOW FULL TABLES")->fetchAll(\PDO::FETCH_NUM);
    foreach (['usuarios', 'productos', 'pedidos', 'pedido_lineas', 'pagos', 'facturas', 'contratos', 'miembros', 'certamenes', 'canciones', 'auditoria_seguridad'] as $tbl) {
        $counts[$tbl] = (int)$pdo->query("SELECT COUNT(*) FROM {$tbl}")->fetchColumn();
    }
} catch (\Throwable $e) {
    $error = $error ?: $e->getMessage();
}

$csrf = Security::getCsrfToken();
require __DIR__ . '/app/Views/install/status.php';
