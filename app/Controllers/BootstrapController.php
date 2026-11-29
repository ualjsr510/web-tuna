<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Security;
use App\Models\ContractModel;
use App\Models\ContestModel;
use App\Models\MemberModel;
use App\Models\OrderModel;
use App\Models\PrivacyModel;
use App\Models\ProductModel;
use App\Models\SongModel;
use App\Models\UserModel;

class BootstrapController extends Controller
{
    private function buildStatePayload(): array
    {
        Security::startSecureSession();
        $user = $this->currentUser();
        $sessionExpired = !empty($_SESSION['session_expired']);
        unset($_SESSION['session_expired']);

        $products = (new ProductModel())->getAll();
        $members  = (new MemberModel())->getAll();
        $contests = (new ContestModel())->getAll();
        $songs    = (new SongModel())->getAll();

        $users = [];
        $contracts = [];
        $orders = [];
        $auditLogs = [];

        if ($user) {
            if (($user['rol'] ?? '') === 'admin') {
                $users     = (new UserModel())->getAllForClientSync();
                $contracts = (new ContractModel())->getAll();
                $orders    = (new OrderModel())->getAll();
                $auditLogs = (new PrivacyModel())->getRecentAuditLogs(20);
            } else {
                $fullMe    = (new UserModel())->findById((int)$user['id']);
                $users     = $fullMe ? [$fullMe] : [$user];
                $contracts = (new ContractModel())->getAll(['userId' => (int)$user['id']]);
                $orders    = (new OrderModel())->getAll(['userId' => (int)$user['id']]);
            }
        }

        // Incluir último pedido o contrato de sesión para invitados (ReciboPedido.html)
        if (!$user && !empty($_SESSION['guest_last_order_code'])) {
            $guestOrder = (new OrderModel())->getByCode((string)$_SESSION['guest_last_order_code']);
            if ($guestOrder) {
                $orders = [$guestOrder];
            }
        }

        $cookieConsent = null;
        if (!empty($_COOKIE['tuna_cookie_consent'])) {
            $decoded = json_decode((string)$_COOKIE['tuna_cookie_consent'], true);
            if (is_array($decoded)) {
                $cookieConsent = $decoded;
            }
        }

        $lang = $_COOKIE['tuna_lang'] ?? ($_SESSION['lang'] ?? 'es');
        if (!in_array($lang, ['es', 'en', 'fr'], true)) {
            $lang = 'es';
        }

        return [
            'connectedMysql' => true,
            'csrfToken'      => Security::getCsrfToken(),
            'sessionExpired' => $sessionExpired,
            'lang'           => $lang,
            'cookieConsent'  => $cookieConsent,
            'currentUser'    => $user,
            'users'          => $users,
            'products'       => $products,
            'members'        => $members,
            'contests'       => $contests,
            'songs'          => $songs,
            'contracts'      => $contracts,
            'orders'         => $orders,
            'auditLogs'      => $auditLogs,
        ];
    }

    public function state(): never
    {
        Security::sendSecurityHeaders();
        header('Content-Type: application/javascript; charset=utf-8');
        header('Cache-Control: no-store, no-cache, must-revalidate');

        try {
            $state = $this->buildStatePayload();
        } catch (\Throwable $e) {
            $state = [
                'connectedMysql' => false,
                'dbError'        => $e->getMessage(),
                'csrfToken'      => Security::getCsrfToken(),
                'lang'           => $_COOKIE['tuna_lang'] ?? 'es',
                'currentUser'    => null,
            ];
        }

        echo 'window.__TUNA_SERVER_STATE__ = ' . json_encode($state, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . ";\n";
        exit;
    }

    public function jsonState(): never
    {
        try {
            $this->json(['success' => true, 'state' => $this->buildStatePayload()]);
        } catch (\Throwable $e) {
            $this->json(['success' => false, 'error' => $e->getMessage()], 500);
        }
    }
}
