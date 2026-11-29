<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Security;
use App\Models\PrivacyModel;

class PrivacyController extends Controller
{
    public function saveConsent(): never
    {
        Security::startSecureSession();
        $input = $this->getInput();
        $user = $this->currentUser();

        $lang = in_array($input['lang'] ?? 'es', ['es', 'en', 'fr'], true) ? (string)$input['lang'] : 'es';
        $saved = (new PrivacyModel())->saveConsent(
            session_id() ?: bin2hex(random_bytes(8)),
            $user ? (int)$user['id'] : null,
            [
                'preferences' => !empty($input['preferences']),
                'analytics'   => !empty($input['analytics']),
                'lang'        => $lang,
            ]
        );

        // Emitir Cookies HTTP reales desde PHP (365 días, SameSite=Lax)
        $cookieOpts = [
            'expires'  => time() + 365 * 86400,
            'path'     => '/',
            'secure'   => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
            'httponly' => false, // accesible para sincronizar interfaz de preferencias
            'samesite' => 'Lax',
        ];
        setcookie('tuna_cookie_consent', (string)json_encode($saved, JSON_UNESCAPED_UNICODE), $cookieOpts);
        setcookie('tuna_lang', $lang, $cookieOpts);
        $_SESSION['lang'] = $lang;

        $this->json(['success' => true, 'consent' => $saved]);
    }

    public function setLang(): never
    {
        Security::startSecureSession();
        $input = $this->getInput();
        $lang = in_array($input['lang'] ?? 'es', ['es', 'en', 'fr'], true) ? (string)$input['lang'] : 'es';

        setcookie('tuna_lang', $lang, [
            'expires'  => time() + 365 * 86400,
            'path'     => '/',
            'secure'   => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
            'httponly' => false,
            'samesite' => 'Lax',
        ]);
        $_SESSION['lang'] = $lang;

        $this->json(['success' => true, 'lang' => $lang]);
    }

    public function auditLogs(): never
    {
        $this->requireAdmin();
        $this->json([
            'success' => true,
            'logs'    => (new PrivacyModel())->getRecentAuditLogs(30),
        ]);
    }

    public function policy(): never
    {
        $this->render('privacy/policy.php', [
            'titulo' => 'Política de Privacidad y Cookies · Tuna de Derecho UAL',
        ]);
    }
}
