<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Security;
use App\Core\Validator;
use App\Models\UserModel;

class AuthController extends Controller
{
    public function login(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);

        $v = new Validator();
        $email = $v->email('email', $input['email'] ?? '');
        $password = trim((string)($input['password'] ?? ''));
        if ($password === '') {
            $v->addError('password', 'Introduce tu contraseña para iniciar sesión.');
        }

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        // Comprobar Rate Limiting (protección contra fuerza bruta en MySQL)
        $lock = Security::checkLoginLockout($email);
        if ($lock['locked']) {
            Security::audit(null, 'LOGIN_LOCKED', 'usuarios', null, "Cuenta bloqueada temporalmente por fuerza bruta: {$email}");
            $this->json([
                'success' => false,
                'error'   => "Demasiados intentos fallidos ({$lock['attempts']}). Por seguridad, espera {$lock['retryAfterSec']} segundos antes de volver a intentarlo.",
                'errors'  => ['email' => "Acceso bloqueado temporalmente ({$lock['retryAfterSec']} s restantes)."],
            ], 429);
        }

        $userModel = new UserModel();
        $user = $userModel->findByEmail($email);

        if (!$user || !Security::verifyPassword($password, (string)$user['password_hash'])) {
            Security::recordLoginAttempt($email, false);
            $newLock = Security::checkLoginLockout($email);
            $remainingTries = max(0, Security::MAX_LOGIN_ATTEMPTS - (int)$newLock['attempts']);
            Security::audit(null, 'LOGIN_FAILED', 'usuarios', null, "Credenciales inválidas para {$email}");

            $hint = $remainingTries > 0
                ? "Credenciales incorrectas. Verifica correo y contraseña (intentos restantes antes de bloqueo: {$remainingTries})."
                : "Se ha alcanzado el límite de intentos fallidos. Espera unos minutos.";

            $this->json([
                'success' => false,
                'error'   => $hint,
                'errors'  => ['password' => $hint],
            ], 401);
        }

        Security::recordLoginAttempt($email, true);
        session_regenerate_id(true); // Prevención de Session Fixation

        $userModel->touchLastAccess((int)$user['id']);
        $sessionUser = $userModel->findById((int)$user['id']);
        $_SESSION['user'] = $sessionUser;
        $_SESSION['last_activity'] = time();

        Security::audit((int)$user['id'], 'LOGIN_SUCCESS', 'usuarios', (string)$user['id'], "Inicio de sesión correcto ({$user['rol']})");

        $this->json([
            'success'   => true,
            'user'      => $sessionUser,
            'csrfToken' => Security::getCsrfToken(),
        ]);
    }

    public function register(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);

        $v = new Validator();
        $nombre    = $v->personName('nombre', $input['nombre'] ?? '', 'El nombre', 2);
        $apellidos = $v->personName('apellidos', $input['apellidos'] ?? '', 'Los apellidos', 2);
        $email     = $v->email('email', $input['email'] ?? '');
        $telefono  = $v->phone('telefono', $input['telefono'] ?? '', true);
        $password  = $v->strongPassword('password', $input['password'] ?? '', 6);
        $v->privacyAccepted('privacidad', $input['privacidad'] ?? false);

        if (isset($input['passwordConfirm']) && (string)$input['passwordConfirm'] !== $password) {
            $v->addError('passwordConfirm', 'Las contraseñas no coinciden. Escribe exactamente la misma clave en ambos campos.');
        }

        $userModel = new UserModel();
        if (!$v->hasErrors() && $userModel->findByEmail($email)) {
            $v->addError('email', 'Ya existe una cuenta registrada con este correo electrónico. Inicia sesión o usa otro correo.');
        }

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $created = $userModel->create([
            'email'     => $email,
            'password'  => $password,
            'nombre'    => $nombre,
            'apellidos' => $apellidos,
            'telefono'  => $telefono,
            'rol'       => 'cliente',
        ]);

        session_regenerate_id(true);
        $_SESSION['user'] = $created;
        $_SESSION['last_activity'] = time();

        Security::audit((int)$created['id'], 'USER_REGISTERED', 'usuarios', (string)$created['id'], "Alta de nuevo cliente: {$email}");

        $this->json([
            'success'   => true,
            'user'      => $created,
            'csrfToken' => Security::getCsrfToken(),
        ]);
    }

    public function logout(): never
    {
        Security::startSecureSession();
        $uid = $_SESSION['user']['id'] ?? null;
        if ($uid) {
            Security::audit((int)$uid, 'LOGOUT', 'usuarios', (string)$uid, 'Cierre de sesión de usuario');
        }
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'] ?? '', (bool)$p['secure'], (bool)$p['httponly']);
        }
        session_destroy();
        $this->json(['success' => true]);
    }

    public function updateProfile(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $current = $this->requireAuth();

        $v = new Validator();
        $nombre    = $v->personName('nombre', $input['nombre'] ?? '', 'El nombre', 2);
        $apellidos = $v->personName('apellidos', $input['apellidos'] ?? '', 'Los apellidos', 2);
        $email     = $v->email('email', $input['email'] ?? '');
        $telefono  = $v->phone('telefono', $input['telefono'] ?? '', false);
        $direccion = Security::clean($input['direccion'] ?? ($current['direccion'] ?? ''));
        $ciudad    = Security::clean($input['ciudad'] ?? ($current['ciudad'] ?? 'Almería'));
        $cp        = !empty($input['cp']) ? $v->postalCode('cp', $input['cp']) : ($current['cp'] ?? '04001');

        $userModel = new UserModel();
        $existing = $userModel->findByEmail($email);
        if ($existing && (int)$existing['id'] !== (int)$current['id']) {
            $v->addError('email', 'Ese correo electrónico ya pertenece a otro usuario registrado.');
        }

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $userModel->updateProfile((int)$current['id'], [
            'nombre'    => $nombre,
            'apellidos' => $apellidos,
            'email'     => $email,
            'telefono'  => $telefono,
            'direccion' => $direccion,
            'ciudad'    => $ciudad,
            'cp'        => $cp,
        ]);

        $updated = $userModel->findById((int)$current['id']);
        $_SESSION['user'] = $updated;
        Security::audit((int)$current['id'], 'PROFILE_UPDATED', 'usuarios', (string)$current['id'], 'Datos personales actualizados');

        $this->json(['success' => true, 'user' => $updated]);
    }

    public function changePassword(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $current = $this->requireAuth();

        $v = new Validator();
        $currentPwd = (string)($input['currentPassword'] ?? '');
        $newPwd     = $v->strongPassword('newPassword', $input['newPassword'] ?? '', 6);
        $confirmPwd = (string)($input['confirmPassword'] ?? '');

        $userModel = new UserModel();
        $storedHash = $userModel->getPasswordHashById((int)$current['id']);
        if (!$storedHash || !Security::verifyPassword($currentPwd, $storedHash)) {
            $v->addError('currentPassword', 'La contraseña actual no es correcta. Compruébala e inténtalo de nuevo.');
        }
        if ($newPwd !== $confirmPwd) {
            $v->addError('confirmPassword', 'La confirmación no coincide con la nueva contraseña.');
        }

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $userModel->updatePassword((int)$current['id'], $newPwd);
        Security::audit((int)$current['id'], 'PASSWORD_CHANGED', 'usuarios', (string)$current['id'], 'Contraseña actualizada con Bcrypt');

        $this->json(['success' => true, 'message' => 'Contraseña actualizada correctamente.']);
    }
}
