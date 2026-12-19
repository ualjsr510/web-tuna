<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Mailer;
use App\Core\Model;
use App\Core\Security;

class UserModel extends Model
{
    public function findByEmail(string $email): ?array
    {
        $stmt = $this->db->prepare("
            SELECT id, email, password_hash, rol, nombre, apellidos, dni,
                   DATE_FORMAT(fecha_nacimiento, '%Y-%m-%d') AS fecha_nacimiento,
                   telefono, direccion, ciudad, codigo_postal, provincia, activo,
                   DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro
              FROM usuarios
             WHERE LOWER(email) = LOWER(:email) AND activo = 1
             LIMIT 1
        ");
        $stmt->execute([':email' => trim($email)]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public function findByEmailAnyStatus(string $email): ?array
    {
        $stmt = $this->db->prepare("
            SELECT id, email, rol, activo
              FROM usuarios
             WHERE LOWER(email) = LOWER(:email)
             LIMIT 1
        ");
        $stmt->execute([':email' => trim($email)]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public function findById(int $id): ?array
    {
        $stmt = $this->db->prepare("
            SELECT id, email, rol, nombre, apellidos,
                   IFNULL(dni, '') AS dni,
                   IFNULL(DATE_FORMAT(fecha_nacimiento, '%Y-%m-%d'), '') AS fechaNacimiento,
                   telefono, direccion, ciudad, codigo_postal AS cp, provincia, activo,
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
                   IFNULL(u.dni, '') AS dni,
                   IFNULL(DATE_FORMAT(u.fecha_nacimiento, '%Y-%m-%d'), '') AS fechaNacimiento,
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
            INSERT INTO usuarios (email, password_hash, rol, nombre, apellidos, dni, fecha_nacimiento, telefono, direccion, ciudad, codigo_postal, provincia, privacidad_aceptada_en)
            VALUES (:email, :hash, :rol, :nombre, :apellidos, :dni, :fnac, :tel, :dir, :ciudad, :cp, :prov, NOW())
        ");
        $stmt->execute([
            ':email'     => $data['email'],
            ':hash'      => $hash,
            ':rol'       => $data['rol'] ?? 'cliente',
            ':nombre'    => $data['nombre'],
            ':apellidos' => $data['apellidos'] ?? '',
            ':dni'       => !empty($data['dni']) ? $data['dni'] : null,
            ':fnac'      => !empty($data['fecha_nacimiento']) ? $data['fecha_nacimiento'] : null,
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
                   dni = :dni,
                   fecha_nacimiento = :fnac,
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
            ':dni'       => !empty($data['dni']) ? $data['dni'] : null,
            ':fnac'      => !empty($data['fecha_nacimiento']) ? $data['fecha_nacimiento'] : null,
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

    /**
     * Envía un correo de felicitación a los clientes activos cuyo cumpleaños sea hoy
     * y que aún no hayan sido felicitados este año (idempotente mediante auditoria_seguridad).
     */
    /**
     * Igual que sendTodayBirthdayGreetings(), pero como mucho una vez al día para todo el servidor.
     * La fila de `configuracion` se reserva de forma atómica: si dos visitas llegan a la vez,
     * solo una envía las felicitaciones (afectadas: 1 al crearla, 2 al cambiar de día, 0 si ya era hoy).
     */
    public function sendTodayBirthdayGreetingsOncePerDay(): int
    {
        $claim = $this->db->prepare("
            INSERT INTO configuracion (clave, valor) VALUES ('cumpleanos_ultimo_envio', CURDATE())
            ON DUPLICATE KEY UPDATE valor = IF(valor = CURDATE(), valor, CURDATE())
        ");
        $claim->execute();
        return $claim->rowCount() > 0 ? $this->sendTodayBirthdayGreetings() : 0;
    }

    public function sendTodayBirthdayGreetings(): int
    {
        $stmt = $this->db->query("
            SELECT u.id, u.email, u.nombre, u.apellidos
              FROM usuarios u
             WHERE u.activo = 1
               AND u.rol = 'cliente'
               AND u.fecha_nacimiento IS NOT NULL
                AND (
                    (MONTH(u.fecha_nacimiento) = MONTH(CURDATE()) AND DAY(u.fecha_nacimiento) = DAY(CURDATE()))
                    OR (MONTH(CURDATE()) = 2 AND DAY(CURDATE()) = 28 AND LAST_DAY(CURDATE()) = CURDATE()
                        AND MONTH(u.fecha_nacimiento) = 2 AND DAY(u.fecha_nacimiento) = 29)
                )
               AND NOT EXISTS (
                   SELECT 1
                     FROM auditoria_seguridad a
                    WHERE a.accion = 'BIRTHDAY_GREETING'
                      AND a.usuario_id = u.id
                      AND YEAR(a.creado_en) = YEAR(CURDATE())
               )
        ");
        $clients = $stmt->fetchAll();
        $sent = 0;

        foreach ($clients as $c) {
            $uid = (int)$c['id'];
            $nombre = trim((string)$c['nombre']);
            $email = trim((string)$c['email']);
            if ($email === '') {
                continue;
            }
            $body = "¡Feliz cumpleaños, {$nombre}!\n\n"
                . "Desde la Tuna de la Facultad de Derecho de la Universidad de Almería queremos desearte un día inolvidable lleno de alegría, buena música y momentos especiales.\n\n"
                . "Gracias por formar parte de nuestra comunidad. ¡Que cumplas muchos más y que siempre te acompañe la música de la tuna!\n\n"
                . "Con todo nuestro cariño,\n"
                . "Tuna de la Facultad de Derecho de Almería\n"
                . "Edificio CAE · Universidad de Almería · Tel: 685 99 55 10";

            if (Mailer::send($email, "¡Feliz cumpleaños, {$nombre}! — Tuna de Derecho de Almería", $body)) {
                Security::audit($uid, 'BIRTHDAY_GREETING', 'usuarios', (string)$uid, "Felicitación de cumpleaños enviada a {$email}");
                $sent++;
            }
        }

        return $sent;
    }
}
