<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Mailer;
use App\Core\Security;
use App\Core\InvoicePdf;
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
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $user = $this->currentUser();
        if ($user && ($user['rol'] ?? '') === 'admin') {
            $this->json(['success' => false, 'error' => 'Las cuentas de administrador no pueden realizar pedidos en la tienda. Usa una cuenta de cliente.'], 403);
        }

        // Antispam: el pago es simulado, así que sin límite un bot podría agotar el stock con pedidos falsos
        if (!$user && Security::countRecentByIp('CHECKOUT_COMPLETED', 24 * 60) >= 10) {
            $this->json(['success' => false, 'error' => 'Se han realizado demasiados pedidos sin cuenta desde tu conexión hoy. Inicia sesión o inténtalo mañana.'], 429);
        }

        $v = new Validator();
        $destinatario = $v->personName('destinatario', $input['destinatario'] ?? ($user ? ($user['nombre'] . ' ' . ($user['apellidos'] ?? '')) : ''), 'El nombre del destinatario', 2);
        $email        = $v->email('email', $input['email'] ?? ($user['email'] ?? ''));
        $telefono     = $v->phone('telefono', $input['telefono'] ?? ($user['telefono'] ?? ''), true);
        $modalidad    = ($input['modalidad'] ?? 'domicilio') === 'recogida' ? 'recogida' : 'domicilio';

        if ($modalidad === 'recogida') {
            $direccion = 'Edificio CAE · Universidad de Almería (Recogida en local)';
            $cp        = '04120';
            $ciudad    = 'Almería';
        } else {
            $direccion = $v->requiredText('direccion', $input['direccion'] ?? ($user['direccion'] ?? ''), 'La dirección de envío', 5, 200);
            $cp        = $v->postalCode('cp', $input['cp'] ?? ($user['cp'] ?? ''));
            $ciudad    = $v->requiredText('ciudad', $input['ciudad'] ?? ($user['ciudad'] ?? ''), 'La ciudad de entrega', 2, 100);
        }

        $metodo = Security::clean($input['metodo_pago'] ?? 'Tarjeta');
        $mascaraMedio = $v->validatePaymentDetails($metodo, is_array($input['paymentDetails'] ?? null) ? $input['paymentDetails'] : []);
        $v->privacyAccepted('privacidad', $input['privacidad'] ?? true);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        try {
            $orderModel = new OrderModel();
            $createdOrder = $orderModel->createCheckoutTransaction([
                'usuario_id'         => $user ? (int)$user['id'] : null,
                'cliente_nombre'     => $destinatario,
                'cliente_dni'        => !empty($input['dni']) ? strtoupper(trim((string)$input['dni'])) : ($user['dni'] ?? ''),
                'cliente_email'      => $email,
                'cliente_telefono'   => $telefono,
                'envio_destinatario' => $destinatario,
                'envio_telefono'     => $telefono,
                'envio_direccion'    => $direccion,
                'envio_cp'           => $cp,
                'envio_ciudad'       => $ciudad,
                'envio_provincia'    => Security::clean($input['provincia'] ?? 'Almería'),
                'modalidad_entrega'  => $modalidad,
                'notas_entrega'      => Security::clean($input['notas'] ?? ''),
                'metodo_pago'        => $metodo,
                'mascara_medio'      => $mascaraMedio,
                'items'              => $input['items'] ?? [],
            ]);

            if (!$user && !empty($createdOrder['id'])) {
                $_SESSION['guest_last_order_code'] = $createdOrder['id'];
            }

            // Enviar correo de confirmación de pedido al cliente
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
            // Factura en PDF generada desde MySQL y adjuntada al correo de confirmación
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
            $mailSent = Mailer::send($email, "Confirmación de pedido {$createdOrder['id']} — Tuna de Derecho Almería", $orderBody, $attachments);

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

        $model = new OrderModel();
        $model->updateStatus($code, $status);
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
        $code      = $v->requiredText('id', $input['id'] ?? '', 'El código del pedido', 4, 25);
        $direccion = $v->requiredText('direccion', $input['direccion'] ?? '', 'La dirección de envío', 5, 200);
        $cp        = $v->postalCode('cp', $input['cp'] ?? '');
        $ciudad    = $v->requiredText('ciudad', $input['ciudad'] ?? '', 'La ciudad', 2, 100);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        try {
            $model = new OrderModel();
            $model->updateShippingAddress($code, ($user['rol'] ?? '') === 'admin' ? null : (int)$user['id'], [
                'direccion'    => $direccion,
                'cp'           => $cp,
                'ciudad'       => $ciudad,
                'destinatario' => Security::clean($input['destinatario'] ?? ''),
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
        $model->deleteByCode($code);
        Security::audit((int)$admin['id'], 'ORDER_DELETED', 'pedidos', $code, "Eliminado pedido {$code}");
        $this->json(['success' => true, 'orders' => $model->getAll()]);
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
