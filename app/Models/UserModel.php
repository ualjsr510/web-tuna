<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Model;
use App\Core\Security;

class UserModel extends Model
{
    public function findByEmail(string $email): ?array
    {
        $stmt = $this->db->prepare("
            SELECT id, email, password_hash, rol, nombre, apellidos, telefono,
                   direccion, ciudad, codigo_postal, provincia, activo,
                   DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro
              FROM usuarios
             WHERE LOWER(email) = LOWER(:email) AND activo = 1
             LIMIT 1
        ");
        $stmt->execute([':email' => trim($email)]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public function findById(int $id): ?array
    {
        $stmt = $this->db->prepare("
            SELECT id, email, rol, nombre, apellidos, telefono,
                   direccion, ciudad, codigo_postal AS cp, provincia, activo,
                   DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fechaRegistro
              FROM usuarios
             WHERE id = :id AND activo = 1
        ");
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        if ($row) {
            $row['id'] = (int)$row['id'];
        }
        return $row ?: null;
    }

    public function getAllForClientSync(array $filters = []): array
    {
        $sql = "
            SELECT u.id, u.email, u.rol, u.nombre, u.apellidos,
                   IFNULL(u.telefono, '') AS telefono,
                   IFNULL(u.direccion, '') AS direccion,
                   IFNULL(u.ciudad, 'Almería') AS ciudad,
                   IFNULL(u.codigo_postal, '04001') AS cp,
                   DATE_FORMAT(u.fecha_registro, '%Y-%m-%d') AS fechaRegistro,
                   (SELECT COUNT(*) FROM contratos c WHERE c.usuario_id = u.id) AS numContratos,
                   (SELECT COUNT(*) FROM pedidos p WHERE p.usuario_id = u.id) AS numPedidos
              FROM usuarios u
             WHERE u.activo = 1
        ";
        $params = [];

        if (!empty($filters['rol'])) {
            $sql .= " AND u.rol = :rol";
            $params[':rol'] = $filters['rol'];
        }
        if (!empty($filters['search'])) {
            $q = '%' . trim((string)$filters['search']) . '%';
            $sql .= " AND (CONCAT(u.nombre, ' ', u.apellidos) LIKE :q1 OR u.email LIKE :q2 OR u.telefono LIKE :q3)";
            $params[':q1'] = $q;
            $params[':q2'] = $q;
            $params[':q3'] = $q;
        }

        $sort = $filters['sortBy'] ?? 'recent';
        $sql .= match ($sort) {
            'name_asc'  => " ORDER BY u.nombre ASC, u.apellidos ASC",
            'orders'    => " ORDER BY numPedidos DESC, u.id ASC",
            'contracts' => " ORDER BY numContratos DESC, u.id ASC",
            default     => " ORDER BY u.id ASC",
        };

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['numContratos'] = (int)$r['numContratos'];
            $r['numPedidos'] = (int)$r['numPedidos'];
        }
        return $rows;
    }

    public function create(array $data): array
    {
        $hash = Security::hashPassword((string)$data['password']);
        $stmt = $this->db->prepare("
            INSERT INTO usuarios (email, password_hash, rol, nombre, apellidos, telefono, direccion, ciudad, codigo_postal, provincia, privacidad_aceptada_en)
            VALUES (:email, :hash, :rol, :nombre, :apellidos, :tel, :dir, :ciudad, :cp, :prov, NOW())
        ");
        $stmt->execute([
            ':email'     => $data['email'],
            ':hash'      => $hash,
            ':rol'       => $data['rol'] ?? 'cliente',
            ':nombre'    => $data['nombre'],
            ':apellidos' => $data['apellidos'] ?? '',
            ':tel'       => $data['telefono'] ?: null,
            ':dir'       => !empty($data['direccion']) ? $data['direccion'] : null,
            ':ciudad'    => !empty($data['ciudad']) ? $data['ciudad'] : 'Almería',
            ':cp'        => !empty($data['cp']) ? $data['cp'] : '04001',
            ':prov'      => !empty($data['provincia']) ? $data['provincia'] : 'Almería',
        ]);
        $id = (int)$this->db->lastInsertId();
        return $this->findById($id) ?? [];
    }

    public function updateProfile(int $id, array $data): bool
    {
        $stmt = $this->db->prepare("
            UPDATE usuarios
               SET nombre = :nombre,
                   apellidos = :apellidos,
                   email = :email,
                   telefono = :tel,
                   direccion = :dir,
                   ciudad = :ciudad,
                   codigo_postal = :cp
             WHERE id = :id AND activo = 1
        ");
        return $stmt->execute([
            ':nombre'    => $data['nombre'],
            ':apellidos' => $data['apellidos'] ?? '',
            ':email'     => $data['email'],
            ':tel'       => $data['telefono'] ?: null,
            ':dir'       => !empty($data['direccion']) ? $data['direccion'] : null,
            ':ciudad'    => !empty($data['ciudad']) ? $data['ciudad'] : 'Almería',
            ':cp'        => !empty($data['cp']) ? $data['cp'] : '04001',
            ':id'        => $id,
        ]);
    }

    public function updatePassword(int $id, string $newPlainPassword): bool
    {
        $hash = Security::hashPassword($newPlainPassword);
        $stmt = $this->db->prepare("UPDATE usuarios SET password_hash = :hash WHERE id = :id AND activo = 1");
        return $stmt->execute([':hash' => $hash, ':id' => $id]);
    }

    public function getPasswordHashById(int $id): ?string
    {
        $stmt = $this->db->prepare("SELECT password_hash FROM usuarios WHERE id = :id AND activo = 1");
        $stmt->execute([':id' => $id]);
        $val = $stmt->fetchColumn();
        return $val !== false ? (string)$val : null;
    }

    public function touchLastAccess(int $id): void
    {
        $stmt = $this->db->prepare("UPDATE usuarios SET ultimo_acceso = NOW() WHERE id = :id");
        $stmt->execute([':id' => $id]);
    }

    public function softDeleteClient(int $id): bool
    {
        $stmt = $this->db->prepare("UPDATE usuarios SET activo = 0 WHERE id = :id AND rol = 'cliente'");
        return $stmt->execute([':id' => $id]);
    }
}
