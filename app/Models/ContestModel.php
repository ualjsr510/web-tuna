<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Model;

class ContestModel extends Model
{
    public function getAll(array $filters = []): array
    {
        $sql = "
            SELECT id, nombre, fecha, lugar,
                   IFNULL(premios, '') AS premios,
                   IFNULL(cartel_url, '../assets/img/tuna_oficial_certamen.jpg') AS cartel_url
              FROM certamenes
             WHERE 1 = 1
        ";
        $params = [];

        if (!empty($filters['lugar']) && $filters['lugar'] !== 'all') {
            $sql .= " AND LOWER(lugar) = LOWER(:lugar)";
            $params[':lugar'] = trim((string)$filters['lugar']);
        }
        if (!empty($filters['year']) && is_numeric($filters['year'])) {
            $sql .= " AND YEAR(fecha) = :yr";
            $params[':yr'] = (int)$filters['year'];
        }
        if (!empty($filters['search'])) {
            $q = '%' . trim((string)$filters['search']) . '%';
            $sql .= " AND (nombre LIKE :q1 OR lugar LIKE :q2 OR premios LIKE :q3)";
            $params[':q1'] = $q;
            $params[':q2'] = $q;
            $params[':q3'] = $q;
        }

        $sort = $filters['sortBy'] ?? 'fecha_desc';
        $sql .= match ($sort) {
            'fecha_asc' => " ORDER BY fecha ASC",
            'name_asc'  => " ORDER BY nombre ASC",
            default     => " ORDER BY fecha DESC, id DESC",
        };

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
        }
        return $rows;
    }

    public function create(array $data): array
    {
        $stmt = $this->db->prepare("
            INSERT INTO certamenes (nombre, fecha, lugar, premios, cartel_url)
            VALUES (:nombre, :fecha, :lugar, :premios, :cartel)
        ");
        $stmt->execute([
            ':nombre'  => $data['nombre'],
            ':fecha'   => $data['fecha'],
            ':lugar'   => $data['lugar'],
            ':premios' => !empty($data['premios']) ? $data['premios'] : null,
            ':cartel'  => !empty($data['cartel_url']) ? $data['cartel_url'] : null,
        ]);
        $id = (int)$this->db->lastInsertId();
        foreach ($this->getAll() as $c) {
            if ($c['id'] === $id) {
                return $c;
            }
        }
        return [];
    }

    public function update(int $id, array $data): ?array
    {
        $stmt = $this->db->prepare("
            UPDATE certamenes
               SET nombre = :nombre,
                   fecha = :fecha,
                   lugar = :lugar,
                   premios = :premios,
                   cartel_url = COALESCE(NULLIF(:cartel, ''), cartel_url)
             WHERE id = :id
        ");
        $stmt->execute([
            ':nombre'  => $data['nombre'],
            ':fecha'   => $data['fecha'],
            ':lugar'   => $data['lugar'],
            ':premios' => !empty($data['premios']) ? $data['premios'] : null,
            ':cartel'  => $data['cartel_url'] ?? '',
            ':id'      => $id,
        ]);
        foreach ($this->getAll() as $c) {
            if ($c['id'] === $id) {
                return $c;
            }
        }
        return null;
    }

    public function delete(int $id): bool
    {
        $stmt = $this->db->prepare("DELETE FROM certamenes WHERE id = :id");
        return $stmt->execute([':id' => $id]);
    }
}
