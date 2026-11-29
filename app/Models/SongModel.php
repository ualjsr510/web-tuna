<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Model;

class SongModel extends Model
{
    public function getAll(array $filters = []): array
    {
        $sql = "
            SELECT id, titulo, autor, genero, IFNULL(album, 'Repertorio Tradicional') AS album,
                   IFNULL(duracion, '3:15') AS duracion, IFNULL(letra, '') AS letra,
                   en_reproductor, orden
              FROM v_repertorio
             WHERE 1 = 1
        ";
        $params = [];

        if (!empty($filters['genero']) && !in_array(strtolower((string)$filters['genero']), ['all', 'todos', 'todos los géneros'], true)) {
            $sql .= " AND LOWER(genero) = LOWER(:gen)";
            $params[':gen'] = trim((string)$filters['genero']);
        }
        if (!empty($filters['search'])) {
            $q = '%' . trim((string)$filters['search']) . '%';
            $sql .= " AND (titulo LIKE :q1 OR autor LIKE :q2 OR letra LIKE :q3 OR genero LIKE :q4)";
            $params[':q1'] = $q;
            $params[':q2'] = $q;
            $params[':q3'] = $q;
            $params[':q4'] = $q;
        }

        $sql .= " ORDER BY orden ASC, id ASC";
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    /**
     * Construye un documento XML bien formado desde MySQL para consumo AJAX (`DOMParser`).
     */
    public function exportXml(array $filters = []): string
    {
        $songs = $this->getAll($filters);
        $dom = new \DOMDocument('1.0', 'UTF-8');
        $dom->formatOutput = true;

        $root = $dom->createElement('cancionero');
        $root->setAttribute('agrupacion', 'Tuna de la Facultad de Derecho de Almería');
        $root->setAttribute('fuente', 'MySQL (tabla canciones / vista v_repertorio)');
        $root->setAttribute('total', (string)count($songs));
        $dom->appendChild($root);

        foreach ($songs as $s) {
            $node = $dom->createElement('cancion');
            $node->setAttribute('id', (string)$s['id']);
            $node->setAttribute('genero', (string)$s['genero']);
            $node->setAttribute('duracion', (string)$s['duracion']);
            $node->setAttribute('destacada', !empty($s['en_reproductor']) ? 'true' : 'false');

            $append = function (string $tag, string $val) use ($dom, $node): void {
                $el = $dom->createElement($tag);
                $el->appendChild($dom->createTextNode($val));
                $node->appendChild($el);
            };

            $append('titulo', (string)$s['titulo']);
            $append('autor', (string)$s['autor']);
            $append('album', (string)$s['album']);
            $append('letra', (string)$s['letra']);
            $root->appendChild($node);
        }

        return (string)$dom->saveXML();
    }
}
