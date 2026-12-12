<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Security;
use App\Core\Validator;
use App\Models\MemberModel;

class MemberController extends Controller
{
    public function list(): never
    {
        $model = new MemberModel();
        $this->json([
            'success'     => true,
            'members'     => $model->getAll($this->getInput()),
            'instruments' => $model->getInstruments(),
        ]);
    }

    public function create(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $v = new Validator();
        $nombre = $v->personName('nombre', $input['nombre'] ?? '', 'El nombre del miembro', 3);
        $instr  = $v->requiredText('instrumento', $input['instrumento'] ?? '', 'El instrumento', 2, 50);
        $anio   = $v->intRange('anio_ingreso', $input['anio_ingreso'] ?? date('Y'), 'El año de ingreso', 1993, (int)date('Y') + 1);
        $bio    = Security::clean($input['biografia'] ?? '');

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $model = new MemberModel();
        $created = $model->create([
            'nombre'       => $nombre,
            'instrumento'  => $instr,
            'anio_ingreso' => $anio,
            'biografia'    => $bio,
            'foto_url'     => $this->storeUploadedImage('foto', 'members_uploads', 'miembro') ?: Security::clean($input['foto_url'] ?? ''),
        ]);

        Security::audit((int)$admin['id'], 'MEMBER_CREATED', 'miembros', (string)($created['id'] ?? ''), "Alta miembro: {$nombre}");
        $this->json(['success' => true, 'member' => $created, 'members' => $model->getAll()]);
    }

    public function update(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $v = new Validator();
        $id     = $v->intRange('id', $input['id'] ?? 0, 'El identificador del miembro', 1, 999999);
        $nombre = $v->personName('nombre', $input['nombre'] ?? '', 'El nombre del miembro', 3);
        $instr  = $v->requiredText('instrumento', $input['instrumento'] ?? '', 'El instrumento', 2, 50);
        $anio   = $v->intRange('anio_ingreso', $input['anio_ingreso'] ?? date('Y'), 'El año de ingreso', 1993, (int)date('Y') + 1);
        $bio    = Security::clean($input['biografia'] ?? '');

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $model = new MemberModel();
        $updated = $model->update($id, [
            'nombre'       => $nombre,
            'instrumento'  => $instr,
            'anio_ingreso' => $anio,
            'biografia'    => $bio,
            'foto_url'     => $this->storeUploadedImage('foto', 'members_uploads', 'miembro') ?: Security::clean($input['foto_url'] ?? ''),
        ]);

        Security::audit((int)$admin['id'], 'MEMBER_UPDATED', 'miembros', (string)$id, "Modificación miembro: {$nombre}");
        $this->json(['success' => true, 'member' => $updated, 'members' => $model->getAll()]);
    }

    public function delete(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $id = (int)($input['id'] ?? 0);
        if ($id <= 0) {
            $this->json(['success' => false, 'error' => 'Selecciona un miembro válido para eliminar.'], 422);
        }

        $model = new MemberModel();
        $model->delete($id);
        Security::audit((int)$admin['id'], 'MEMBER_DELETED', 'miembros', (string)$id, "Baja miembro #{$id}");
        $this->json(['success' => true, 'members' => $model->getAll()]);
    }

    public function applyJoin(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);

        $v = new Validator();
        $nombre = $v->personName('nombre', $input['nombre'] ?? '', 'Tu nombre completo', 3);
        $email  = $v->email('email', $input['email'] ?? '');
        $tel    = $v->phone('telefono', $input['telefono'] ?? '', false);
        $instr  = $v->requiredText('instrumento', $input['instrumento'] ?? 'Guitarra', 'El instrumento o voz', 2, 50);
        $v->privacyAccepted('privacidad', $input['privacidad'] ?? false);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $id = (new MemberModel())->createJoinApplication([
            'nombre'      => $nombre,
            'email'       => $email,
            'telefono'    => $tel,
            'instrumento' => $instr,
            'experiencia' => Security::clean($input['experiencia'] ?? ''),
        ]);

        Security::audit(null, 'JOIN_REQUEST_CREATED', 'solicitudes_ingreso', (string)$id, "Nueva solicitud de ingreso: {$nombre}");
        $this->json(['success' => true, 'applicationId' => $id]);
    }
}
