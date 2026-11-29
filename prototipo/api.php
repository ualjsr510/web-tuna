<?php
declare(strict_types=1);

/**
 * Front Controller MVC del Portal de la Tuna de Derecho de Almería (XAMPP + PHP + MySQL).
 * Punto de entrada unificado para vistas, sincronización de estado y peticiones AJAX (JSON / XML).
 */
require_once dirname(__DIR__) . '/app/Core/Autoloader.php';

\App\Core\Router::dispatch();
