<?php
declare(strict_types=1);

require_once __DIR__ . '/app/Core/Autoloader.php';

\App\Core\Security::startSecureSession();
\App\Core\Security::sendSecurityHeaders();

// Redirigir limpiamente al portal principal bajo XAMPP
header('Location: prototipo/visitante/index.html');
exit;
