<?php
declare(strict_types=1);

namespace App\Core;

abstract class Controller
{
    protected function getInput(): array
    {
        $contentType = $_SERVER['CONTENT_TYPE'] ?? '';
        if (str_contains($contentType, 'application/json')) {
            $raw = (string)file_get_contents('php://input');
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                return array_merge($_GET, $decoded);
            }
        }
        return array_merge($_GET, $_POST);
    }

    protected function json(array $payload, int $status = 200): never
    {
        Security::sendSecurityHeaders();
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    protected function xmlResponse(string $xmlContent, string $downloadName = ''): never
    {
        Security::sendSecurityHeaders();
        header('Content-Type: application/xml; charset=utf-8');
        if ($downloadName !== '') {
            header('Content-Disposition: attachment; filename="' . basename($downloadName) . '"');
        }
        echo $xmlContent;
        exit;
    }

    protected function render(string $viewRelPath, array $data = []): never
    {
        Security::sendSecurityHeaders();
        header('Content-Type: text/html; charset=utf-8');
        extract($data, EXTR_SKIP);
        $fullPath = dirname(__DIR__) . '/Views/' . ltrim($viewRelPath, '/');
        if (!is_file($fullPath)) {
            http_response_code(404);
            echo 'Vista no encontrada.';
            exit;
        }
        require $fullPath;
        exit;
    }

    protected function currentUser(): ?array
    {
        Security::startSecureSession();
        return $_SESSION['user'] ?? null;
    }

    protected function requireAuth(): array
    {
        $user = $this->currentUser();
        if (!$user) {
            $this->json([
                'success' => false,
                'error'   => 'Debes iniciar sesión para realizar esta operación.',
                'code'    => 'UNAUTHENTICATED',
            ], 401);
        }
        return $user;
    }

    protected function requireAdmin(): array
    {
        $user = $this->requireAuth();
        if (($user['rol'] ?? '') !== 'admin') {
            Security::audit((int)$user['id'], 'ACCESS_DENIED', 'admin', null, 'Intento de operación admin por rol cliente');
            $this->json([
                'success' => false,
                'error'   => 'Acceso denegado: se requieren privilegios de Administrador.',
                'code'    => 'FORBIDDEN',
            ], 403);
        }
        return $user;
    }

    protected function requirePostAndCsrf(array $input): void
    {
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
            $this->json(['success' => false, 'error' => 'Método HTTP no permitido. Usa POST.'], 405);
        }
        $token = $input['_csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null);
        if (!Security::verifyCsrf(is_string($token) ? $token : null)) {
            $this->json([
                'success' => false,
                'error'   => 'Token de seguridad anti-CSRF no válido o caducado. Recarga la página e inténtalo de nuevo.',
                'code'    => 'CSRF_INVALID',
            ], 403);
        }
    }
}
