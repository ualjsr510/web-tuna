<?php
declare(strict_types=1);

require_once __DIR__ . '/app/Core/Autoloader.php';

use App\Config\Database;
use App\Core\Security;

Security::startSecureSession();
Security::sendSecurityHeaders();

// Muestra tablas y puede reinstalar la base de datos: solo se atiende desde el propio equipo.
if (!Security::isLocalRequest()) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Acceso denegado: install.php solo está disponible desde el propio servidor (http://localhost).');
}

$message = '';
$error = '';

$allowedInspectTables = [
    'usuarios', 'pedidos', 'pedido_lineas', 'pagos', 'facturas',
    'productos', 'producto_opciones', 'contratos', 'miembros',
    'certamenes', 'canciones', 'solicitudes_ingreso',
    'consentimientos_cookies', 'intentos_login', 'auditoria_seguridad',
];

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
                Database::installSchemaFromSql($serverPdo, $cfg['dbname'] ?? 'tuna');
                Database::clearSchemaMarkers();
                $message = 'Base de datos «' . htmlspecialchars((string)($cfg['dbname'] ?? 'tuna')) . '» reinstalada y poblada con éxito en MySQL.';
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
$selectedTable = in_array($_GET['table'] ?? '', $allowedInspectTables, true) ? (string)$_GET['table'] : 'usuarios';
$liveRows = [];
$liveCols = [];

try {
    $pdo = Database::getConnection();
    $connected = true;
    $activeCfg = Database::getActiveConfig();
    $tables = $pdo->query("SHOW FULL TABLES")->fetchAll(\PDO::FETCH_NUM);
    foreach ($allowedInspectTables as $tbl) {
        $counts[$tbl] = (int)$pdo->query("SELECT COUNT(*) FROM {$tbl}")->fetchColumn();
    }

    // Inspector en vivo de la tabla seleccionada (últimos 25 registros)
    $orderCol = in_array($selectedTable, ['devolucion_lineas'], true) ? '1' : 'id DESC';
    $liveRows = $pdo->query("SELECT * FROM {$selectedTable} ORDER BY {$orderCol} LIMIT 25")->fetchAll(\PDO::FETCH_ASSOC);
    if (!empty($liveRows)) {
        $liveCols = array_keys($liveRows[0]);
    } else {
        $colInfo = $pdo->query("SHOW COLUMNS FROM {$selectedTable}")->fetchAll(\PDO::FETCH_ASSOC);
        $liveCols = array_column($colInfo, 'Field');
    }
} catch (\Throwable $e) {
    $error = $error ?: $e->getMessage();
}

$csrf = Security::getCsrfToken();
require __DIR__ . '/app/Views/install/status.php';
