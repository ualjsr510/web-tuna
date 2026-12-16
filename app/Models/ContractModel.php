<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Model;

class ContractModel extends Model
{
    public function getAll(array $filters = []): array
    {
        $sql = "
            SELECT co.id AS dbId, co.codigo AS id, co.usuario_id AS userId,
                   co.contacto_nombre AS clientName, co.contacto_email AS email,
                   IFNULL(co.contacto_telefono, '') AS phone,
                   co.evento AS service, t.slug AS serviceSlug, t.nombre AS serviceTypeName,
                   co.fecha AS date, DATE_FORMAT(co.hora, '%H:%i') AS time,
                   co.lugar AS location, IFNULL(co.asistentes, 50) AS guests,
                   co.horas AS hours, co.musicos AS musicians, co.desplazamiento,
                   co.presupuesto, co.estado AS status, co.observaciones AS notes,
                   DATE_FORMAT(co.creado_en, '%d/%m/%Y') AS created
              FROM contratos co
              JOIN tipos_evento t ON t.id = co.tipo_evento_id
             WHERE 1 = 1
        ";
        $params = [];

        if (!empty($filters['userId'])) {
            $sql .= " AND co.usuario_id = :uid";
            $params[':uid'] = (int)$filters['userId'];
        }
        if (!empty($filters['status']) && $filters['status'] !== 'all') {
            $sql .= " AND co.estado = :st";
            $params[':st'] = $filters['status'];
        }
        if (!empty($filters['service']) && $filters['service'] !== 'all') {
            $sql .= " AND (t.slug = :srv OR co.evento LIKE :srvLike)";
            $params[':srv'] = $filters['service'];
            $params[':srvLike'] = '%' . $filters['service'] . '%';
        }
        if (!empty($filters['search'])) {
            $q = '%' . trim((string)$filters['search']) . '%';
            $sql .= " AND (co.codigo LIKE :q1 OR co.contacto_nombre LIKE :q2 OR co.lugar LIKE :q3 OR co.evento LIKE :q4)";
            $params[':q1'] = $q;
            $params[':q2'] = $q;
            $params[':q3'] = $q;
            $params[':q4'] = $q;
        }

        $sort = $filters['sortBy'] ?? 'recent';
        $sql .= match ($sort) {
            'date_asc'  => " ORDER BY co.fecha ASC",
            'date_desc' => " ORDER BY co.fecha DESC",
            default     => " ORDER BY co.creado_en DESC, co.id DESC",
        };

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        foreach ($rows as &$r) {
            $r['dbId'] = (int)$r['dbId'];
            $r['userId'] = $r['userId'] !== null ? (int)$r['userId'] : null;
            $r['guests'] = (int)$r['guests'];
            $r['hours'] = (int)$r['hours'];
            $r['musicians'] = (int)$r['musicians'];
            $r['price'] = $r['presupuesto'] !== null
                ? number_format((float)$r['presupuesto'], 2, ',', '') . ' €'
                : 'A convenir';
        }
        return $rows;
    }

    /** Solicitudes de un mismo correo que siguen pendientes de confirmar (límite antispam). */
    public function countPendingByEmail(string $email): int
    {
        $stmt = $this->db->prepare("
            SELECT COUNT(*) FROM contratos
             WHERE LOWER(contacto_email) = LOWER(:email) AND estado = 'Pendiente' AND fecha >= CURDATE()
        ");
        $stmt->execute([':email' => $email]);
        return (int)$stmt->fetchColumn();
    }

    /**
     * Comprueba si ya existe una reserva activa (Pendiente, Confirmado o Realizado) en esa fecha.
     */
    public function isDateBooked(string $fecha): bool
    {
        $stmt = $this->db->prepare("
            SELECT COUNT(*) FROM contratos
             WHERE fecha = :fecha
               AND estado IN ('Pendiente', 'Confirmado', 'Realizado')
        ");
        $stmt->execute([':fecha' => $fecha]);
        return (int)$stmt->fetchColumn() > 0;
    }

    /**
     * Fechas ocupadas/solicitadas sin datos personales (para calendario público de disponibilidad).
     */
    public function getPublicBookedDates(): array
    {
        $stmt = $this->db->query("
            SELECT co.fecha AS date,
                   DATE_FORMAT(co.hora, '%H:%i') AS time,
                   co.estado AS status,
                   t.nombre AS serviceType
              FROM contratos co
              JOIN tipos_evento t ON t.id = co.tipo_evento_id
             WHERE co.estado IN ('Pendiente', 'Confirmado', 'Realizado')
             ORDER BY co.fecha ASC, co.hora ASC
        ");
        return $stmt->fetchAll();
    }

    public function getByCode(string $codigo): ?array
    {
        $all = $this->getAll(['search' => $codigo]);
        foreach ($all as $c) {
            if ($c['id'] === $codigo) {
                return $c;
            }
        }
        return null;
    }

    public function create(array $data): array
    {
        $tipoId = $this->resolveEventTypeId((string)($data['service'] ?? 'serenata'));
        $eventoLabel = $this->resolveEventLabel((string)($data['service'] ?? ''), $tipoId);

        $presupuesto = null;
        if (isset($data['presupuesto']) && is_numeric($data['presupuesto'])) {
            $presupuesto = (float)$data['presupuesto'];
        } elseif (!empty($data['price']) && preg_match('/(\d+(?:[.,]\d+)?)/', (string)$data['price'], $m)) {
            $presupuesto = (float)str_replace(',', '.', $m[1]);
        }

        $stmt = $this->db->prepare("
            INSERT INTO contratos (
                usuario_id, tipo_evento_id, evento, contacto_nombre, contacto_email, contacto_telefono,
                fecha, hora, lugar, asistentes, horas, musicos, desplazamiento, presupuesto, observaciones, estado, condiciones_aceptadas
            ) VALUES (
                :uid, :tid, :evento, :cnombre, :cemail, :ctel,
                :fecha, :hora, :lugar, :asist, :horas, :musicos, :desp, :pres, :obs, 'Pendiente', 1
            )
        ");
        $stmt->execute([
            ':uid'     => $data['usuario_id'] ?? null,
            ':tid'     => $tipoId,
            ':evento'  => $eventoLabel,
            ':cnombre' => $data['contacto_nombre'],
            ':cemail'  => $data['contacto_email'],
            ':ctel'    => $data['contacto_telefono'] ?: null,
            ':fecha'   => $data['fecha'],
            ':hora'    => !empty($data['hora']) ? $data['hora'] : '20:00',
            ':lugar'   => $data['lugar'],
            ':asist'   => (int)($data['asistentes'] ?? 50),
            ':horas'   => max(1, min(8, (int)($data['horas'] ?? 1))),
            ':musicos' => max(1, min(40, (int)($data['musicos'] ?? 6))),
            ':desp'    => !empty($data['desplazamiento']) ? 1 : 0,
            ':pres'    => $presupuesto,
            ':obs'     => $data['observaciones'] ?? '',
        ]);
        $newId = (int)$this->db->lastInsertId();
        $codeStmt = $this->db->prepare("SELECT codigo FROM contratos WHERE id = :id");
        $codeStmt->execute([':id' => $newId]);
        $codigo = (string)$codeStmt->fetchColumn();
        return $this->getByCode($codigo) ?? ['id' => $codigo];
    }

    public function updateStatus(string $codigo, string $newStatus): bool
    {
        $stmt = $this->db->prepare("UPDATE contratos SET estado = :st WHERE codigo = :cod");
        return $stmt->execute([':st' => $newStatus, ':cod' => $codigo]);
    }

    public function deleteByCode(string $codigo): bool
    {
        $stmt = $this->db->prepare("DELETE FROM contratos WHERE codigo = :cod");
        return $stmt->execute([':cod' => $codigo]);
    }

    private function resolveEventTypeId(string $service): int
    {
        $clean = strtolower(trim($service));
        $stmt = $this->db->prepare("SELECT id FROM tipos_evento WHERE slug = :s OR LOWER(nombre) LIKE :like LIMIT 1");
        $stmt->execute([':s' => $clean, ':like' => '%' . $clean . '%']);
        $found = $stmt->fetchColumn();
        if ($found) {
            return (int)$found;
        }
        if (str_contains($clean, 'boda')) return 2;
        if (str_contains($clean, 'certamen')) return 4;
        if (str_contains($clean, 'academ')) return 5;
        if (str_contains($clean, 'serenata') || str_contains($clean, 'ronda')) return 1;
        return 3;
    }

    private function resolveEventLabel(string $rawService, int $tipoId): string
    {
        $slugs = ['serenata', 'boda', 'privado', 'certamen', 'academico'];
        if ($rawService !== '' && !in_array(strtolower($rawService), $slugs, true)) {
            return substr($rawService, 0, 100);
        }
        $stmt = $this->db->prepare("SELECT nombre FROM tipos_evento WHERE id = :id");
        $stmt->execute([':id' => $tipoId]);
        return (string)($stmt->fetchColumn() ?: 'Actuación en directo');
    }
}
