<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Security;
use App\Core\Validator;
use App\Models\ContestModel;

class ContestController extends Controller
{
    public function list(): never
    {
        $model = new ContestModel();
        $this->json([
            'success'  => true,
            'contests' => $model->getAll($this->getInput()),
        ]);
    }

    public function create(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $v = new Validator();
        $nombre  = $v->requiredText('nombre', $input['nombre'] ?? '', 'El nombre del certamen', 3, 150);
        $fecha   = $v->dateFormat('fecha', $input['fecha'] ?? '', 'La fecha del certamen', false, '1993-01-01', '+2 years');
        $lugar   = $v->requiredText('lugar', $input['lugar'] ?? '', 'La ciudad o lugar', 2, 100);
        $premios = Security::clean($input['premios'] ?? '');

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $model = new ContestModel();
        $created = $model->create([
            'nombre'  => $nombre,
            'fecha'   => $fecha,
            'lugar'   => $lugar,
            'premios' => $premios,
            'cartel_url' => $this->storeUploadedImage('cartel', 'contests_uploads', 'cartel'),
        ]);

        Security::audit((int)$admin['id'], 'CONTEST_CREATED', 'certamenes', (string)($created['id'] ?? ''), "Alta certamen: {$nombre}");
        $this->json(['success' => true, 'contest' => $created, 'contests' => $model->getAll()]);
    }

    public function update(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $v = new Validator();
        $id      = $v->intRange('id', $input['id'] ?? 0, 'El identificador del certamen', 1, 999999);
        $nombre  = $v->requiredText('nombre', $input['nombre'] ?? '', 'El nombre del certamen', 3, 150);
        $fecha   = $v->dateFormat('fecha', $input['fecha'] ?? '', 'La fecha del certamen', false, '1993-01-01', '+2 years');
        $lugar   = $v->requiredText('lugar', $input['lugar'] ?? '', 'La ciudad o lugar', 2, 100);
        $premios = Security::clean($input['premios'] ?? '');

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $model = new ContestModel();
        $updated = $model->update($id, [
            'nombre'  => $nombre,
            'fecha'   => $fecha,
            'lugar'   => $lugar,
            'premios' => $premios,
            'cartel_url' => $this->storeUploadedImage('cartel', 'contests_uploads', 'cartel'),
        ]);

        Security::audit((int)$admin['id'], 'CONTEST_UPDATED', 'certamenes', (string)$id, "Modificación certamen: {$nombre}");
        $this->json(['success' => true, 'contest' => $updated, 'contests' => $model->getAll()]);
    }

    public function delete(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $id = (int)($input['id'] ?? 0);
        if ($id <= 0) {
            $this->json(['success' => false, 'error' => 'Selecciona un certamen válido para eliminar.'], 422);
        }

        $model = new ContestModel();
        $model->delete($id);
        Security::audit((int)$admin['id'], 'CONTEST_DELETED', 'certamenes', (string)$id, "Eliminación certamen #{$id}");
        $this->json(['success' => true, 'contests' => $model->getAll()]);
    }
}
