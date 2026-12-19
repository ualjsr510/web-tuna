<?php
declare(strict_types=1);

namespace App\Core;

abstract class Controller
{
    private const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
    private const IMAGE_TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

    /**
     * Guarda la imagen enviada en $field dentro de prototipo/assets/$folder y devuelve su ruta web,
     * o '' si no se envió ninguna. El nombre y la extensión los pone el servidor según el contenido real.
     */
    protected function storeUploadedImage(string $field, string $folder, string $prefix): string
    {
        $file = $_FILES[$field] ?? null;
        if (!is_array($file) || $file['error'] === UPLOAD_ERR_NO_FILE) {
            return '';
        }
        if (in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)
            || (int)$file['size'] > self::IMAGE_MAX_BYTES) {
            $this->json(['success' => false, 'error' => 'La foto no puede superar los 5 MB.'], 422);
        }
        $info = $file['error'] === UPLOAD_ERR_OK && is_uploaded_file($file['tmp_name'])
            ? @getimagesize($file['tmp_name'])
            : false;
        $ext = self::IMAGE_TYPES[$info['mime'] ?? ''] ?? null;
        if ($ext === null) {
            $this->json(['success' => false, 'error' => 'La foto debe ser una imagen JPG, PNG o WebP.'], 422);
        }

        $dir = dirname(__DIR__, 2) . '/prototipo/assets/' . $folder;
        $name = $prefix . '_' . bin2hex(random_bytes(8)) . '.' . $ext;
        if ((!is_dir($dir) && !@mkdir($dir, 0775, true)) || !@move_uploaded_file($file['tmp_name'], "{$dir}/{$name}")) {
            $this->json(['success' => false, 'error' => 'No se pudo guardar la foto en el servidor.'], 500);
        }
        return "../assets/{$folder}/{$name}";
    }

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
        $u = $_SESSION['user'] ?? null;
        if (!is_array($u) || empty($u['id'])) {
            return null;
        }
        try {
            $fresh = (new \App\Models\UserModel())->findById((int)$u['id']);
            if (!$fresh) {
                unset($_SESSION['user']);
                return null;
            }
            $_SESSION['user'] = $fresh;
            return $fresh;
        } catch (\Throwable) {
            return $u;
        }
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
