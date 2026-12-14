<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Mailer;
use App\Core\Security;
use App\Core\SimplePdf;
use App\Core\Validator;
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
            $mailSent = Mailer::send($email, "Confirmación de pedido {$createdOrder['id']} — Tuna de Derecho Almería", $orderBody);

            $this->json([
                'success'  => true,
                'order'    => $createdOrder,
                'mailSent' => $mailSent,
                'products' => (new ProductModel())->getAll(),
            ]);
        } catch (\Throwable $e) {
            $this->json(['success' => false, 'error' => $e->getMessage()], 422);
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
            $this->json(['success' => false, 'error' => $e->getMessage()], 422);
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

        try {
            $model = new OrderModel();
            $model->createReturnRequest($code, (int)$user['id'], $reason, $comments, $items);
            Security::audit((int)$user['id'], 'RETURN_REQUESTED', 'devoluciones', $code, "Solicitud de devolución en {$code}");
            $this->json(['success' => true, 'order' => $model->getByCode($code)]);
        } catch (\Throwable $e) {
            $this->json(['success' => false, 'error' => $e->getMessage()], 422);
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
        $order = (new OrderModel())->getByCode($code);

        $isGuestOwner = !$user && !empty($_SESSION['guest_last_order_code']) && $_SESSION['guest_last_order_code'] === $code;
        $isAllowed = $order && (
            $isGuestOwner
            || ($user && (($user['rol'] ?? '') === 'admin' || (int)$order['userId'] === (int)$user['id']))
        );

        if (!$isAllowed) {
            $this->json(['success' => false, 'error' => 'Esta factura no existe o no tienes permiso para descargarla.'], 404);
        }

        $inv = $order['invoice'] ?? [];
        $pay = $order['payment'] ?? [];
        $numFactura = (string)($inv['invoiceNumber'] ?? ('FAC-' . $order['id']));
        $issuedAt = (string)($inv['issuedAt'] ?? $order['date']);
        $fiscalAddress = (string)($inv['fiscalAddress'] ?: $order['address']);
        $clientDni = (string)($inv['clientDni'] ?: 'No facilitado');
        $vatRate = (float)($inv['vatRate'] ?? 21.0);
        $taxBase = isset($inv['taxBase']) ? (float)$inv['taxBase'] : round(((float)$order['subtotal']) / (1 + $vatRate / 100), 2);
        $vatAmount = isset($inv['vatAmount']) ? (float)$inv['vatAmount'] : round(((float)$order['subtotal']) - $taxBase, 2);
        $shipping = (float)($inv['shipping'] ?? $order['shipping'] ?? 0);
        $total = (float)($inv['total'] ?? $order['total'] ?? 0);
        $fmt = fn(float $n): string => number_format($n, 2, ',', '.') . ' EUR';

        $pdf = new SimplePdf();
        $pdf->text('FACTURA OFICIAL', 17, true);
        $pdf->text("Numero de factura: {$numFactura}   |   Pedido: {$order['id']}", 11, true);
        $pdf->text("Fecha de emision: {$issuedAt}", 10);
        $pdf->space(12);

        $pdf->text('DATOS DEL EMISOR', 11, true);
        $pdf->text('Razon social: Tuna de la Facultad de Derecho de Almeria (Asociacion Musical Universitaria)', 10);
        $pdf->text('CIF / NIF: G-04199326', 10);
        $pdf->text('Domicilio fiscal: Edificio CAE, Ctra. de Sacramento s/n, Universidad de Almeria, 04120 Almeria (Espana)', 10);
        $pdf->text('Contacto: 685 99 55 10 · tunaderechoalmeria@hotmail.es', 10);
        $pdf->space(10);

        $pdf->text('DATOS FISCALES DEL CLIENTE', 11, true);
        $pdf->text('Nombre / Razon social: ' . ($order['clientName'] ?? ''), 10);
        $pdf->text('DNI / NIF: ' . $clientDni, 10);
        $pdf->text('Direccion fiscal: ' . $fiscalAddress, 10);
        $pdf->text('Direccion de entrega: ' . ($order['address'] ?? ''), 10);
        $pdf->text('Email: ' . ($order['clientEmail'] ?? '') . '   |   Tel: ' . ($order['clientPhone'] ?? ''), 10);
        $pdf->space(12);

        $pdf->text('CONCEPTOS FACTURADOS', 11, true);
        foreach (($order['items'] ?? []) as $it) {
            $qty = (int)($it['qty'] ?? 1);
            $unit = (float)($it['price'] ?? 0);
            $lineTotal = $unit * $qty;
            $size = !empty($it['size']) ? " ({$it['size']})" : '';
            $pdf->text("- {$qty}x {$it['name']}{$size}  @  " . $fmt($unit) . '  =  ' . $fmt($lineTotal), 10);
        }
        $pdf->space(12);

        $pdf->text('RESUMEN FISCAL', 11, true);
        $pdf->text('Base imponible: ' . $fmt($taxBase), 10);
        $pdf->text("IVA ({$vatRate}%): " . $fmt($vatAmount), 10);
        $pdf->text('Gastos de envio: ' . ($shipping > 0 ? $fmt($shipping) : '0,00 EUR (Gratis)'), 10);
        $pdf->text('TOTAL FACTURA: ' . $fmt($total), 12, true);
        $pdf->space(10);

        $payMethod = (string)($pay['method'] ?? $order['paymentMethod'] ?? 'Tarjeta');
        $payRef = !empty($pay['reference']) ? " | Ref: {$pay['reference']}" : '';
        $payMask = !empty($pay['masked']) ? " ({$pay['masked']})" : '';
        $pdf->text("Forma de pago: {$payMethod}{$payMask}{$payRef}", 10);
        $pdf->space(12);
        $pdf->text('Factura emitida conforme al Real Decreto 1619/2012. Datos tratados conforme al RGPD (UE) 2016/679.', 9);

        Security::sendSecurityHeaders();
        header('Content-Type: application/pdf');
        header('Content-Disposition: attachment; filename="factura_' . preg_replace('/[^A-Za-z0-9\-]/', '', $numFactura) . '.pdf"');
        echo $pdf->output();
        exit;
    }
}
