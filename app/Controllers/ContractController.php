<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Mailer;
use App\Core\Security;
use App\Core\SimplePdf;
use App\Core\Validator;
use App\Models\ContractModel;
use App\Models\OrderModel;

class ContractController extends Controller
{
    private const MAX_PENDING_PER_EMAIL = 3;
    private const MAX_REQUESTS_PER_IP_PER_DAY = 8;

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
        if ($user && ($user['rol'] ?? '') === 'admin') {
            $this->json(['success' => false, 'error' => 'Las cuentas de administrador no pueden solicitar contrataciones. Usa una cuenta de cliente.'], 403);
        }

        $v = new Validator();
        $rawService = trim((string)($input['service'] ?? ''));
        $normSlug = ContractModel::normalizeServiceSlug($rawService);
        if ($normSlug === null) {
            $this->json(['success' => false, 'error' => 'Selecciona un tipo de evento válido del formulario.', 'errors' => ['service' => 'Tipo de evento no válido.']], 422);
        }
        $service  = $normSlug;
        $fecha    = $v->dateFormat('date', $input['date'] ?? '', 'La fecha del evento', true, null, '+2 years');
        $horaStr  = $v->time('time', $input['time'] ?? '', 'La hora del evento', true);
        if ($horaStr !== '' && preg_match('/^(\d{2}):(\d{2})$/', $horaStr, $hm)) {
            $hh = (int)$hm[1];
            $mm = (int)$hm[2];
            if ($hh >= 2 && $hh < 8) {
                $this->json(['success' => false, 'error' => 'No realizamos actuaciones de madrugada entre las 02:00 y las 07:59.', 'errors' => ['time' => 'Selecciona un horario entre las 08:00 y las 01:59.']], 422);
            }
            if ($fecha === date('Y-m-d')) {
                $nowMinutes = (int)date('G') * 60 + (int)date('i');
                if (($hh * 60 + $mm) <= $nowMinutes) {
                    $this->json(['success' => false, 'error' => 'Para una actuación hoy, selecciona una hora posterior a la actual.', 'errors' => ['time' => 'Esa hora ya ha pasado hoy.']], 422);
                }
            }
        }
        $lugar    = $v->requiredText('location', $input['location'] ?? '', 'El lugar de celebración', 3, 200);
        $horas    = $v->intRange('hours', $input['hours'] ?? 1, 'La duración en horas', 1, 8);
        $musicos  = $v->intRange('musicians', $input['musicians'] ?? 6, 'El número de tunos', 3, 25);
        $rawGuests = $input['guests'] ?? null;
        $asist    = ($rawGuests !== null && trim((string)$rawGuests) !== '')
            ? $v->intRange('guests', $rawGuests, 'El número estimado de asistentes', 1, 5000)
            : null;
        $notesClean = Security::clean($input['notes'] ?? '');
        if (mb_strlen($notesClean) > 1000) {
            $v->requiredText('notes', $notesClean, 'Las observaciones', 0, 1000);
        }
        $v->privacyAccepted('privacidad', $input['privacidad'] ?? true);

        $cnombre = $user
            ? trim(($user['nombre'] ?? '') . ' ' . ($user['apellidos'] ?? ''))
            : $v->personName('clientName', $input['clientName'] ?? '', 'Tu nombre y apellidos', 3, 120);
        $cemail = $user
            ? (string)$user['email']
            : $v->email('email', $input['email'] ?? '');
        $ctel = ($user && !empty($user['telefono']))
            ? (string)$user['telefono']
            : $v->phone('phone', $input['phone'] ?? '', true);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $model = new ContractModel();

        // Antispam: sin límite, un visitante podría bloquear todo el calendario con correos inventados
        if (Security::countRecentByIp('CONTRACT_CREATED', 24 * 60) >= self::MAX_REQUESTS_PER_IP_PER_DAY) {
            $this->json(['success' => false, 'error' => 'Se han enviado demasiadas solicitudes desde tu conexión hoy. Llámanos al 685 99 55 10 o inténtalo mañana.'], 429);
        }
        if ($model->countPendingByEmail($cemail) >= self::MAX_PENDING_PER_EMAIL) {
            $msg = 'Ya tienes ' . self::MAX_PENDING_PER_EMAIL . ' solicitudes pendientes de confirmar. Espera a que te respondamos antes de pedir otra fecha.';
            $this->json(['success' => false, 'error' => $msg, 'errors' => ['email' => $msg]], 429);
        }

        $desplazamiento = !empty($input['displacement']);
        $presupuestoReal = OrderModel::calculateContractPrice($service, $horas, $musicos, $desplazamiento);

        if (!$model->acquireDateLock($fecha)) {
            $this->json(['success' => false, 'error' => 'El calendario está procesando otra solicitud para esa fecha. Inténtalo de nuevo en unos segundos.'], 409);
        }
        try {
            if ($model->isDateBooked($fecha)) {
                $msg = 'Esa fecha ya está reservada o coincide con una actuación oficial de la Tuna. Elige otro día libre en el calendario.';
                $this->json(['success' => false, 'error' => $msg, 'errors' => ['date' => $msg]], 422);
            }

            $created = $model->create([
                'usuario_id'        => $user ? (int)$user['id'] : null,
                'service'           => $service,
                'contacto_nombre'   => $cnombre,
                'contacto_email'    => $cemail,
                'contacto_telefono' => $ctel,
                'fecha'             => $fecha,
                'hora'              => $horaStr,
                'lugar'             => $lugar,
                'asistentes'        => $asist,
                'horas'             => $horas,
                'musicos'           => $musicos,
                'desplazamiento'    => $desplazamiento,
                'presupuesto'       => $presupuestoReal,
                'observaciones'     => mb_substr($notesClean, 0, 1000),
            ]);
        } finally {
            $model->releaseDateLock($fecha);
        }

        // Enviar correo de confirmación de reserva al cliente + aviso inmediato a la Tuna
        $fechaEs = date('d/m/Y', (int)strtotime($fecha));
        $body = "Hola {$cnombre},\n\n"
            . "Hemos recibido tu solicitud de reserva con la Tuna de la Facultad de Derecho de Almería y la fecha ha quedado bloqueada a la espera de confirmación.\n\n"
            . "Resumen de tu solicitud:\n"
            . "- Código de contrato: {$created['id']}\n"
            . "- Servicio: {$created['service']}\n"
            . "- Fecha y hora: {$fechaEs} a las {$horaStr} h\n"
            . "- Duración y formación: {$horas} h · {$musicos} tunos" . ($desplazamiento ? ' · Con desplazamiento' : '') . "\n"
            . "- Lugar: {$lugar}\n"
            . "- Presupuesto estimado: {$created['price']}\n"
            . "- Estado actual: {$created['status']}\n\n"
            . "Nos pondremos en contacto contigo muy pronto para confirmar todos los detalles.\n\n"
            . "Un saludo cordial,\nTuna de la Facultad de Derecho de Almería\nTel: 685 99 55 10";
        $mailSent = Mailer::send($cemail, "Solicitud de reserva recibida ({$created['id']}) — Tuna de Derecho Almería", $body);

        $tunaBody = "Nueva solicitud de contratación recibida en la web:\n\n"
            . "- Código: {$created['id']}\n"
            . "- Cliente: {$cnombre}\n"
            . "- Email: {$cemail}\n"
            . "- Teléfono: {$ctel}\n"
            . "- Evento: {$created['service']}\n"
            . "- Fecha y hora: {$fechaEs} · {$horaStr} h\n"
            . "- Lugar: {$lugar}\n"
            . "- Formación: {$horas} h · {$musicos} tunos · Desplazamiento: " . ($desplazamiento ? 'Sí (+50 €)' : 'No') . "\n"
            . "- Asistentes aprox.: " . ($asist !== null ? (string)$asist : 'No especificado') . "\n"
            . "- Presupuesto calculado: {$created['price']}\n"
            . "- Observaciones: " . ($notesClean !== '' ? $notesClean : 'Sin observaciones') . "\n";
        Mailer::send('tunaderechoalmeria@hotmail.es', "[Contratación Tuna] Nueva solicitud {$created['id']} ({$fechaEs})", $tunaBody);

        Security::audit($user ? (int)$user['id'] : null, 'CONTRACT_CREATED', 'contratos', (string)($created['id'] ?? ''), "Solicitud de contrato: {$service} ({$fecha})");
        $this->json([
            'success'     => true,
            'contract'    => $created,
            'mailSent'    => $mailSent,
            'bookedDates' => $model->getPublicBookedDates(),
        ]);
    }

    public function downloadPdf(): never
    {
        $user = $this->requireAuth();
        $contract = (new ContractModel())->getByCode(Security::clean($_GET['id'] ?? ''));
        if (!$contract || (($user['rol'] ?? '') !== 'admin' && $contract['userId'] !== (int)$user['id'])) {
            $this->json(['success' => false, 'error' => 'Este contrato no existe o no pertenece a tu cuenta.'], 404);
        }

        $pdf = new SimplePdf();
        $pdf->text('Tuna de la Facultad de Derecho de Almería', 16, true);
        $pdf->text('Edificio CAE · Universidad de Almería · 04120 Almería');
        $pdf->text('685 99 55 10 · tunaderechoalmeria@hotmail.es');
        $pdf->space(18);
        $pdf->text("Contrato de actuación {$contract['id']}", 14, true);
        $pdf->space(6);
        foreach ([
            'Estado'             => $contract['status'],
            'Fecha de solicitud' => $contract['created'],
            'Contratante'        => $contract['clientName'],
            'Correo'             => $contract['email'],
            'Teléfono'           => $contract['phone'] ?: 'No indicado',
            'Evento'             => $contract['service'],
            'Fecha y hora'       => date('d/m/Y', (int)strtotime((string)$contract['date'])) . ' ' . $contract['time'],
            'Lugar'              => $contract['location'],
            'Asistentes'         => $contract['guests'] !== null ? (string)$contract['guests'] : 'No especificado',
            'Duración'           => $contract['hours'] . ' h',
            'Nº de tunos'        => $contract['musicians'] . ' tunos',
            'Desplazamiento'     => !empty($contract['desplazamiento']) ? 'Sí (+50 € fuera de Almería capital)' : 'No (Almería capital)',
            'Presupuesto'        => $contract['price'],
            'Observaciones'      => $contract['notes'] ?: 'Sin observaciones',
        ] as $label => $value) {
            $pdf->text("{$label}: {$value}");
            $pdf->space(3);
        }
        $pdf->space(12);
        if ($contract['status'] === 'Pendiente') {
            $pdf->text('Solicitud pendiente de confirmación por la tuna: todavía no es un contrato en firme.', 10);
        } elseif ($contract['status'] === 'Rechazado') {
            $pdf->text('Solicitud rechazada: este documento no tiene validez como contrato.', 10);
        } else {
            $pdf->space(30);
            $pdf->text('Firma del contratante:                                        Firma de la tuna:');
        }

        Security::sendSecurityHeaders();
        header('Content-Type: application/pdf');
        header('Content-Disposition: attachment; filename="contrato_' . preg_replace('/[^A-Za-z0-9\-]/', '', (string)$contract['id']) . '.pdf"');
        echo $pdf->output();
        exit;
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
        $existing = $model->getByCode($code);
        if (!$existing) {
            $this->json(['success' => false, 'error' => 'El contrato indicado no existe.'], 404);
        }

        if ($existing['status'] === $status) {
            $this->json(['success' => true, 'contracts' => $model->getAll(), 'bookedDates' => $model->getPublicBookedDates()]);
        }

        if ($status === 'Realizado' && (string)$existing['date'] > date('Y-m-d')) {
            $this->json(['success' => false, 'error' => 'No se puede marcar como «Realizado» un contrato cuya fecha de actuación aún no ha llegado.'], 422);
        }
        if ($existing['status'] === 'Realizado' && $status === 'Pendiente') {
            $this->json(['success' => false, 'error' => 'Un contrato ya celebrado («Realizado») no puede volver a estado «Pendiente».'], 422);
        }

        $targetDate = (string)$existing['date'];
        if (in_array($status, ['Confirmado', 'Pendiente'], true) && $existing['status'] === 'Rechazado') {
            if (!$model->acquireDateLock($targetDate)) {
                $this->json(['success' => false, 'error' => 'No se pudo bloquear la fecha en este momento. Inténtalo de nuevo.'], 409);
            }
            try {
                if ($model->isDateBooked($targetDate, $code)) {
                    $this->json(['success' => false, 'error' => 'No se puede reactivar este contrato porque esa fecha ya ha sido ocupada por otra reserva o actuación oficial.'], 422);
                }
                $model->updateStatus($code, $status);
            } finally {
                $model->releaseDateLock($targetDate);
            }
        } else {
            $model->updateStatus($code, $status);
        }

        $refundedOrderCode = null;
        if ($status === 'Rechazado' && !empty($existing['paidOrderCode'])) {
            try {
                $orderModel = new OrderModel();
                $orderModel->updateStatus((string)$existing['paidOrderCode'], 'Devuelto');
                $refundedOrderCode = (string)$existing['paidOrderCode'];
            } catch (\Throwable $_) {
            }
        }

        $updated = $model->getByCode($code);
        if ($updated && !empty($updated['email'])) {
            $fechaEs = date('d/m/Y', (int)strtotime((string)$updated['date']));
            $refundNote = $refundedOrderCode
                ? " Asimismo, hemos tramitado el reembolso íntegro del pago asociado (pedido {$refundedOrderCode})."
                : '';
            $body = "Hola {$updated['clientName']},\n\n"
                . "El estado de tu solicitud de contratación {$code} ({$updated['service']} el {$fechaEs}) ha sido actualizado a: {$status}.\n\n"
                . ($status === 'Confirmado'
                    ? "¡Tu fecha queda confirmada oficialmente! Si necesitas concretar algún detalle adicional, llámanos al 685 99 55 10.\n\n"
                    : ($status === 'Rechazado'
                        ? "Lamentablemente no podremos atender esta solicitud en la fecha indicada. La fecha ha quedado liberada en el calendario.{$refundNote}\n\n"
                        : "Gracias por confiar en la Tuna de la Facultad de Derecho de Almería.\n\n"))
                . "Un saludo cordial,\nTuna de la Facultad de Derecho de Almería";
            Mailer::send((string)$updated['email'], "Actualización de tu contrato {$code}: {$status}", $body);
        }
        Security::audit((int)$admin['id'], 'CONTRACT_STATUS', 'contratos', $code, "Contrato {$code} -> {$status}");
        $this->json(['success' => true, 'contracts' => $model->getAll(), 'bookedDates' => $model->getPublicBookedDates()]);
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
        if (!$model->deleteByCode($code)) {
            $this->json(['success' => false, 'error' => 'El contrato indicado no existe.'], 404);
        }
        Security::audit((int)$admin['id'], 'CONTRACT_CANCELLED', 'contratos', $code, "Contrato cancelado: {$code}");
        $this->json(['success' => true, 'contracts' => $model->getAll(), 'bookedDates' => $model->getPublicBookedDates()]);
    }
}
