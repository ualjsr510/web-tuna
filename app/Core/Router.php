<?php
declare(strict_types=1);

namespace App\Core;

use App\Controllers\AuthController;
use App\Controllers\BootstrapController;
use App\Controllers\ContestController;
use App\Controllers\ContractController;
use App\Controllers\HomeController;
use App\Controllers\MemberController;
use App\Controllers\OrderController;
use App\Controllers\PrivacyController;
use App\Controllers\ProductController;
use App\Controllers\SongController;

class Router
{
    private const CONTROLLERS = [
        'bootstrap' => BootstrapController::class,
        'auth'      => AuthController::class,
        'product'   => ProductController::class,
        'member'    => MemberController::class,
        'contest'   => ContestController::class,
        'contract'  => ContractController::class,
        'order'     => OrderController::class,
        'song'      => SongController::class,
        'privacy'   => PrivacyController::class,
        'home'      => HomeController::class,
    ];

    public static function dispatch(): never
    {
        Security::startSecureSession();

        $ctrlKey = strtolower(trim((string)($_GET['controller'] ?? 'bootstrap')));
        $action  = trim((string)($_GET['action'] ?? 'jsonState'));

        if (!isset(self::CONTROLLERS[$ctrlKey])) {
            Security::sendSecurityHeaders();
            http_response_code(404);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['success' => false, 'error' => "Controlador MVC '{$ctrlKey}' no encontrado."]);
            exit;
        }

        $class = self::CONTROLLERS[$ctrlKey];
        $instance = new $class();

        $isPublicAction = false;
        if (method_exists($instance, $action) && !method_exists(Controller::class, $action)) {
            $ref = new \ReflectionMethod($instance, $action);
            $isPublicAction = $ref->isPublic() && !$ref->isStatic() && !$ref->isConstructor();
        }
        if (!$isPublicAction) {
            Security::sendSecurityHeaders();
            http_response_code(404);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['success' => false, 'error' => "Acción '{$action}' no disponible en {$ctrlKey}."]);
            exit;
        }

        try {
            $instance->{$action}();
            exit;
        } catch (\InvalidArgumentException $e) {
            // Dato de entrada no válido detectado en un modelo: error orientativo, no fallo del servidor
            Security::sendSecurityHeaders();
            http_response_code(422);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['success' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
            exit;
        } catch (\Throwable $e) {
            Security::sendSecurityHeaders();
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'success' => false,
                'error'   => Security::publicErrorMessage($e),
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }
}
