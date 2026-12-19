<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Mailer;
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
        $password = (string)($input['password'] ?? '');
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
            $anyStatus = !$user ? $userModel->findByEmailAnyStatus($email) : null;
            if ($anyStatus && empty($anyStatus['activo'])) {
                $this->json([
                    'success' => false,
                    'error'   => 'Esta cuenta de cliente fue dada de baja. Contacta con la Tuna si necesitas reactivarla.',
                    'errors'  => ['email' => 'Cuenta dada de baja.'],
                ], 403);
            }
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
        // Prevención de Session Fixation: ID nuevo con los datos del usuario. El ID antiguo no se borra
        // al instante porque una petición AJAX simultánea con la cookie vieja crearía una sesión vacía
        // y su cookie sustituiría a la buena (el usuario acabaría desconectado). El ID antiguo no
        // contiene al usuario, así que no sirve para suplantarlo.
        session_regenerate_id(false);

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
        $nombre    = $v->personName('nombre', $input['nombre'] ?? '', 'El nombre', 2, 80);
        $apellidos = $v->personName('apellidos', $input['apellidos'] ?? '', 'Los apellidos', 2, 120);
        $dni       = $v->dni('dni', $input['dni'] ?? '', true);
        $fechaNac  = $v->birthDate('fecha_nacimiento', $input['fecha_nacimiento'] ?? '', true);
        $direccion = $v->requiredText('direccion', $input['direccion'] ?? '', 'La dirección fiscal', 5, 200);
        $email     = $v->email('email', $input['email'] ?? '');
        $telefono  = $v->phone('telefono', $input['telefono'] ?? '', true);
        $password  = $v->strongPassword('password', $input['password'] ?? '', 6);
        $v->privacyAccepted('privacidad', $input['privacidad'] ?? false);

        if (isset($input['passwordConfirm']) && (string)$input['passwordConfirm'] !== $password) {
            $v->addError('passwordConfirm', 'Las contraseñas no coinciden. Escribe exactamente la misma clave en ambos campos.');
        }

        $userModel = new UserModel();
        if (!$v->hasErrors()) {
            $existingAny = $userModel->findByEmailAnyStatus($email);
            if ($existingAny) {
                $msg = !empty($existingAny['activo'])
                    ? 'Ya existe una cuenta registrada con este correo electrónico. Inicia sesión o usa otro correo.'
                    : 'Este correo pertenece a una cuenta dada de baja. Contacta con la Tuna para reactivarla o utiliza otro correo.';
                $v->addError('email', $msg);
            }
        }

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $created = $userModel->create([
            'email'            => $email,
            'password'         => $password,
            'nombre'           => $nombre,
            'apellidos'        => $apellidos,
            'dni'              => $dni,
            'fecha_nacimiento' => $fechaNac,
            'direccion'        => $direccion,
            'telefono'         => $telefono,
            'rol'              => 'cliente',
        ]);

        // Prevención de Session Fixation: ID nuevo con los datos del usuario. El ID antiguo no se borra
        // al instante porque una petición AJAX simultánea con la cookie vieja crearía una sesión vacía
        // y su cookie sustituiría a la buena (el usuario acabaría desconectado). El ID antiguo no
        // contiene al usuario, así que no sirve para suplantarlo.
        session_regenerate_id(false);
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
        // Solo por POST: así otra web no puede cerrar la sesión con un simple enlace o <img>
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
            $this->json(['success' => false, 'error' => 'Método HTTP no permitido. Usa POST.'], 405);
        }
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
        $nombre    = $v->personName('nombre', $input['nombre'] ?? '', 'El nombre', 2, 80);
        $apellidos = $v->personName('apellidos', $input['apellidos'] ?? '', 'Los apellidos', 2, 120);
        $email     = $v->email('email', $input['email'] ?? '');
        $telefono  = $v->phone('telefono', $input['telefono'] ?? '', false);
        $direccion = array_key_exists('direccion', $input)
            ? (trim((string)$input['direccion']) !== '' ? $v->requiredText('direccion', $input['direccion'], 'La dirección', 5, 200) : '')
            : ($current['direccion'] ?? '');
        $ciudad    = array_key_exists('ciudad', $input)
            ? mb_substr(Security::clean($input['ciudad']), 0, 100)
            : ($current['ciudad'] ?? 'Almería');
        $cp        = !empty($input['cp']) ? $v->postalCode('cp', $input['cp']) : ($current['cp'] ?? '04001');
        $dni       = array_key_exists('dni', $input) ? $v->dni('dni', $input['dni'], false) : ($current['dni'] ?? '');
        $fechaNac  = array_key_exists('fecha_nacimiento', $input) ? $v->birthDate('fecha_nacimiento', $input['fecha_nacimiento'], false) : ($current['fechaNacimiento'] ?? '');

        $userModel = new UserModel();
        $existing = $userModel->findByEmailAnyStatus($email);
        if ($existing && (int)$existing['id'] !== (int)$current['id']) {
            $v->addError('email', 'Ese correo electrónico ya pertenece a otro usuario registrado.');
        }

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $userModel->updateProfile((int)$current['id'], [
            'nombre'           => $nombre,
            'apellidos'        => $apellidos,
            'dni'              => $dni,
            'fecha_nacimiento' => $fechaNac,
            'email'            => $email,
            'telefono'         => $telefono,
            'direccion'        => $direccion,
            'ciudad'           => $ciudad,
            'cp'               => $cp,
        ]);

        $updated = $userModel->findById((int)$current['id']);
        $_SESSION['user'] = $updated;
        Security::audit((int)$current['id'], 'PROFILE_UPDATED', 'usuarios', (string)$current['id'], 'Datos personales actualizados');

        $this->json(['success' => true, 'user' => $updated]);
    }

    private const RESET_TTL_SECONDS = 3600;
    private const RESET_MAX_PER_WINDOW = 3;

    /** Firma del enlace: depende del hash actual, así que deja de valer al cambiar la contraseña. */
    private function resetSignature(int $userId, int $expires, string $passwordHash): string
    {
        return hash_hmac('sha256', "reset|{$userId}|{$expires}", $passwordHash);
    }

    public function requestPasswordReset(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);

        $v = new Validator();
        $email = $v->email('email', $input['email'] ?? '');
        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $user = (new UserModel())->findByEmail($email);
        if ($user && Security::countRecentAudit('PASSWORD_RESET_REQUEST', (string)$user['id'], 15) < self::RESET_MAX_PER_WINDOW) {
            $id = (int)$user['id'];
            $expires = time() + self::RESET_TTL_SECONDS;
            $token = $id . '.' . $expires . '.' . $this->resetSignature($id, $expires, (string)$user['password_hash']);
            $base = Mailer::baseUrl();
            Security::audit($id, 'PASSWORD_RESET_REQUEST', 'usuarios', (string)$id, 'Solicitud de recuperación de contraseña');
            if ($base !== null) {
                Mailer::send(
                    (string)$user['email'],
                    'Recupera tu contraseña · Tuna de Derecho de Almería',
                    "Hola, {$user['nombre']}:\n\n"
                    . "Hemos recibido una solicitud para cambiar tu contraseña. Abre este enlace para elegir una nueva:\n\n"
                    . "{$base}/prototipo/visitante/RecuperarContrasena.html#token={$token}\n\n"
                    . "El enlace caduca en una hora y solo se puede usar una vez. Si no lo has pedido tú, ignora este correo.\n"
                );
            } else {
                error_log('Recuperar contraseña: define TUNA_BASE_URL con la dirección pública de la web.');
            }
        }

        // La respuesta es la misma exista o no la cuenta, para no revelar qué correos están registrados
        $this->json(['success' => true, 'message' => 'Si el correo está registrado, recibirás un enlace para cambiar la contraseña.']);
    }

    public function resetPassword(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);

        $v = new Validator();
        $newPwd = $v->strongPassword('newPassword', $input['newPassword'] ?? '', 6);
        if ($newPwd !== (string)($input['confirmPassword'] ?? '')) {
            $v->addError('confirmPassword', 'La confirmación no coincide con la nueva contraseña.');
        }
        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $userModel = new UserModel();
        $valid = preg_match('/^(\d{1,10})\.(\d{10})\.([a-f0-9]{64})$/', (string)($input['token'] ?? ''), $m) === 1
            && (int)$m[2] >= time();
        $hash = $valid ? $userModel->getPasswordHashById((int)$m[1]) : null;
        if (!$hash || !hash_equals($this->resetSignature((int)$m[1], (int)$m[2], $hash), $m[3])) {
            $this->json(['success' => false, 'error' => 'El enlace no es válido o ha caducado. Solicita uno nuevo.'], 422);
        }

        $userModel->updatePassword((int)$m[1], $newPwd);
        $resetUser = $userModel->findById((int)$m[1]);
        if ($resetUser && !empty($resetUser['email'])) {
            Security::recordLoginAttempt((string)$resetUser['email'], true);
        }
        Security::audit((int)$m[1], 'PASSWORD_RESET', 'usuarios', $m[1], 'Contraseña restablecida con enlace de recuperación');
        $this->json(['success' => true, 'message' => 'Contraseña cambiada. Ya puedes iniciar sesión.']);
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

    /**
     * Validación AJAX en segundo plano (sin pulsar el botón de envío).
     * Comprueba formato con Validator PHP y disponibilidad real en MySQL.
     */
    /**
     * Baja de un cliente desde el panel de administración (borrado lógico: activo = 0).
     * Sus pedidos y contratos se conservan por obligación fiscal, pero ya no puede iniciar sesión.
     */
    public function deactivateClient(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $v = new Validator();
        $id = $v->intRange('id', $input['id'] ?? 0, 'El identificador del cliente', 1, 9999999);
        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $userModel = new UserModel();
        $client = $userModel->findById($id);
        if (!$client || ($client['rol'] ?? '') !== 'cliente') {
            $this->json(['success' => false, 'error' => 'El cliente no existe o ya estaba dado de baja.'], 404);
        }

        $userModel->softDeleteClient($id);
        Security::audit((int)$admin['id'], 'CLIENT_DEACTIVATED', 'usuarios', (string)$id, "Baja del cliente {$client['email']}");
        $this->json(['success' => true, 'users' => $userModel->getAllForClientSync()]);
    }

    public function validateField(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);

        $field   = strtolower(trim((string)($input['field'] ?? '')));
        $value   = (string)($input['value'] ?? '');
        $context = strtolower(trim((string)($input['context'] ?? 'generic')));

        $v = new Validator();
        $okMessage = 'Correcto';

        switch ($field) {
            case 'email':
                $email = $v->email('email', $value);
                if (!$v->hasErrors() && in_array($context, ['register', 'profile'], true)) {
                    $existing = (new UserModel())->findByEmailAnyStatus($email);
                    $me = $this->currentUser();
                    if ($existing && (!$me || (int)$existing['id'] !== (int)$me['id'])) {
                        $msg = !empty($existing['activo'])
                            ? 'Ya existe una cuenta registrada con este correo electrónico.'
                            : 'Este correo pertenece a una cuenta dada de baja. Utiliza otro correo o contacta con la Tuna.';
                        $v->addError('email', $msg);
                    } else {
                        $okMessage = 'Correo disponible';
                    }
                }
                break;

            case 'nombre':
                $v->personName('nombre', $value, 'El nombre', 2, 80);
                break;

            case 'apellidos':
                $v->personName('apellidos', $value, 'Los apellidos', 2, 120);
                break;

            case 'direccion':
                $v->requiredText('direccion', $value, 'La dirección', 5, 200);
                break;

            case 'telefono':
                $required = in_array($context, ['register', 'contract', 'shipping'], true);
                $v->phone('telefono', $value, $required);
                break;

            case 'password':
                $v->strongPassword('password', $value, 6);
                $okMessage = 'Contraseña válida';
                break;

            case 'cp':
                $v->postalCode('cp', $value);
                $okMessage = 'Código postal válido';
                break;

            case 'fecha':
                $v->dateFormat('fecha', $value, 'La fecha del evento', $context === 'contract', null, $context === 'contract' ? '+2 years' : null);
                if (!$v->hasErrors() && $context === 'contract' && (new \App\Models\ContractModel())->isDateBooked($value)) {
                    $v->addError('fecha', 'Esa fecha ya está reservada o tiene una actuación programada. Elige otro día libre en el calendario.');
                } else {
                    $okMessage = 'Fecha disponible';
                }
                break;

            case 'dni':
                $v->dni('dni', $value, $context === 'register');
                $okMessage = 'DNI/NIE válido';
                break;

            case 'fecha_nacimiento':
                $v->birthDate('fecha_nacimiento', $value, $context === 'register');
                $okMessage = 'Fecha válida';
                break;

            case 'direccion':
                $v->requiredText('direccion', $value, 'La dirección fiscal', 5, 250);
                $okMessage = 'Dirección válida';
                break;

            default:
                $this->json(['success' => true, 'valid' => true, 'message' => '']);
        }

        if ($v->hasErrors()) {
            $this->json([
                'success' => true,
                'valid'   => false,
                'error'   => $v->firstError(),
            ]);
        }

        $this->json([
            'success' => true,
            'valid'   => true,
            'message' => $okMessage,
        ]);
    }
}
