<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Model;

class HomeModel extends Model
{
    private const HOME_DEFAULTS = [
        'portada_subtitulo'   => 'Facultad de Derecho · Universidad de Almería',
        'portada_titulo'      => 'Tuna de la Facultad de Derecho de Almería',
        'portada_descripcion' => 'Rondas, serenatas y actuaciones para bodas y eventos en Almería desde 1993',
        'galardones'          => '18',
        'albumes_grabados'    => '4',
        'rondas_bodas'        => '+150',
    ];

    public function getHomeSettings(): array
    {
        $settings = self::HOME_DEFAULTS;
        $keys = array_keys(self::HOME_DEFAULTS);
        $placeholders = implode(',', array_fill(0, count($keys), '?'));
        $stmt = $this->db->prepare("SELECT clave, valor FROM configuracion WHERE clave IN ({$placeholders})");
        $stmt->execute($keys);

        foreach ($stmt->fetchAll() as $row) {
            if (isset($row['clave']) && array_key_exists($row['clave'], $settings)) {
                $val = trim((string)$row['valor']);
                if ($val !== '') {
                    $settings[$row['clave']] = $val;
                }
            }
        }

        return $settings;
    }

    public function updateHomeSettings(array $data): array
    {
        $stmt = $this->db->prepare("
            INSERT INTO configuracion (clave, valor) VALUES (:clave, :valor)
            ON DUPLICATE KEY UPDATE valor = VALUES(valor)
        ");

        foreach (array_keys(self::HOME_DEFAULTS) as $key) {
            if (array_key_exists($key, $data)) {
                $stmt->execute([
                    ':clave' => $key,
                    ':valor' => trim((string)$data[$key]),
                ]);
            }
        }

        return $this->getHomeSettings();
    }

    public function getPerformances(bool $onlyPublic = false): array
    {
        $sql = "SELECT id, titulo, lugar, fecha, TIME_FORMAT(hora, '%H:%i') AS hora, publica
                  FROM actuaciones";
        if ($onlyPublic) {
            $sql .= " WHERE publica = 1 AND fecha >= CURDATE()";
        }
        $sql .= " ORDER BY fecha ASC, hora ASC, id ASC";

        $rows = $this->db->query($sql)->fetchAll();
        return array_map(static function (array $r): array {
            return [
                'id'      => (int)$r['id'],
                'titulo'  => (string)$r['titulo'],
                'lugar'   => (string)$r['lugar'],
                'fecha'   => (string)$r['fecha'],
                'hora'    => $r['hora'] ? (string)$r['hora'] : '',
                'publica' => (bool)$r['publica'],
            ];
        }, $rows);
    }

    public function createPerformance(array $data): array
    {
        $stmt = $this->db->prepare("
            INSERT INTO actuaciones (titulo, lugar, fecha, hora, publica)
            VALUES (:titulo, :lugar, :fecha, :hora, :publica)
        ");
        $stmt->execute([
            ':titulo'  => $data['titulo'],
            ':lugar'   => $data['lugar'],
            ':fecha'   => $data['fecha'],
            ':hora'    => $data['hora'] !== '' ? $data['hora'] . ':00' : null,
            ':publica' => !empty($data['publica']) ? 1 : 0,
        ]);

        $id = (int)$this->db->lastInsertId();
        return [
            'id'      => $id,
            'titulo'  => $data['titulo'],
            'lugar'   => $data['lugar'],
            'fecha'   => $data['fecha'],
            'hora'    => $data['hora'],
            'publica' => !empty($data['publica']),
        ];
    }

    public function updatePerformance(int $id, array $data): bool
    {
        $chk = $this->db->prepare("SELECT id FROM actuaciones WHERE id = :id LIMIT 1");
        $chk->execute([':id' => $id]);
        if (!$chk->fetchColumn()) {
            return false;
        }
        $stmt = $this->db->prepare("
            UPDATE actuaciones
               SET titulo = :titulo,
                   lugar = :lugar,
                   fecha = :fecha,
                   hora = :hora,
                   publica = :publica
             WHERE id = :id
        ");
        $stmt->execute([
            ':titulo'  => $data['titulo'],
            ':lugar'   => $data['lugar'],
            ':fecha'   => $data['fecha'],
            ':hora'    => $data['hora'] !== '' ? $data['hora'] . ':00' : null,
            ':publica' => !empty($data['publica']) ? 1 : 0,
            ':id'      => $id,
        ]);

        return true;
    }

    public function deletePerformance(int $id): bool
    {
        $stmt = $this->db->prepare("DELETE FROM actuaciones WHERE id = :id");
        $stmt->execute([':id' => $id]);
        return $stmt->rowCount() > 0;
    }
}
