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
                   co.lugar AS location, co.asistentes AS guests,
                   co.horas AS hours, co.musicos AS musicians, co.desplazamiento,
                   co.presupuesto, co.estado AS status, co.observaciones AS notes,
                   co.pedido_id AS paidOrderDbId, pe.codigo AS paidOrderCode, pg.estado AS paidOrderStatus,
                   DATE_FORMAT(co.creado_en, '%d/%m/%Y') AS created
              FROM contratos co
              JOIN tipos_evento t ON t.id = co.tipo_evento_id
              LEFT JOIN pedidos pe ON pe.id = co.pedido_id
              LEFT JOIN pagos pg ON pg.pedido_id = pe.id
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
            $escapedSrv = strtr(trim((string)$filters['service']), ['\\' => '\\\\', '%' => '\\%', '_' => '\\_']);
            $sql .= " AND (t.slug = :srv OR co.evento LIKE :srvLike)";
            $params[':srv'] = $filters['service'];
            $params[':srvLike'] = '%' . $escapedSrv . '%';
        }
        if (!empty($filters['search'])) {
            $escaped = strtr(trim((string)$filters['search']), ['\\' => '\\\\', '%' => '\\%', '_' => '\\_']);
            $q = '%' . $escaped . '%';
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
            $r['guests'] = $r['guests'] !== null ? (int)$r['guests'] : null;
            $r['hours'] = (int)$r['hours'];
            $r['musicians'] = (int)$r['musicians'];
            $r['desplazamiento'] = (bool)$r['desplazamiento'];
            $r['paidOrderDbId'] = $r['paidOrderDbId'] !== null ? (int)$r['paidOrderDbId'] : null;
            $r['paidOrderCode'] = $r['paidOrderCode'] ?: null;
            $r['paidOrderStatus'] = $r['paidOrderStatus'] ?: null;
            $r['numericPrice'] = $r['presupuesto'] !== null ? (float)$r['presupuesto'] : 0.0;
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

    public function acquireDateLock(string $fecha): bool
    {
        $stmt = $this->db->prepare("SELECT GET_LOCK(:name, 5)");
        $stmt->execute([':name' => 'tuna_date_' . $fecha]);
        return (int)$stmt->fetchColumn() === 1;
    }

    public function releaseDateLock(string $fecha): void
    {
        try {
            $stmt = $this->db->prepare("SELECT RELEASE_LOCK(:name)");
            $stmt->execute([':name' => 'tuna_date_' . $fecha]);
        } catch (\Throwable $_) {
        }
    }

    /**
     * Comprueba si ya existe una reserva activa (Pendiente, Confirmado o Realizado)
     * o una actuación oficial de la Tuna en esa fecha.
     */
    public function isDateBooked(string $fecha, ?string $excludeCode = null): bool
    {
        $sql = "
            SELECT COUNT(*) FROM contratos
             WHERE fecha = :fecha
               AND estado IN ('Pendiente', 'Confirmado', 'Realizado')
        ";
        $params = [':fecha' => $fecha];
        if ($excludeCode !== null && $excludeCode !== '') {
            $sql .= " AND codigo <> :exc";
            $params[':exc'] = $excludeCode;
        }
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        if ((int)$stmt->fetchColumn() > 0) {
            return true;
        }

        $actStmt = $this->db->prepare("SELECT COUNT(*) FROM actuaciones WHERE fecha = :fecha AND publica = 1");
        $actStmt->execute([':fecha' => $fecha]);
        return (int)$actStmt->fetchColumn() > 0;
    }

    /**
     * Fechas ocupadas/solicitadas sin exponer hora ni tipo de celebraciones privadas.
     */
    public function getPublicBookedDates(): array
    {
        $stmt = $this->db->query("
            SELECT co.fecha AS date,
                   '' AS time,
                   co.estado AS status,
                   'Fecha reservada' AS serviceType
              FROM contratos co
             WHERE co.estado IN ('Pendiente', 'Confirmado', 'Realizado')
             ORDER BY co.fecha ASC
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
            ':asist'   => ($data['asistentes'] ?? null) !== null && $data['asistentes'] !== '' ? (int)$data['asistentes'] : null,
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
        $stmt->execute([':st' => $newStatus, ':cod' => $codigo]);
        return $stmt->rowCount() >= 0;
    }

    public function deleteByCode(string $codigo): bool
    {
        $chk = $this->db->prepare("SELECT id FROM contratos WHERE codigo = :cod LIMIT 1");
        $chk->execute([':cod' => $codigo]);
        if (!$chk->fetchColumn()) {
            return false;
        }
        // Cancelar/rechazar en vez de borrar físicamente para no reutilizar numeración de contratos
        $stmt = $this->db->prepare("UPDATE contratos SET estado = 'Rechazado' WHERE codigo = :cod");
        return $stmt->execute([':cod' => $codigo]);
    }

    public static function normalizeServiceSlug(string $service): ?string
    {
        $clean = mb_strtolower(trim($service), 'UTF-8');
        return match ($clean) {
            'serenata', 'serenata romántica', 'ronda' => 'serenata',
            'boda', 'boda y recepción' => 'boda',
            'privado', 'evento', 'evento privado / celebración', 'evento privado' => 'privado',
            'academico', 'académico', 'acto académico institucional', 'acto académico' => 'academico',
            'certamen', 'certamen / pasacalles' => 'certamen',
            default => null,
        };
    }

    private function resolveEventTypeId(string $service): int
    {
        $norm = self::normalizeServiceSlug($service) ?? mb_strtolower(trim($service), 'UTF-8');
        $stmt = $this->db->prepare("SELECT id FROM tipos_evento WHERE slug = :s OR LOWER(nombre) LIKE :like LIMIT 1");
        $stmt->execute([':s' => $norm, ':like' => '%' . $norm . '%']);
        $found = $stmt->fetchColumn();
        if ($found) {
            return (int)$found;
        }
        if (str_contains($norm, 'boda')) return 2;
        if (str_contains($norm, 'certam')) return 4;
        if (str_contains($norm, 'academ') || str_contains($norm, 'académ')) return 5;
        if (str_contains($norm, 'serenata') || str_contains($norm, 'ronda')) return 1;
        return 3;
    }

    private function resolveEventLabel(string $rawService, int $tipoId): string
    {
        $stmt = $this->db->prepare("SELECT nombre FROM tipos_evento WHERE id = :id");
        $stmt->execute([':id' => $tipoId]);
        $fromDb = $stmt->fetchColumn();
        if ($fromDb) {
            return (string)$fromDb;
        }
        return $rawService !== '' ? mb_substr($rawService, 0, 100) : 'Actuación en directo';
    }
}
