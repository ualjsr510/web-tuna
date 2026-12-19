<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Model;

class MemberModel extends Model
{
    public function getAll(array $filters = []): array
    {
        $sql = "
            SELECT m.id, m.nombre, i.id AS instrumento_id, i.nombre AS instrumento,
                   m.anio_ingreso, IFNULL(m.foto_url, '../assets/img/tuna_oficial_grupo.jpg') AS foto_url,
                   IFNULL(m.biografia, '') AS biografia, m.orden
              FROM miembros m
              JOIN instrumentos i ON i.id = m.instrumento_id
             WHERE m.activo = 1
        ";
        $params = [];

        if (!empty($filters['instrument']) && $filters['instrument'] !== 'all') {
            $sql .= " AND LOWER(i.nombre) = LOWER(:instr)";
            $params[':instr'] = trim((string)$filters['instrument']);
        }
        if (!empty($filters['search'])) {
            $q = '%' . trim((string)$filters['search']) . '%';
            $sql .= " AND (m.nombre LIKE :q1 OR i.nombre LIKE :q2 OR m.biografia LIKE :q3)";
            $params[':q1'] = $q;
            $params[':q2'] = $q;
            $params[':q3'] = $q;
        }
        if (!empty($filters['yearFrom']) && is_numeric($filters['yearFrom'])) {
            $sql .= " AND m.anio_ingreso >= :yf";
            $params[':yf'] = (int)$filters['yearFrom'];
        }

        $sort = $filters['sortBy'] ?? 'orden';
        $sql .= match ($sort) {
            'name_asc'  => " ORDER BY m.nombre ASC",
            'year_asc'  => " ORDER BY m.anio_ingreso ASC, m.nombre ASC",
            'year_desc' => " ORDER BY m.anio_ingreso DESC, m.nombre ASC",
            default     => " ORDER BY m.orden ASC, m.id ASC",
        };

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['instrumento_id'] = (int)$r['instrumento_id'];
            $r['anio_ingreso'] = $r['anio_ingreso'] !== null ? (int)$r['anio_ingreso'] : (int)date('Y');
        }
        return $rows;
    }

    public function getInstruments(): array
    {
        return $this->db->query("SELECT id, nombre FROM instrumentos ORDER BY orden ASC")->fetchAll();
    }

    public function create(array $data): array
    {
        $instrId = $this->resolveInstrumentId($data['instrumento'] ?? 'Guitarra');
        $nextOrder = (int)$this->db->query("SELECT IFNULL(MAX(orden), 0) + 1 FROM miembros")->fetchColumn();
        $stmt = $this->db->prepare("
            INSERT INTO miembros (nombre, instrumento_id, anio_ingreso, foto_url, biografia, activo, orden)
            VALUES (:nombre, :instr, :anio, :foto, :bio, 1, :orden)
        ");
        $stmt->execute([
            ':nombre' => $data['nombre'],
            ':instr'  => $instrId,
            ':anio'   => (int)$data['anio_ingreso'],
            ':foto'   => !empty($data['foto_url']) ? $data['foto_url'] : '../assets/img/tuna_oficial_grupo.jpg',
            ':bio'    => $data['biografia'] ?? null,
            ':orden'  => $nextOrder,
        ]);
        $id = (int)$this->db->lastInsertId();
        foreach ($this->getAll() as $m) {
            if ($m['id'] === $id) {
                return $m;
            }
        }
        return [];
    }

    public function update(int $id, array $data): ?array
    {
        $instrId = $this->resolveInstrumentId($data['instrumento'] ?? 'Guitarra');
        $stmt = $this->db->prepare("
            UPDATE miembros
               SET nombre = :nombre,
                   instrumento_id = :instr,
                   anio_ingreso = :anio,
                   biografia = :bio,
                   foto_url = COALESCE(NULLIF(:foto, ''), foto_url)
             WHERE id = :id AND activo = 1
        ");
        $stmt->execute([
            ':nombre' => $data['nombre'],
            ':instr'  => $instrId,
            ':anio'   => (int)$data['anio_ingreso'],
            ':bio'    => $data['biografia'] ?? null,
            ':foto'   => $data['foto_url'] ?? '',
            ':id'     => $id,
        ]);
        foreach ($this->getAll() as $m) {
            if ($m['id'] === $id) {
                return $m;
            }
        }
        return null;
    }

    public function delete(int $id): bool
    {
        $stmt = $this->db->prepare("UPDATE miembros SET activo = 0 WHERE id = :id");
        return $stmt->execute([':id' => $id]);
    }

    public function createJoinApplication(array $data): int
    {
        $instrId = $this->resolveInstrumentId($data['instrumento'] ?? 'Guitarra');
        $stmt = $this->db->prepare("
            INSERT INTO solicitudes_ingreso (nombre, email, telefono, instrumento_id, experiencia, privacidad_aceptada)
            VALUES (:nombre, :email, :tel, :instr, :exp, 1)
        ");
        $stmt->execute([
            ':nombre' => $data['nombre'],
            ':email'  => $data['email'],
            ':tel'    => $data['telefono'] ?: null,
            ':instr'  => $instrId,
            ':exp'    => $data['experiencia'] ?? null,
        ]);
        return (int)$this->db->lastInsertId();
    }

    /** Solicitudes del formulario «Únete», de la más reciente a la más antigua. */
    public function getJoinApplications(): array
    {
        return $this->db->query("
            SELECT s.id, s.nombre, s.email, IFNULL(s.telefono, '') AS telefono, IFNULL(i.nombre, '') AS instrumento,
                   IFNULL(s.experiencia, '') AS experiencia, s.estado, DATE_FORMAT(s.creado_en, '%d/%m/%Y %H:%i') AS fecha
              FROM solicitudes_ingreso s
              LEFT JOIN instrumentos i ON i.id = s.instrumento_id
             ORDER BY s.creado_en DESC, s.id DESC
        ")->fetchAll();
    }

    public function updateJoinStatus(int $id, string $status): void
    {
        $this->db->prepare("UPDATE solicitudes_ingreso SET estado = :st WHERE id = :id")->execute([':st' => $status, ':id' => $id]);
    }

    private function resolveInstrumentId(string $nameOrId): int
    {
        if (ctype_digit(trim($nameOrId))) {
            $byId = $this->db->prepare("SELECT id FROM instrumentos WHERE id = :id");
            $byId->execute([':id' => (int)$nameOrId]);
            $found = $byId->fetchColumn();
            if ($found) {
                return (int)$found;
            }
            throw new \InvalidArgumentException('El instrumento seleccionado no existe. Elige uno de la lista.');
        }
        if (!preg_match('/^[\p{L}][\p{L}\s\-]{1,49}$/u', trim($nameOrId))) {
            throw new \InvalidArgumentException('El instrumento solo puede contener letras (ej. Guitarra, Bandurria).');
        }
        $stmt = $this->db->prepare("SELECT id FROM instrumentos WHERE LOWER(nombre) = LOWER(:n) LIMIT 1");
        $stmt->execute([':n' => trim($nameOrId)]);
        $found = $stmt->fetchColumn();
        if ($found) {
            return (int)$found;
        }
        // Si es un instrumento nuevo escrito por el admin, darlo de alta limpiamente
        $ins = $this->db->prepare("INSERT INTO instrumentos (nombre, orden) VALUES (:n, 99)");
        $ins->execute([':n' => substr(trim($nameOrId), 0, 50)]);
        return (int)$this->db->lastInsertId();
    }
}
