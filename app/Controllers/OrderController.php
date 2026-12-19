<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Mailer;
use App\Core\Security;
use App\Core\InvoicePdf;
use App\Core\StripeClient;
use App\Core\Validator;
use App\Models\ContractModel;
use App\Models\OrderModel;
use App\Models\ProductModel;

class OrderController extends Controller
{
    public function list(): never
    {
        $user = $this->requireAuth();
        $filters = $this->getInput();
        if (($user['rol'] ?? '') !== 'admin') {
            $filters['userId'] = (int)$user['id'];
        }
        $this->json([
            'success' => true,
            'orders'  => (new OrderModel())->getAll($filters),
        ]);
    }

    public function checkout(): never
    {
        $this->json([
            'success' => false,
            'error'   => 'El pago directo sin pasarela está deshabilitado. Completa el pago a través de Stripe Checkout.',
        ], 400);
    }

    /**
     * Paso 4 -> Stripe Checkout: valida cesta, stock y fechas en servidor y crea una sesión real de pago en Stripe.
     */
    public function createStripeSession(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $user = $this->currentUser();
        if ($user && ($user['rol'] ?? '') === 'admin') {
            $this->json(['success' => false, 'error' => 'Las cuentas de administrador no pueden realizar pedidos en la tienda. Usa una cuenta de cliente.'], 403);
        }

        if (!StripeClient::isConfigured()) {
            $this->json([
                'success' => false,
                'error'   => 'La pasarela Stripe no está configurada todavía. Configura STRIPE_SECRET_KEY en el servidor o en app/Config/stripe.local.php.',
            ], 503);
        }

        $validated = $this->validateCheckoutInput($input, $user);

        try {
            $orderModel = new OrderModel();
            $quote = $orderModel->quoteCheckout($validated);
            if ($quote['total'] < 0.50) {
                $this->json(['success' => false, 'error' => 'El importe mínimo para procesar un pago con Stripe es de 0,50 €.'], 422);
            }

            $lineItems = [];
            foreach ($quote['lines'] as $line) {
                $productData = ['name' => $line['name']];
                if (!empty($line['description'])) {
                    $productData['description'] = $line['description'];
                }
                $lineItems[] = [
                    'price_data' => [
                        'currency'     => 'eur',
                        'unit_amount'  => (int)round($line['unit_price'] * 100),
                        'product_data' => $productData,
                    ],
                    'quantity' => (int)$line['qty'],
                ];
            }

            if ($quote['shipping'] > 0) {
                $lineItems[] = [
                    'price_data' => [
                        'currency'     => 'eur',
                        'unit_amount'  => (int)round($quote['shipping'] * 100),
                        'product_data' => [
                            'name'        => 'Gastos de envío a domicilio',
                            'description' => 'Envío estándar en península (gratis en pedidos superiores a 40 €)',
                        ],
                    ],
                    'quantity' => 1,
                ];
            }

            $baseUrl = $this->resolvePublicBaseUrl();
            $successUrl = $baseUrl . '/prototipo/visitante/ReciboPedido.html?stripe_session_id={CHECKOUT_SESSION_ID}';
            $cancelUrl  = $baseUrl . '/prototipo/visitante/ConfirmacionPedido.html?stripe_cancelled=1';

            $session = StripeClient::createCheckoutSession([
                'mode'           => 'payment',
                'locale'         => 'es',
                'customer_email' => $validated['cliente_email'],
                'line_items'     => $lineItems,
                'success_url'    => $successUrl,
                'cancel_url'     => $cancelUrl,
                'metadata'       => [
                    'app'          => 'tuna_derecho_almeria',
                    'cliente_mail' => $validated['cliente_email'],
                ],
            ]);

            if (empty($session['id']) || empty($session['url'])) {
                throw new \RuntimeException('Stripe no devolvió una URL de pago válida.');
            }

            if (!isset($_SESSION['stripe_pending_checkouts']) || !is_array($_SESSION['stripe_pending_checkouts'])) {
                $_SESSION['stripe_pending_checkouts'] = [];
            }
            // Mantener como máximo las últimas 5 sesiones pendientes en la sesión PHP
            if (count($_SESSION['stripe_pending_checkouts']) >= 5) {
                array_shift($_SESSION['stripe_pending_checkouts']);
            }
            $lockedPrices = [];
            foreach ($quote['lines'] as $lIdx => $qLine) {
                $lockedPrices[$lIdx] = (float)$qLine['unit_price'];
            }
            $validated['locked_prices'] = $lockedPrices;
            $validated['locked_shipping'] = (float)$quote['shipping'];

            $_SESSION['stripe_pending_checkouts'][$session['id']] = true;
            $orderModel->savePendingCheckout((string)$session['id'], [
                'payload'              => $validated,
                'expected_total_cents' => (int)round($quote['total'] * 100),
                'created_at'           => time(),
            ]);

            $this->json([
                'success'     => true,
                'sessionId'   => $session['id'],
                'checkoutUrl' => $session['url'],
                'mode'        => StripeClient::modeLabel(),
            ]);
        } catch (\Throwable $e) {
            $this->json(['success' => false, 'error' => Security::publicErrorMessage($e)], 422);
        }
    }

    /**
     * Paso 5 (vuelta desde Stripe Checkout): verifica con la API de Stripe que el pago está `paid`,
     * registra el pedido, factura y contrataciones en MySQL de forma idempotente y envía la factura por email.
     */
    public function confirmStripeSession(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $user = $this->currentUser();
        $sessionId = trim((string)($input['sessionId'] ?? ''));

        if ($sessionId === '') {
            $this->json(['success' => false, 'error' => 'Falta el identificador de la sesión de pago de Stripe.'], 422);
        }

        try {
            $session = StripeClient::retrieveCheckoutSession($sessionId);
            if (($session['payment_status'] ?? '') !== 'paid') {
                $this->json([
                    'success' => false,
                    'error'   => 'El pago todavía no consta como completado en Stripe (estado: ' . ($session['payment_status'] ?? 'desconocido') . ').',
                ], 402);
            }

            $pi = $session['payment_intent'] ?? null;
            $paymentIntentId = is_array($pi) ? (string)($pi['id'] ?? '') : (string)$pi;
            $paymentRef = $paymentIntentId !== '' ? $paymentIntentId : $sessionId;

            $orderModel = new OrderModel();
            $existing = $orderModel->findByPaymentReference($paymentRef);
            if ($existing) {
                $confirmedInSession = !empty($_SESSION['stripe_confirmed_sessions'][$sessionId])
                    || !empty($_SESSION['stripe_pending_checkouts'][$sessionId]);
                $isOwner = $confirmedInSession
                    || ($user && (($user['rol'] ?? '') === 'admin' || (int)($existing['userId'] ?? 0) === (int)$user['id']))
                    || (!$user && !empty($_SESSION['guest_last_order_code']) && $_SESSION['guest_last_order_code'] === ($existing['id'] ?? ''));
                if (!$isOwner) {
                    $this->json([
                        'success' => false,
                        'error'   => 'No tienes permiso para consultar el recibo de esta sesión de pago.',
                    ], 403);
                }
                $this->json([
                    'success'          => true,
                    'alreadyConfirmed' => true,
                    'order'            => $existing,
                    'products'         => (new ProductModel())->getAll(),
                ]);
            }

            $pending = $orderModel->findPendingCheckout($sessionId);
            if ($pending === null) {
                $this->json([
                    'success' => false,
                    'error'   => "El pago ({$paymentRef}) consta en Stripe, pero no encontramos los datos del pedido. Contacta con la Tuna indicando esta referencia.",
                ], 409);
            }
            [$createdOrder, $mailSent] = $this->registerPaidCheckout($orderModel, $session, $pending);
            unset($_SESSION['stripe_pending_checkouts'][$sessionId]);
            $_SESSION['stripe_confirmed_sessions'][$sessionId] = true;
            if (!$user && !empty($createdOrder['id'])) {
                $_SESSION['guest_last_order_code'] = $createdOrder['id'];
            }

            $response = [
                'success'  => true,
                'order'    => $createdOrder,
                'mailSent' => $mailSent,
                'products' => (new ProductModel())->getAll(),
            ];
            if (!empty($createdOrder['createdContracts'])) {
                $cm = new ContractModel();
                $response['bookedDates'] = $cm->getPublicBookedDates();
                if ($user) {
                    $response['contracts'] = $cm->getAll(['userId' => (int)$user['id']]);
                }
            }
            $this->json($response);
        } catch (\Throwable $e) {
            $this->json(['success' => false, 'error' => Security::publicErrorMessage($e)], 422);
        }
    }

    /**
     * Convierte un pago ya cobrado en Stripe en pedido, factura y contrataciones.
     * Si entretanto se agotó el stock o la fecha, devuelve el dinero automáticamente.
     */
    private function registerPaidCheckout(OrderModel $orderModel, array $session, array $pending): array
    {
        $sessionId = (string)$session['id'];
        $pi = $session['payment_intent'] ?? null;
        $paymentIntentId = is_array($pi) ? (string)($pi['id'] ?? '') : (string)$pi;
        $paymentRef = $paymentIntentId !== '' ? $paymentIntentId : $sessionId;
        if ((int)($session['amount_total'] ?? 0) !== (int)($pending['expected_total_cents'] ?? -1)) {
            throw new \RuntimeException('El importe cobrado en Stripe no coincide con el total calculado del pedido.');
        }

        // Extraer marca y últimos 4 dígitos reales del método pagado en Stripe
        $masked = 'Stripe Checkout';
        if (is_array($pi) && is_array($pi['payment_method'] ?? null)) {
            $pm = $pi['payment_method'];
            if (($pm['type'] ?? '') === 'card' && is_array($pm['card'] ?? null)) {
                $brand = ucfirst((string)($pm['card']['brand'] ?? 'Tarjeta'));
                $last4 = (string)($pm['card']['last4'] ?? '');
                $masked = $last4 !== '' ? "Stripe · {$brand} •••• {$last4}" : "Stripe · {$brand}";
            } elseif (!empty($pm['type'])) {
                $masked = 'Stripe · ' . ucfirst((string)$pm['type']);
            }
        }

        $payload = $pending['payload'];
        $payload['metodo_pago']     = 'Tarjeta';
        $payload['referencia_pago'] = $paymentRef;
        $payload['mascara_medio']   = mb_substr($masked, 0, 40);

        try {
            $createdOrder = $orderModel->createCheckoutTransaction($payload);
        } catch (\Throwable $txErr) {
            // Si el stock o la fecha se agotaron mientras el cliente pagaba en Stripe, reembolsar automáticamente
            if ($paymentIntentId !== '' && str_starts_with($paymentIntentId, 'pi_')) {
                try {
                    StripeClient::refundPaymentIntent($paymentIntentId);
                    $orderModel->deletePendingCheckout($sessionId);
                } catch (\Throwable $_) {
                }
            }
            throw new \RuntimeException(
                Security::publicErrorMessage($txErr) . ' Se ha ordenado la devolución íntegra e inmediata del importe en tu método de pago.'
            );
        }

        $orderModel->deletePendingCheckout($sessionId);
        $mailSent = $this->sendOrderConfirmationEmail($orderModel, $createdOrder, $payload['envio_destinatario'], $payload['cliente_email']);
        $this->notifyTunaNewOrder($createdOrder);
        return [$createdOrder, $mailSent];
    }

    /**
     * Recupera pedidos pagados cuyo cliente no volvió a la web (cerró la pestaña, perdió la sesión...).
     * Se llama al cargar el área de cliente y el panel.
     */
    public function recoverPaidCheckouts(?int $userId = null): void
    {
        $viewer = $this->currentUser();
        if (!$viewer || !StripeClient::isConfigured()) {
            return;
        }
        $orderModel = new OrderModel();
        $scope = ($viewer['rol'] ?? '') === 'admin' ? null : (int)$viewer['id'];
        foreach ($orderModel->takePendingCheckoutsToCheck($scope) as $sid) {
            try {
                $session = StripeClient::retrieveCheckoutSession((string)$sid);
                if (($session['status'] ?? '') === 'expired') {
                    $orderModel->deletePendingCheckout((string)$sid);
                    continue;
                }
                $pending = $orderModel->findPendingCheckout((string)$sid);
                if (($session['payment_status'] ?? '') === 'paid' && $pending) {
                    $this->registerPaidCheckout($orderModel, $session, $pending);
                }
            } catch (\Throwable $e) {
                error_log('Pago pendiente ' . $sid . ': ' . $e->getMessage());
            }
        }
    }

    private function validateCheckoutInput(array $input, ?array $user): array
    {
        $v = new Validator();
        $destinatario = $v->personName('destinatario', $input['destinatario'] ?? ($user ? ($user['nombre'] . ' ' . ($user['apellidos'] ?? '')) : ''), 'El nombre del destinatario', 2);
        $email        = $v->email('email', $input['email'] ?? ($user['email'] ?? ''));
        $telefono     = $v->phone('telefono', $input['telefono'] ?? ($user['telefono'] ?? ''), true);
        $modalidad    = ($input['modalidad'] ?? 'domicilio') === 'recogida' ? 'recogida' : 'domicilio';

        $items = is_array($input['items'] ?? null) ? $input['items'] : [];
        $hasPhysical = false;
        foreach ($items as $it) {
            $isContract = (($it['type'] ?? '') === 'contract') || !empty($it['contractData']);
            if ($isContract) {
                continue;
            }
            $opt = mb_strtolower((string)($it['size'] ?? ''), 'UTF-8');
            if (!str_contains($opt, 'digital') && !str_contains($opt, 'flac')) {
                $hasPhysical = true;
                break;
            }
        }

        if (!$hasPhysical) {
            $modalidad = 'recogida';
            $direccion = 'Servicio / Entrega sin envío postal';
            $cp        = '04120';
            $ciudad    = 'Almería';
        } elseif ($modalidad === 'recogida') {
            $direccion = 'Edificio CAE · Universidad de Almería (Recogida en local)';
            $cp        = '04120';
            $ciudad    = 'Almería';
        } else {
            $direccion = $v->requiredText('direccion', $input['direccion'] ?? ($user['direccion'] ?? ''), 'La dirección de envío', 5, 200);
            $cp        = $v->postalCode('cp', $input['cp'] ?? ($user['cp'] ?? ''));
            $ciudad    = $v->requiredText('ciudad', $input['ciudad'] ?? ($user['ciudad'] ?? ''), 'La ciudad de entrega', 2, 100);
        }

        $notas = Security::clean($input['notas'] ?? '');
        if (mb_strlen($notas) > 500) {
            $v->requiredText('notas', $notas, 'Las notas de entrega', 0, 500);
        }

        $v->privacyAccepted('privacidad', $input['privacidad'] ?? true);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $buyerFullName = $user ? trim(($user['nombre'] ?? '') . ' ' . ($user['apellidos'] ?? '')) : $destinatario;
        $buyerDni = !empty($user['dni']) ? (string)$user['dni'] : (!empty($input['dni']) ? strtoupper(trim((string)$input['dni'])) : '');
        $buyerFiscalDir = ($user && !empty($user['direccion']))
            ? trim((string)$user['direccion'])
            : ($hasPhysical && $modalidad === 'domicilio' ? sprintf('%s, %s %s', $direccion, $cp, $ciudad) : '');

        return [
            'usuario_id'         => $user ? (int)$user['id'] : null,
            'cliente_nombre'     => $buyerFullName ?: $destinatario,
            'cliente_dni'        => mb_substr($buyerDni, 0, 12),
            'cliente_email'      => $email,
            'cliente_telefono'   => $telefono,
            'fiscal_nombre'      => $buyerFullName ?: $destinatario,
            'fiscal_dni'         => mb_substr($buyerDni, 0, 12),
            'fiscal_direccion'   => $buyerFiscalDir,
            'envio_destinatario' => $destinatario,
            'envio_telefono'     => $telefono,
            'envio_direccion'    => $direccion,
            'envio_cp'           => $cp,
            'envio_ciudad'       => $ciudad,
            'envio_provincia'    => mb_substr(Security::clean($input['provincia'] ?? 'Almería') ?: 'Almería', 0, 80),
            'modalidad_entrega'  => $modalidad,
            'notas_entrega'      => mb_substr($notas, 0, 500),
            'metodo_pago'        => 'Tarjeta',
            'items'              => $items,
        ];
    }

    private function resolvePublicBaseUrl(): string
    {
        $configured = Mailer::baseUrl();
        if ($configured !== null && $configured !== '') {
            return rtrim($configured, '/');
        }
        $railwayDomain = trim((string)(getenv('RAILWAY_PUBLIC_DOMAIN') ?: ''));
        if ($railwayDomain !== '') {
            return 'https://' . rtrim($railwayDomain, '/');
        }
        $forwardedProto = strtolower(trim((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')));
        $https = ($forwardedProto === 'https') || (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
        $host = trim((string)($_SERVER['HTTP_HOST'] ?? 'localhost'));
        $root = preg_replace('#/prototipo/api\.php$#', '', (string)($_SERVER['SCRIPT_NAME'] ?? ''));
        return ($https ? 'https://' : 'http://') . $host . rtrim((string)$root, '/');
    }

    private function sendOrderConfirmationEmail(OrderModel $orderModel, array $createdOrder, string $destinatario, string $email): bool
    {
        $linesText = '';
        foreach (($createdOrder['items'] ?? []) as $it) {
            $sub = number_format((float)$it['price'] * (int)$it['qty'], 2, ',', '');
            $linesText .= "- {$it['qty']}x {$it['name']} ({$it['size']}) — {$sub} €\n";
        }
        $totalStr = number_format((float)($createdOrder['total'] ?? 0), 2, ',', '') . ' €';
        $orderBody = "Hola {$destinatario},\n\n"
            . "¡Gracias por tu pedido en la Tienda Oficial de la Tuna de la Facultad de Derecho de Almería!\n\n"
            . "Resumen del pedido:\n"
            . "- Código de pedido: {$createdOrder['id']}\n"
            . "- Estado: {$createdOrder['status']}\n"
            . "- Método de pago: {$createdOrder['paymentMethod']}\n"
            . "- Entrega: {$createdOrder['address']}\n\n"
            . "Artículos:\n{$linesText}\n"
            . "Total: {$totalStr}\n\n"
            . "Un saludo cordial,\nTuna de la Facultad de Derecho de Almería\nTel: 685 99 55 10";

        $attachments = [];
        $fullOrder = $orderModel->getByCode((string)$createdOrder['id']);
        if ($fullOrder) {
            $invoice = InvoicePdf::build($fullOrder);
            $attachments[] = ['name' => $invoice['filename'], 'mime' => 'application/pdf', 'data' => $invoice['bytes']];
            $orderBody .= "\n\nAdjuntamos la factura {$invoice['number']} en PDF.";
        }
        if (!empty($createdOrder['createdContracts'])) {
            $codes = array_map(fn($c) => $c['id'] ?? '', $createdOrder['createdContracts']);
            $orderBody .= "\n\nContrataciones registradas (" . implode(', ', array_filter($codes)) . "): la fecha ha quedado bloqueada en estado «Pendiente» hasta la confirmación oficial de la Tuna.";
        }
        return Mailer::send($email, "Confirmación de pedido {$createdOrder['id']} — Tuna de Derecho Almería", $orderBody, $attachments);
    }

    private function notifyTunaNewOrder(array $createdOrder): void
    {
        $linesText = '';
        foreach (($createdOrder['items'] ?? []) as $it) {
            $linesText .= "- {$it['qty']}x {$it['name']} ({$it['size']})\n";
        }
        $totalStr = number_format((float)($createdOrder['total'] ?? 0), 2, ',', '') . ' €';
        $body = "Nuevo pedido recibido en la web de la Tuna:\n\n"
            . "- Código: {$createdOrder['id']}\n"
            . "- Cliente: " . ($createdOrder['clientName'] ?? '') . "\n"
            . "- Email: " . ($createdOrder['clientEmail'] ?? '') . "\n"
            . "- Teléfono: " . ($createdOrder['clientPhone'] ?? '') . "\n"
            . "- Entrega: " . ($createdOrder['address'] ?? '') . "\n"
            . "- Notas: " . (($createdOrder['notes'] ?? '') ?: 'Ninguna') . "\n"
            . "- Total cobrado: {$totalStr}\n\n"
            . "Artículos:\n{$linesText}";
        Mailer::send('tunaderechoalmeria@hotmail.es', "[Tienda Tuna] Nuevo pedido {$createdOrder['id']} ({$totalStr})", $body);
    }

    public function updateStatus(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $code = Security::clean($input['id'] ?? '');
        $status = Security::clean($input['status'] ?? '');
        $allowed = ['Pendiente', 'En preparación', 'Enviado', 'Entregado', 'Devolución solicitada', 'Devuelto'];
        if ($code === '' || !in_array($status, $allowed, true)) {
            $this->json(['success' => false, 'error' => 'Estado o código de pedido no válido.'], 422);
        }

        try {
            $model = new OrderModel();
            $model->updateStatus($code, $status);
        } catch (\Throwable $e) {
            $this->json(['success' => false, 'error' => Security::publicErrorMessage($e)], 422);
        }
        $updated = $model->getByCode($code);
        if ($updated && !empty($updated['clientEmail'])) {
            $orderBody = "Hola {$updated['clientName']},\n\n"
                . "El estado de tu pedido {$code} en la Tienda Oficial de la Tuna de Derecho de Almería ha cambiado a: {$status}.\n\n"
                . "Gracias por tu confianza.\nTuna de la Facultad de Derecho de Almería";
            Mailer::send((string)$updated['clientEmail'], "Actualización de tu pedido {$code}: {$status}", $orderBody);
        }
        Security::audit((int)$admin['id'], 'ORDER_STATUS', 'pedidos', $code, "Pedido {$code} -> {$status}");
        $this->json([
            'success'  => true,
            'orders'   => $model->getAll(),
            'products' => (new ProductModel())->getAll(),
        ]);
    }

    public function updateAddress(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $user = $this->requireAuth();

        $v = new Validator();
        $code         = $v->requiredText('id', $input['id'] ?? '', 'El código del pedido', 4, 25);
        $destinatario = $v->personName('destinatario', $input['destinatario'] ?? '', 'El nombre del destinatario', 3, 120);
        $telefono     = array_key_exists('telefono', $input) && trim((string)$input['telefono']) !== ''
            ? $v->phone('telefono', $input['telefono'], true)
            : '';
        $direccion    = $v->requiredText('direccion', $input['direccion'] ?? '', 'La dirección de envío', 5, 200);
        $cp           = $v->postalCode('cp', $input['cp'] ?? '');
        $ciudad       = $v->requiredText('ciudad', $input['ciudad'] ?? '', 'La ciudad', 2, 100);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        try {
            $model = new OrderModel();
            $model->updateShippingAddress($code, ($user['rol'] ?? '') === 'admin' ? null : (int)$user['id'], [
                'direccion'    => $direccion,
                'cp'           => $cp,
                'ciudad'       => $ciudad,
                'destinatario' => $destinatario,
                'telefono'     => $telefono,
            ]);
            $this->json(['success' => true, 'order' => $model->getByCode($code)]);
        } catch (\Throwable $e) {
            $this->json(['success' => false, 'error' => Security::publicErrorMessage($e)], 422);
        }
    }

    public function requestReturn(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $user = $this->requireAuth();

        $code = Security::clean($input['id'] ?? '');
        $reason = Security::clean($input['reason'] ?? '');
        $comments = Security::clean($input['comments'] ?? '');
        $items = is_array($input['items'] ?? null) ? $input['items'] : [];

        if ($code === '' || $reason === '' || empty($items)) {
            $this->json(['success' => false, 'error' => 'Selecciona al menos un artículo y el motivo de la devolución.'], 422);
        }
        if (!in_array($reason, OrderModel::RETURN_REASONS, true)) {
            $this->json(['success' => false, 'error' => 'Elige uno de los motivos de la lista: ' . implode(', ', OrderModel::RETURN_REASONS) . '.', 'errors' => ['reason' => 'Motivo no válido.']], 422);
        }
        if (mb_strlen($comments) > 500) {
            $this->json(['success' => false, 'error' => 'Los comentarios no pueden superar los 500 caracteres.', 'errors' => ['comments' => 'Máximo 500 caracteres.']], 422);
        }

        try {
            $model = new OrderModel();
            $model->createReturnRequest($code, (int)$user['id'], $reason, $comments, $items);
            Security::audit((int)$user['id'], 'RETURN_REQUESTED', 'devoluciones', $code, "Solicitud de devolución en {$code}");
            $this->json(['success' => true, 'order' => $model->getByCode($code)]);
        } catch (\Throwable $e) {
            $this->json(['success' => false, 'error' => Security::publicErrorMessage($e)], 422);
        }
    }

    public function delete(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $code = Security::clean($input['id'] ?? '');
        $model = new OrderModel();
        if (!$model->deleteByCode($code)) {
            $this->json(['success' => false, 'error' => 'El pedido indicado no existe.'], 404);
        }
        Security::audit((int)$admin['id'], 'ORDER_CANCELLED', 'pedidos', $code, "Pedido cancelado/devuelto {$code}");
        $this->json(['success' => true, 'orders' => $model->getAll(), 'products' => (new ProductModel())->getAll()]);
    }

    public function exportXml(): never
    {
        $this->requireAdmin();
        $orders = (new OrderModel())->getAll($this->getInput());
        $dom = new \DOMDocument('1.0', 'UTF-8');
        $dom->formatOutput = true;
        $root = $dom->createElement('pedidosTienda');
        $root->setAttribute('generadoEn', date('c'));
        $dom->appendChild($root);

        foreach ($orders as $o) {
            $el = $dom->createElement('pedido');
            $el->setAttribute('codigo', (string)$o['id']);
            $el->setAttribute('estado', (string)$o['status']);
            $el->setAttribute('metodoPago', (string)$o['paymentMethod']);
            foreach (['cliente' => $o['clientName'], 'fecha' => $o['date'], 'total' => number_format($o['total'], 2, '.', ''), 'direccion' => $o['address']] as $k => $val) {
                $c = $dom->createElement($k);
                $c->appendChild($dom->createTextNode((string)$val));
                $el->appendChild($c);
            }
            $root->appendChild($el);
        }

        $this->xmlResponse((string)$dom->saveXML(), 'pedidos_tuna.xml');
    }

    public function downloadInvoicePdf(): never
    {
        Security::startSecureSession();
        $user = $this->currentUser();
        $code = Security::clean($_GET['id'] ?? '');
        $order = $this->findInvoiceOrder($code, $user);

        if (!$order) {
            $this->json(['success' => false, 'error' => 'Esta factura no existe o no tienes permiso para descargarla.'], 404);
        }

        $invoice = InvoicePdf::build($order);

        Security::sendSecurityHeaders();
        header('Content-Type: application/pdf');
        header('Content-Disposition: attachment; filename="' . $invoice['filename'] . '"');
        echo $invoice['bytes'];
        exit;
    }

    /**
     * Reenvía por correo la factura PDF de un pedido a su cliente (cliente propietario o administrador).
     */
    public function emailInvoice(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $user = $this->currentUser();
        $code = Security::clean($input['id'] ?? '');
        $order = $this->findInvoiceOrder($code, $user);
        if (!$order) {
            $this->json(['success' => false, 'error' => 'Esta factura no existe o no tienes permiso para enviarla.'], 404);
        }
        $to = trim((string)($order['clientEmail'] ?? ''));
        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
            $this->json(['success' => false, 'error' => 'El pedido no tiene un correo electrónico válido al que enviar la factura.'], 422);
        }

        $invoice = InvoicePdf::build($order);
        $body = "Hola {$order['clientName']},\n\n"
            . "Te enviamos adjunta la factura {$invoice['number']} correspondiente a tu pedido {$order['id']}.\n\n"
            . "Un saludo cordial,\nTuna de la Facultad de Derecho de Almería\nTel: 685 99 55 10";
        $sent = Mailer::send($to, "Factura {$invoice['number']} — Tuna de Derecho Almería", $body, [
            ['name' => $invoice['filename'], 'mime' => 'application/pdf', 'data' => $invoice['bytes']],
        ]);

        Security::audit($user ? (int)$user['id'] : null, 'INVOICE_EMAILED', 'facturas', $invoice['number'], "Factura {$invoice['number']} enviada a {$to}");
        $this->json([
            'success' => $sent,
            'error'   => $sent ? null : 'No se pudo enviar el correo con la factura.',
            'message' => "Factura {$invoice['number']} enviada a {$to}.",
        ], $sent ? 200 : 500);
    }

    /** Devuelve el pedido si quien lo pide puede ver su factura (su dueño, el invitado que lo acaba de pagar o un admin). */
    private function findInvoiceOrder(string $code, ?array $user): ?array
    {
        if ($code === '') {
            return null;
        }
        $order = (new OrderModel())->getByCode($code);
        if (!$order) {
            return null;
        }
        $isGuestOwner = !$user && !empty($_SESSION['guest_last_order_code']) && $_SESSION['guest_last_order_code'] === $code;
        $isAllowed = $isGuestOwner
            || ($user && (($user['rol'] ?? '') === 'admin' || (int)$order['userId'] === (int)$user['id']));
        return $isAllowed ? $order : null;
    }
}
