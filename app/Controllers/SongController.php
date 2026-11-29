<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Models\SongModel;

class SongController extends Controller
{
    public function list(): never
    {
        $this->json([
            'success' => true,
            'songs'   => (new SongModel())->getAll($this->getInput()),
        ]);
    }

    public function xml(): never
    {
        $download = !empty($_GET['download']) ? 'cancionero_tuna.xml' : '';
        $this->xmlResponse((new SongModel())->exportXml($this->getInput()), $download);
    }
}
