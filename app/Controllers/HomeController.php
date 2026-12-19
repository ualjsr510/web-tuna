<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Security;
use App\Core\Validator;
use App\Models\HomeModel;

class HomeController extends Controller
{
    public function get(): never
    {
        $model = new HomeModel();
        $user = $this->currentUser();
        $isAdmin = $user && (($user['rol'] ?? '') === 'admin');

        $this->json([
            'success'      => true,
            'homeSettings' => $model->getHomeSettings(),
            'performances' => $model->getPerformances(!$isAdmin),
        ]);
    }

    public function updateSettings(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $v = new Validator();
        $subtitulo   = $v->requiredText('portada_subtitulo', $input['portada_subtitulo'] ?? '', 'El subtítulo superior', 3, 120);
        $titulo      = $v->requiredText('portada_titulo', $input['portada_titulo'] ?? '', 'El título principal', 3, 140);
        $descripcion = $v->requiredText('portada_descripcion', $input['portada_descripcion'] ?? '', 'La descripción de portada', 10, 260);
        $galardones  = $v->counter('galardones', $input['galardones'] ?? '', 'Los galardones', 500);
        $albumes     = $v->counter('albumes_grabados', $input['albumes_grabados'] ?? '', 'Los álbumes grabados', 100);
        $rondas      = $v->counter('rondas_bodas', $input['rondas_bodas'] ?? '', 'Las rondas y bodas', 9999);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $model = new HomeModel();
        $saved = $model->updateHomeSettings([
            'portada_subtitulo'   => $subtitulo,
            'portada_titulo'      => $titulo,
            'portada_descripcion' => $descripcion,
            'galardones'          => $galardones,
            'albumes_grabados'    => $albumes,
            'rondas_bodas'        => $rondas,
        ]);

        Security::audit((int)$admin['id'], 'HOME_SETTINGS_UPDATED', 'configuracion', 'portada', "Portada actualizada: {$titulo}");
        $this->json(['success' => true, 'homeSettings' => $saved]);
    }

    public function createPerformance(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $validated = $this->validatePerformanceInput($input);
        $model = new HomeModel();
        $created = $model->createPerformance($validated);

        Security::audit((int)$admin['id'], 'PERFORMANCE_CREATED', 'actuaciones', (string)$created['id'], "Nueva actuación: {$created['titulo']}");
        $this->json([
            'success'      => true,
            'performance'  => $created,
            'performances' => $model->getPerformances(false),
        ]);
    }

    public function updatePerformance(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $id = (int)($input['id'] ?? 0);
        if ($id <= 0) {
            $this->json(['success' => false, 'error' => 'Identificador de actuación no válido.'], 422);
        }

        $validated = $this->validatePerformanceInput($input);
        $model = new HomeModel();
        if (!$model->updatePerformance($id, $validated)) {
            $this->json(['success' => false, 'error' => 'La actuación indicada no existe.'], 404);
        }

        Security::audit((int)$admin['id'], 'PERFORMANCE_UPDATED', 'actuaciones', (string)$id, "Actuación editada: {$validated['titulo']}");
        $this->json([
            'success'      => true,
            'performances' => $model->getPerformances(false),
        ]);
    }

    public function deletePerformance(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $id = (int)($input['id'] ?? 0);
        if ($id <= 0) {
            $this->json(['success' => false, 'error' => 'Identificador de actuación no válido.'], 422);
        }

        $model = new HomeModel();
        if (!$model->deletePerformance($id)) {
            $this->json(['success' => false, 'error' => 'La actuación indicada no existe.'], 404);
        }

        Security::audit((int)$admin['id'], 'PERFORMANCE_DELETED', 'actuaciones', (string)$id, "Actuación eliminada #{$id}");
        $this->json([
            'success'      => true,
            'performances' => $model->getPerformances(false),
        ]);
    }

    private function validatePerformanceInput(array $input): array
    {
        $v = new Validator();
        $titulo = $v->requiredText('titulo', $input['titulo'] ?? '', 'El título de la actuación', 3, 150);
        $lugar  = $v->requiredText('lugar', $input['lugar'] ?? '', 'El lugar de la actuación', 2, 150);
        $fecha  = $v->dateFormat('fecha', $input['fecha'] ?? '', 'La fecha de la actuación', false, '1993-01-01', '+2 years');
        $hora   = $v->time('hora', $input['hora'] ?? '', 'La hora de la actuación');

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        return [
            'titulo'  => $titulo,
            'lugar'   => $lugar,
            'fecha'   => $fecha,
            'hora'    => $hora,
            'publica' => !isset($input['publica']) || filter_var($input['publica'], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) !== false,
        ];
    }
}
