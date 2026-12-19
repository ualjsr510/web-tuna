<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Model;

class ProductModel extends Model
{
    public function getAll(array $filters = []): array
    {
        $sql = "
            SELECT p.id, p.codigo, p.nombre, p.descripcion,
                   c.id AS categoria_id, c.slug AS categoria, c.nombre AS categoria_nombre,
                   p.precio, p.precio_anterior, p.imagen_url, p.etiqueta,
                   p.valoracion, p.num_valoraciones,
                   p.en_catalogo, p.destacado_portada,
                   IFNULL(GROUP_CONCAT(o.nombre ORDER BY o.orden, o.id SEPARATOR '|'), 'Estándar') AS opciones,
                   IFNULL(SUM(o.stock), 0) AS stock_total,
                   SUM(CASE WHEN o.id IS NOT NULL AND o.stock IS NULL THEN 1 ELSE 0 END) AS num_ilimitadas
              FROM productos p
              JOIN categorias_producto c ON c.id = p.categoria_id
              LEFT JOIN producto_opciones o ON o.producto_id = p.id
             WHERE p.activo = 1
        ";
        $params = [];

        if (!empty($filters['onlyCatalog'])) {
            $sql .= " AND p.en_catalogo = 1";
        }
        if (!empty($filters['category']) && !in_array($filters['category'], ['all', 'todos'], true)) {
            $sql .= " AND c.slug = :cat";
            $params[':cat'] = $filters['category'];
        }
        if (!empty($filters['search'])) {
            $escaped = strtr(trim((string)$filters['search']), ['\\' => '\\\\', '%' => '\\%', '_' => '\\_']);
            $q = '%' . $escaped . '%';
            $sql .= " AND (p.nombre LIKE :q1 OR p.descripcion LIKE :q2 OR p.codigo LIKE :q3)";
            $params[':q1'] = $q;
            $params[':q2'] = $q;
            $params[':q3'] = $q;
        }
        if (!empty($filters['priceRange'])) {
            if ($filters['priceRange'] === '0-10') {
                $sql .= " AND p.precio <= 10";
            } elseif ($filters['priceRange'] === '10-20') {
                $sql .= " AND p.precio > 10 AND p.precio <= 20";
            } elseif ($filters['priceRange'] === '20+') {
                $sql .= " AND p.precio > 20";
            }
        }

        $sql .= " GROUP BY p.id, c.id";

        if (!empty($filters['stockStatus'])) {
            if ($filters['stockStatus'] === 'in_stock') {
                $sql .= " HAVING (stock_total > 0 OR num_ilimitadas > 0)";
            } elseif ($filters['stockStatus'] === 'low_stock') {
                $sql .= " HAVING (stock_total BETWEEN 1 AND 5 AND num_ilimitadas = 0)";
            } elseif ($filters['stockStatus'] === 'out_of_stock') {
                $sql .= " HAVING (stock_total = 0 AND num_ilimitadas = 0)";
            }
        }

        $sort = $filters['sortBy'] ?? 'orden';
        $sql .= match ($sort) {
            'price_asc'  => " ORDER BY p.precio ASC",
            'price_desc' => " ORDER BY p.precio DESC",
            'stock_asc'  => " ORDER BY stock_total ASC",
            'stock_desc' => " ORDER BY stock_total DESC",
            'name_asc'   => " ORDER BY p.nombre ASC",
            default      => " ORDER BY p.orden ASC, p.id ASC",
        };

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        $optionsByProd = [];
        if (!empty($rows)) {
            $pids = array_map(static fn($row) => (int)$row['id'], $rows);
            $inSql = implode(',', array_fill(0, count($pids), '?'));
            $optStmt = $this->db->prepare("
                SELECT id, producto_id, nombre, stock
                  FROM producto_opciones
                 WHERE producto_id IN ({$inSql})
                 ORDER BY orden ASC, id ASC
            ");
            $optStmt->execute($pids);
            foreach ($optStmt->fetchAll() as $opt) {
                $optionsByProd[(int)$opt['producto_id']][] = [
                    'id'     => (int)$opt['id'],
                    'nombre' => (string)$opt['nombre'],
                    'stock'  => $opt['stock'] !== null ? (int)$opt['stock'] : null,
                ];
            }
        }

        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['categoria_id'] = (int)$r['categoria_id'];
            $r['precio'] = (float)$r['precio'];
            $r['precio_anterior'] = $r['precio_anterior'] !== null ? (float)$r['precio_anterior'] : null;
            $r['valoracion'] = $r['valoracion'] !== null ? (float)$r['valoracion'] : null;
            $r['num_valoraciones'] = (int)$r['num_valoraciones'];
            $r['stock'] = (int)$r['stock_total'];
            $r['tiene_stock_ilimitado'] = ((int)($r['num_ilimitadas'] ?? 0)) > 0;
            $r['disponible'] = $r['stock'] > 0 || $r['tiene_stock_ilimitado'];
            $r['opciones_detalle'] = $optionsByProd[$r['id']] ?? [['id' => 0, 'nombre' => 'Estándar', 'stock' => $r['stock']]];
            $r['en_catalogo'] = (bool)$r['en_catalogo'];
            $r['destacado_portada'] = (bool)$r['destacado_portada'];
        }
        return $rows;
    }

    public function getCategories(): array
    {
        return $this->db->query("SELECT id, slug, nombre FROM categorias_producto ORDER BY orden ASC")->fetchAll();
    }

    public function getById(int $id): ?array
    {
        $all = $this->getAll();
        foreach ($all as $p) {
            if ($p['id'] === $id) {
                return $p;
            }
        }
        return null;
    }

    public function create(array $data): array
    {
        $this->db->beginTransaction();
        try {
            $catId = $this->resolveCategoryId($data['categoria'] ?? 'recuerdos');
            $nextNum = (int)$this->db->query("SELECT IFNULL(MAX(id), 0) + 1 FROM productos")->fetchColumn();
            $codigo = !empty($data['codigo']) ? trim((string)$data['codigo']) : ('prod-' . $nextNum);
            $imagen = !empty($data['imagen_url']) ? trim((string)$data['imagen_url']) : '../assets/img/logo_corporativo.svg';

            $stmt = $this->db->prepare("
                INSERT INTO productos (codigo, nombre, descripcion, categoria_id, precio, imagen_url, etiqueta, en_catalogo, orden, activo)
                VALUES (:codigo, :nombre, :desc, :catId, :precio, :img, :tag, 1, :orden, 1)
            ");
            $stmt->execute([
                ':codigo' => $codigo,
                ':nombre' => $data['nombre'],
                ':desc'   => $data['descripcion'],
                ':catId'  => $catId,
                ':precio' => $data['precio'],
                ':img'    => $imagen,
                ':tag'    => !empty($data['etiqueta']) ? $data['etiqueta'] : null,
                ':orden'  => $nextNum,
            ]);
            $prodId = (int)$this->db->lastInsertId();

            $opcionesRaw = !empty($data['opciones']) ? (string)$data['opciones'] : 'Estándar';
            $opciones = array_values(array_filter(array_map('trim', preg_split('/[|,]/', $opcionesRaw) ?: [])));
            if (empty($opciones)) {
                $opciones = ['Estándar'];
            }
            $stockTotal = max(0, (int)($data['stock'] ?? 10));
            $perOption = (int)floor($stockTotal / count($opciones));
            $remainder = $stockTotal % count($opciones);

            $optStmt = $this->db->prepare("
                INSERT INTO producto_opciones (producto_id, nombre, stock, orden)
                VALUES (:pid, :nombre, :stock, :orden)
            ");
            foreach ($opciones as $idx => $optName) {
                $optStmt->execute([
                    ':pid'    => $prodId,
                    ':nombre' => substr($optName, 0, 40),
                    ':stock'  => $perOption + ($idx === 0 ? $remainder : 0),
                    ':orden'  => $idx + 1,
                ]);
            }

            $this->db->commit();
            return $this->getById($prodId) ?? [];
        } catch (\Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    public function update(int $id, array $data): ?array
    {
        $existing = $this->getById($id);
        if (!$existing) {
            return null;
        }
        $this->db->beginTransaction();
        try {
            $catId = $this->resolveCategoryId($data['categoria'] ?? null, $id);
            $prevPrice = array_key_exists('precio_anterior', $data)
                ? ($data['precio_anterior'] !== null && (float)$data['precio_anterior'] > (float)$data['precio'] ? (float)$data['precio_anterior'] : null)
                : ($existing['precio_anterior'] !== null && (float)$existing['precio_anterior'] > (float)$data['precio'] ? (float)$existing['precio_anterior'] : null);
            $etiqueta = array_key_exists('etiqueta', $data)
                ? (trim((string)$data['etiqueta']) !== '' ? trim((string)$data['etiqueta']) : null)
                : $existing['etiqueta'];

            $stmt = $this->db->prepare("
                UPDATE productos
                   SET nombre = :nombre,
                       descripcion = :desc,
                       categoria_id = :catId,
                       precio_anterior = :precioAnt,
                       precio = :precio,
                       etiqueta = :tag,
                       imagen_url = COALESCE(NULLIF(:img, ''), imagen_url)
                 WHERE id = :id AND activo = 1
            ");
            $stmt->execute([
                ':nombre'    => $data['nombre'],
                ':desc'      => $data['descripcion'],
                ':catId'     => $catId,
                ':precioAnt' => $prevPrice,
                ':precio'    => $data['precio'],
                ':tag'       => $etiqueta,
                ':img'       => $data['imagen_url'] ?? '',
                ':id'        => $id,
            ]);

            if (!empty($data['opciones_stock']) && is_array($data['opciones_stock'])) {
                $updOpt = $this->db->prepare("UPDATE producto_opciones SET stock = :st WHERE id = :oid AND producto_id = :pid");
                foreach ($data['opciones_stock'] as $oidKey => $val) {
                    if (is_array($val)) {
                        $oid = (int)($val['id'] ?? 0);
                        $rawSt = $val['stock'] ?? null;
                    } else {
                        $oid = (int)$oidKey;
                        $rawSt = $val;
                    }
                    if ($oid <= 0) {
                        continue;
                    }
                    $stVal = ($rawSt === null || $rawSt === '') ? null : max(0, (int)$rawSt);
                    $updOpt->execute([':st' => $stVal, ':oid' => $oid, ':pid' => $id]);
                }
            } elseif (isset($data['stock'])) {
                $targetStock = max(0, (int)$data['stock']);
                $opts = $this->db->prepare("SELECT id, stock FROM producto_opciones WHERE producto_id = :pid ORDER BY orden ASC, id ASC");
                $opts->execute([':pid' => $id]);
                $optStock = $opts->fetchAll(\PDO::FETCH_KEY_PAIR);
                $limited = array_filter($optStock, static fn($st) => $st !== null);
                $optIds = array_keys($limited ?: $optStock);
                $currentSum = (int)array_sum(array_map('intval', $limited));

                if (empty($optIds)) {
                    $ins = $this->db->prepare("INSERT INTO producto_opciones (producto_id, nombre, stock, orden) VALUES (:pid, 'Estándar', :st, 1)");
                    $ins->execute([':pid' => $id, ':st' => $targetStock]);
                } elseif (count($optIds) === 1) {
                    $upd = $this->db->prepare("UPDATE producto_opciones SET stock = :st WHERE id = :oid");
                    $upd->execute([':st' => $targetStock, ':oid' => $optIds[0]]);
                } elseif ($currentSum !== $targetStock) {
                    // Ajustar proporcionalmente respetando las tallas agotadas (stock = 0) salvo que todo estuviera a 0
                    $upd = $this->db->prepare("UPDATE producto_opciones SET stock = :st WHERE id = :oid");
                    if ($currentSum > 0 && $targetStock > 0) {
                        $assigned = 0;
                        $nonZeroIds = array_values(array_filter($optIds, static fn($oid) => (int)$limited[$oid] > 0));
                        foreach ($optIds as $oid) {
                            $old = (int)($limited[$oid] ?? 0);
                            if ($old === 0) {
                                continue;
                            }
                            $scaled = (int)floor(($old / $currentSum) * $targetStock);
                            $upd->execute([':st' => $scaled, ':oid' => $oid]);
                            $assigned += $scaled;
                        }
                        $diff = $targetStock - $assigned;
                        if ($diff > 0 && !empty($nonZeroIds)) {
                            $firstId = $nonZeroIds[0];
                            $curStmt = $this->db->prepare("SELECT stock FROM producto_opciones WHERE id = :oid");
                            $curStmt->execute([':oid' => $firstId]);
                            $upd->execute([':st' => (int)$curStmt->fetchColumn() + $diff, ':oid' => $firstId]);
                        }
                    } else {
                        $per = (int)floor($targetStock / count($optIds));
                        $rem = $targetStock % count($optIds);
                        foreach ($optIds as $idx => $oid) {
                            $upd->execute([':st' => $per + ($idx === 0 ? $rem : 0), ':oid' => $oid]);
                        }
                    }
                }
            }

            $this->db->commit();
            return $this->getById($id);
        } catch (\Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    public function delete(int $id): bool
    {
        $stmt = $this->db->prepare("UPDATE productos SET activo = 0 WHERE id = :id AND activo = 1");
        $stmt->execute([':id' => $id]);
        return $stmt->rowCount() > 0;
    }

    private function resolveCategoryId(?string $slugOrId, ?int $fallbackProdId = null): int
    {
        if ($slugOrId !== null && $slugOrId !== '') {
            if (is_numeric($slugOrId)) {
                return (int)$slugOrId;
            }
            $stmt = $this->db->prepare("SELECT id FROM categorias_producto WHERE slug = :slug1 OR LOWER(nombre) = LOWER(:slug2) LIMIT 1");
            $stmt->execute([':slug1' => trim($slugOrId), ':slug2' => trim($slugOrId)]);
            $found = $stmt->fetchColumn();
            if ($found) {
                return (int)$found;
            }
        }
        if ($fallbackProdId) {
            $stmt = $this->db->prepare("SELECT categoria_id FROM productos WHERE id = :id");
            $stmt->execute([':id' => $fallbackProdId]);
            $cat = $stmt->fetchColumn();
            if ($cat) {
                return (int)$cat;
            }
        }
        return 1;
    }
}
