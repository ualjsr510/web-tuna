<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Security;
use App\Core\Validator;
use App\Models\ContractModel;

class ContractController extends Controller
{
    public function list(): never
    {
        $user = $this->requireAuth();
        $filters = $this->getInput();
        if (($user['rol'] ?? '') !== 'admin') {
            $filters['userId'] = (int)$user['id'];
        }
        $this->json([
            'success'   => true,
            'contracts' => (new ContractModel())->getAll($filters),
        ]);
    }

    public function create(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $user = $this->currentUser();

        $v = new Validator();
        $service  = $v->requiredText('service', $input['service'] ?? '', 'El tipo de actuación', 2, 100);
        $fecha    = $v->dateFormat('date', $input['date'] ?? '', 'La fecha del evento', true);
        $lugar    = $v->requiredText('location', $input['location'] ?? '', 'El lugar de celebración', 3, 200);
        $horas    = $v->intRange('hours', $input['hours'] ?? 1, 'La duración en horas', 1, 8);
        $musicos  = $v->intRange('musicians', $input['musicians'] ?? 6, 'El número de tunos', 3, 25);
        $asist    = $v->intRange('guests', $input['guests'] ?? 50, 'El número estimado de asistentes', 1, 5000);
        $v->privacyAccepted('privacidad', $input['privacidad'] ?? true);

        $cnombre = $user
            ? trim(($user['nombre'] ?? '') . ' ' . ($user['apellidos'] ?? ''))
            : $v->personName('clientName', $input['clientName'] ?? '', 'Tu nombre de contacto', 2);
        $cemail = $user
            ? (string)$user['email']
            : $v->email('email', $input['email'] ?? '');
        $ctel = $user && !empty($user['telefono'])
            ? (string)$user['telefono']
            : $v->phone('phone', $input['phone'] ?? '', false);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $model = new ContractModel();
        $created = $model->create([
            'usuario_id'        => $user ? (int)$user['id'] : null,
            'service'           => $service,
            'contacto_nombre'   => $cnombre,
            'contacto_email'    => $cemail,
            'contacto_telefono' => $ctel,
            'fecha'             => $fecha,
            'hora'              => Security::clean($input['time'] ?? '20:00'),
            'lugar'             => $lugar,
            'asistentes'        => $asist,
            'horas'             => $horas,
            'musicos'           => $musicos,
            'desplazamiento'    => !empty($input['displacement']),
            'price'             => $input['price'] ?? null,
            'observaciones'     => Security::clean($input['notes'] ?? ''),
        ]);

        Security::audit($user ? (int)$user['id'] : null, 'CONTRACT_CREATED', 'contratos', (string)($created['id'] ?? ''), "Solicitud de contrato: {$service}");
        $this->json(['success' => true, 'contract' => $created]);
    }

    public function updateStatus(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $code = Security::clean($input['id'] ?? '');
        $status = Security::clean($input['status'] ?? '');
        $allowed = ['Pendiente', 'Confirmado', 'Rechazado', 'Realizado'];
        if ($code === '' || !in_array($status, $allowed, true)) {
            $this->json(['success' => false, 'error' => 'Estado o contrato no válido.'], 422);
        }

        $model = new ContractModel();
        $model->updateStatus($code, $status);
        Security::audit((int)$admin['id'], 'CONTRACT_STATUS', 'contratos', $code, "Contrato {$code} -> {$status}");
        $this->json(['success' => true, 'contracts' => $model->getAll()]);
    }

    public function delete(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $code = Security::clean($input['id'] ?? '');
        if ($code === '') {
            $this->json(['success' => false, 'error' => 'Código de contrato requerido.'], 422);
        }

        $model = new ContractModel();
        $model->deleteByCode($code);
        Security::audit((int)$admin['id'], 'CONTRACT_DELETED', 'contratos', $code, "Contrato eliminado: {$code}");
        $this->json(['success' => true, 'contracts' => $model->getAll()]);
    }
}
