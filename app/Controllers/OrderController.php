<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Security;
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

            $this->json([
                'success'  => true,
                'order'    => $createdOrder,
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
}
