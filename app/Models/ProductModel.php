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
                   IFNULL(SUM(o.stock), 0) AS stock_total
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
            $q = '%' . trim((string)$filters['search']) . '%';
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
                $sql .= " HAVING stock_total > 0";
            } elseif ($filters['stockStatus'] === 'low_stock') {
                $sql .= " HAVING stock_total BETWEEN 1 AND 5";
            } elseif ($filters['stockStatus'] === 'out_of_stock') {
                $sql .= " HAVING stock_total = 0";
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

        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['categoria_id'] = (int)$r['categoria_id'];
            $r['precio'] = (float)$r['precio'];
            $r['precio_anterior'] = $r['precio_anterior'] !== null ? (float)$r['precio_anterior'] : null;
            $r['valoracion'] = $r['valoracion'] !== null ? (float)$r['valoracion'] : null;
            $r['num_valoraciones'] = (int)$r['num_valoraciones'];
            $r['stock'] = (int)$r['stock_total'];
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
            $imagen = !empty($data['imagen_url']) ? trim((string)$data['imagen_url']) : '../assets/img/prod_capa.jpg';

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
        $this->db->beginTransaction();
        try {
            $catId = $this->resolveCategoryId($data['categoria'] ?? null, $id);
            $stmt = $this->db->prepare("
                UPDATE productos
                   SET nombre = :nombre,
                       descripcion = :desc,
                       categoria_id = :catId,
                       precio_anterior = IF(precio_anterior > :precioNuevo, precio_anterior, NULL),
                       precio = :precio,
                       imagen_url = COALESCE(NULLIF(:img, ''), imagen_url)
                 WHERE id = :id AND activo = 1
            ");
            $stmt->execute([
                ':nombre' => $data['nombre'],
                ':desc'   => $data['descripcion'],
                ':catId'  => $catId,
                ':precioNuevo' => $data['precio'], // si el nuevo precio alcanza al anterior, deja de ser oferta
                ':precio' => $data['precio'],
                ':img'    => $data['imagen_url'] ?? '',
                ':id'     => $id,
            ]);

            if (isset($data['stock'])) {
                $targetStock = max(0, (int)$data['stock']);
                $opts = $this->db->prepare("SELECT id, stock FROM producto_opciones WHERE producto_id = :pid ORDER BY orden ASC, id ASC");
                $opts->execute([':pid' => $id]);
                $optStock = $opts->fetchAll(\PDO::FETCH_KEY_PAIR);
                // Las opciones sin stock definido (a medida, descargas) no tienen límite y no se tocan
                $limited = array_filter($optStock, static fn($st) => $st !== null);
                $optIds = array_keys($limited ?: $optStock);

                if (empty($optIds)) {
                    $ins = $this->db->prepare("INSERT INTO producto_opciones (producto_id, nombre, stock, orden) VALUES (:pid, 'Estándar', :st, 1)");
                    $ins->execute([':pid' => $id, ':st' => $targetStock]);
                } elseif ((int)array_sum($optStock) !== $targetStock) {
                    // Solo se reparte de nuevo si cambia el total: así no se pierde el stock de cada talla
                    $per = (int)floor($targetStock / count($optIds));
                    $rem = $targetStock % count($optIds);
                    $upd = $this->db->prepare("UPDATE producto_opciones SET stock = :st WHERE id = :oid");
                    foreach ($optIds as $idx => $oid) {
                        $upd->execute([':st' => $per + ($idx === 0 ? $rem : 0), ':oid' => $oid]);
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
        $stmt = $this->db->prepare("UPDATE productos SET activo = 0 WHERE id = :id");
        return $stmt->execute([':id' => $id]);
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
