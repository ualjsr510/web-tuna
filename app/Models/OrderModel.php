<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Model;
use App\Core\Security;
use RuntimeException;

class OrderModel extends Model
{
    /** Unidades máximas de un mismo artículo por pedido (igual que el selector de cantidad de la tienda) */
    public const MAX_QTY_PER_LINE = 10;

    /**
     * Obtiene pedidos enriquecidos con sus líneas (`pedido_lineas`), pago (`pagos`),
     * factura (`facturas`) y devolución (`devoluciones`), aplicando filtros multicriterio.
     */
    public function getAll(array $filters = []): array
    {
        $sql = "
            SELECT p.id AS dbId, p.codigo AS id, p.usuario_id AS userId,
                   p.cliente_nombre AS clientName, p.cliente_email AS clientEmail, p.cliente_telefono AS clientPhone,
                   DATE_FORMAT(p.creado_en, '%Y-%m-%d') AS date,
                   p.subtotal, p.gastos_envio AS shipping, p.total, p.estado AS status,
                   p.metodo_pago AS paymentMethod, p.modalidad_entrega AS deliveryMode,
                   CONCAT(p.envio_direccion, ', ', p.envio_cp, ' ', p.envio_ciudad) AS address,
                   p.envio_destinatario, p.envio_telefono, p.envio_direccion,
                   p.envio_cp, p.envio_ciudad, p.envio_provincia, IFNULL(p.notas_entrega, '') AS notes
              FROM pedidos p
             WHERE 1 = 1
        ";
        $params = [];

        if (!empty($filters['userId'])) {
            $sql .= " AND p.usuario_id = :uid";
            $params[':uid'] = (int)$filters['userId'];
        }
        if (!empty($filters['status']) && $filters['status'] !== 'all') {
            $sql .= " AND p.estado = :st";
            $params[':st'] = $filters['status'];
        }
        if (!empty($filters['method']) && $filters['method'] !== 'all') {
            $sql .= " AND p.metodo_pago = :met";
            $params[':met'] = $filters['method'];
        }
        if (!empty($filters['search'])) {
            $q = '%' . trim((string)$filters['search']) . '%';
            $sql .= " AND (p.codigo LIKE :q1 OR p.cliente_nombre LIKE :q2 OR p.cliente_email LIKE :q3 OR p.envio_ciudad LIKE :q4)";
            $params[':q1'] = $q;
            $params[':q2'] = $q;
            $params[':q3'] = $q;
            $params[':q4'] = $q;
        }

        $sort = $filters['sortBy'] ?? 'recent';
        $sql .= match ($sort) {
            'total_desc' => " ORDER BY p.total DESC, p.id DESC",
            'total_asc'  => " ORDER BY p.total ASC, p.id DESC",
            'oldest'     => " ORDER BY p.creado_en ASC, p.id ASC",
            default      => " ORDER BY p.creado_en DESC, p.id DESC",
        };

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $orders = $stmt->fetchAll();
        if (empty($orders)) {
            return [];
        }

        $ids = array_map(fn($o) => (int)$o['dbId'], $orders);
        $inPlaceholders = implode(',', array_fill(0, count($ids), '?'));

        // 1. Cargar líneas de pedido
        $lineStmt = $this->db->prepare("
            SELECT id, pedido_id, producto_id, nombre_producto AS name, opcion AS size,
                   precio_unitario AS price, cantidad AS qty, importe
              FROM pedido_lineas
             WHERE pedido_id IN ({$inPlaceholders})
             ORDER BY id ASC
        ");
        $lineStmt->execute($ids);
        $linesByOrder = [];
        foreach ($lineStmt->fetchAll() as $l) {
            $pid = (int)$l['pedido_id'];
            $linesByOrder[$pid][] = [
                'lineId'    => (int)$l['id'],
                'productId' => $l['producto_id'] !== null ? (int)$l['producto_id'] : null,
                'name'      => $l['name'],
                'size'      => $l['size'] ?: 'Estándar',
                'price'     => (float)$l['price'],
                'qty'       => (int)$l['qty'],
            ];
        }

        // 2. Cargar pagos asociados
        $payStmt = $this->db->prepare("
            SELECT pedido_id, metodo, importe, referencia_pasarela, mascara_medio, estado,
                   DATE_FORMAT(pagado_en, '%Y-%m-%d %H:%i') AS pagado_en
              FROM pagos
             WHERE pedido_id IN ({$inPlaceholders})
        ");
        $payStmt->execute($ids);
        $paymentsByOrder = [];
        foreach ($payStmt->fetchAll() as $pay) {
            $paymentsByOrder[(int)$pay['pedido_id']] = [
                'method'    => $pay['metodo'],
                'amount'    => (float)$pay['importe'],
                'reference' => $pay['referencia_pasarela'],
                'masked'    => $pay['mascara_medio'],
                'status'    => $pay['estado'],
                'paidAt'    => $pay['pagado_en'],
            ];
        }

        // 3. Cargar facturas asociadas
        $invStmt = $this->db->prepare("
            SELECT pedido_id, numero_factura, cliente_dni, direccion_fiscal, base_imponible, iva_porcentaje, iva_importe, gastos_envio, total,
                   DATE_FORMAT(emitida_en, '%Y-%m-%d %H:%i') AS emitida_en
              FROM facturas
             WHERE pedido_id IN ({$inPlaceholders})
        ");
        $invStmt->execute($ids);
        $invoicesByOrder = [];
        foreach ($invStmt->fetchAll() as $inv) {
            $invoicesByOrder[(int)$inv['pedido_id']] = [
                'invoiceNumber' => $inv['numero_factura'],
                'clientDni'     => $inv['cliente_dni'] ?? '',
                'fiscalAddress' => $inv['direccion_fiscal'] ?? '',
                'taxBase'       => (float)$inv['base_imponible'],
                'vatRate'       => (float)$inv['iva_porcentaje'],
                'vatAmount'     => (float)$inv['iva_importe'],
                'shipping'      => (float)$inv['gastos_envio'],
                'total'         => (float)$inv['total'],
                'issuedAt'      => $inv['emitida_en'],
            ];
        }

        // 4. Cargar devoluciones si existen
        $retStmt = $this->db->prepare("
            SELECT d.id, d.pedido_id, d.motivo, d.comentarios,
                   GROUP_CONCAT(pl.nombre_producto SEPARATOR ', ') AS items_str
              FROM devoluciones d
              LEFT JOIN devolucion_lineas dl ON dl.devolucion_id = d.id
              LEFT JOIN pedido_lineas pl ON pl.id = dl.pedido_linea_id
             WHERE d.pedido_id IN ({$inPlaceholders})
             GROUP BY d.id
        ");
        $retStmt->execute($ids);
        $returnsByOrder = [];
        foreach ($retStmt->fetchAll() as $ret) {
            $returnsByOrder[(int)$ret['pedido_id']] = [
                'reason'   => $ret['motivo'],
                'comments' => $ret['comentarios'],
                'items'    => $ret['items_str'] ? explode(', ', $ret['items_str']) : [],
            ];
        }

        foreach ($orders as &$o) {
            $dbId = (int)$o['dbId'];
            $o['dbId'] = $dbId;
            $o['userId'] = $o['userId'] !== null ? (int)$o['userId'] : null;
            $o['subtotal'] = (float)$o['subtotal'];
            $o['shipping'] = (float)$o['shipping'];
            $o['total'] = (float)$o['total'];
            $o['items'] = $linesByOrder[$dbId] ?? [];
            $o['payment'] = $paymentsByOrder[$dbId] ?? null;
            $o['invoice'] = $invoicesByOrder[$dbId] ?? null;
            $o['returnRequest'] = $returnsByOrder[$dbId] ?? null;
        }
        return $orders;
    }

    public function getByCode(string $codigo): ?array
    {
        $all = $this->getAll(['search' => $codigo]);
        foreach ($all as $o) {
            if ($o['id'] === $codigo) {
                return $o;
            }
        }
        return null;
    }

    /**
     * Proceso de pago del carrito y anotación atómica de la venta en las diferentes tablas de MySQL:
     *  1. `pedidos` (cabecera de pedido, código PED-2026-XXX por trigger)
     *  2. `pedido_lineas` (detalle de artículos comprados)
     *  3. `producto_opciones` (descuento real de stock mediante trigger `trg_pl_stock`)
     *  4. `pagos` (registro de la transacción de pago y medio enmascarado)
     *  5. `facturas` (registro fiscal con desglose de base imponible + IVA 21%)
     *  6. `usuarios` (actualización de dirección habitual si procede)
     *  7. `auditoria_seguridad` (trazabilidad de venta)
     */
    public function createCheckoutTransaction(array $payload): array
    {
        $items = $payload['items'] ?? [];
        if (empty($items) || !is_array($items)) {
            throw new RuntimeException('La cesta de la compra está vacía.');
        }

        $this->db->beginTransaction();
        try {
            $resolvedLines = [];
            $subtotal = 0.0;
            $hasPhysicalProducts = false;
            $createdContracts = [];
            $cartContractDates = [];
            $contractModel = null;

            foreach ($items as $item) {
                $isContract = (($item['type'] ?? '') === 'contract') || !empty($item['contractData']);
                if ($isContract) {
                    $cData = is_array($item['contractData'] ?? null) ? $item['contractData'] : [];
                    $service = trim((string)($cData['service'] ?? 'boda'));
                    $fecha   = trim((string)($cData['date'] ?? ''));
                    $hora    = trim((string)($cData['time'] ?? '20:00')) ?: '20:00';
                    $lugar   = trim((string)($cData['location'] ?? ''));
                    $guests  = max(1, min(5000, (int)($cData['guests'] ?? 50)));
                    $hours   = max(1, min(8, (int)($cData['hours'] ?? 1)));
                    $musicians = max(3, min(25, (int)($cData['musicians'] ?? 6)));
                    $displacement = !empty($cData['displacement']);
                    $notes   = trim((string)($cData['notes'] ?? ''));

                    $dt = \DateTime::createFromFormat('!Y-m-d', $fecha);
                    $today = new \DateTime('today');
                    $maxDate = (new \DateTime('today'))->modify('+2 years');
                    if (!$dt || $dt->format('Y-m-d') !== $fecha || $dt < $today || $dt > $maxDate) {
                        throw new \InvalidArgumentException('La fecha de la contratación incluida en la cesta no es válida o ya ha pasado.');
                    }
                    if (mb_strlen($lugar) < 3) {
                        throw new \InvalidArgumentException('Indica un lugar válido para la contratación incluida en la cesta.');
                    }
                    if (in_array($fecha, $cartContractDates, true)) {
                        throw new RuntimeException("Ya has incluido una contratación para el día {$fecha} en esta misma cesta.");
                    }

                    $contractModel ??= new ContractModel();
                    if ($contractModel->isDateBooked($fecha)) {
                        throw new RuntimeException("La fecha {$fecha} ya está reservada. Elimínala de la cesta o elige otro día.");
                    }

                    $unitPrice = self::calculateContractPrice($service, $hours, $musicians, $displacement);
                    $createdContract = $contractModel->create([
                        'usuario_id'        => $payload['usuario_id'] ?? null,
                        'service'           => $service,
                        'contacto_nombre'   => !empty($cData['clientName']) ? (string)$cData['clientName'] : $payload['cliente_nombre'],
                        'contacto_email'    => !empty($cData['email']) ? (string)$cData['email'] : $payload['cliente_email'],
                        'contacto_telefono' => !empty($cData['phone']) ? (string)$cData['phone'] : $payload['cliente_telefono'],
                        'fecha'             => $fecha,
                        'hora'              => $hora,
                        'lugar'             => $lugar,
                        'asistentes'        => $guests,
                        'horas'             => $hours,
                        'musicos'           => $musicians,
                        'desplazamiento'    => $displacement,
                        'presupuesto'       => $unitPrice,
                        'observaciones'     => $notes,
                    ]);
                    $createdContracts[] = $createdContract;
                    $cartContractDates[] = $fecha;

                    $fechaEs = date('d/m/Y', (int)strtotime($fecha));
                    $lineName = mb_substr("Contratación: {$createdContract['service']} ({$fechaEs}) [{$createdContract['id']}]", 0, 150);
                    $lineOpt  = mb_substr("{$hora} · {$lugar}", 0, 40);

                    $subtotal += $unitPrice;
                    $resolvedLines[] = [
                        'producto_id' => null,
                        'opcion_id'   => null,
                        'nombre'      => $lineName,
                        'opcion'      => $lineOpt,
                        'precio'      => $unitPrice,
                        'cantidad'    => 1,
                    ];
                    continue;
                }

                $hasPhysicalProducts = true;
                $qty = (int)($item['qty'] ?? 1);
                if ($qty < 1 || $qty > self::MAX_QTY_PER_LINE) {
                    throw new \InvalidArgumentException('La cantidad de cada artículo debe estar entre 1 y ' . self::MAX_QTY_PER_LINE . ' unidades.');
                }
                $prodRow = $this->resolveProductRow($item);
                $optRow = $this->resolveProductOption((int)$prodRow['id'], (string)($item['size'] ?? ''));

                if ($optRow && $optRow['stock'] !== null && (int)$optRow['stock'] < $qty) {
                    throw new RuntimeException(
                        sprintf('Stock insuficiente para «%s» (%s): disponibles %d uds.', $prodRow['nombre'], $optRow['nombre'], (int)$optRow['stock'])
                    );
                }

                $unitPrice = (float)$prodRow['precio'];
                $subtotal += $unitPrice * $qty;
                $resolvedLines[] = [
                    'producto_id' => (int)$prodRow['id'],
                    'opcion_id'   => $optRow ? (int)$optRow['id'] : null,
                    'nombre'      => $prodRow['nombre'],
                    'opcion'      => $optRow ? $optRow['nombre'] : ((string)($item['size'] ?? 'Estándar')),
                    'precio'      => $unitPrice,
                    'cantidad'    => $qty,
                ];
            }

            $subtotal = round($subtotal, 2);
            $modalidad = ($payload['modalidad_entrega'] ?? 'domicilio') === 'recogida' ? 'recogida' : 'domicilio';
            $shipping = (!$hasPhysicalProducts || $modalidad === 'recogida' || $subtotal > 40.0) ? 0.00 : 4.50;
            $total = round($subtotal + $shipping, 2);

            $metodoPago = $payload['metodo_pago'];
            $prefixRef = match ($metodoPago) {
                'Bizum'         => 'BZM',
                'Transferencia' => 'TRF',
                default         => 'TXN',
            };
            $referenciaPago = sprintf('%s-%s-%s', $prefixRef, date('Y'), strtoupper(substr(bin2hex(random_bytes(3)), 0, 5)));
            $estadoPedido = $metodoPago === 'Transferencia' ? 'Pendiente' : 'En preparación';
            $estadoPago = $metodoPago === 'Transferencia' ? 'Pendiente' : 'Completado';

            // 1. Insertar cabecera en `pedidos`
            $insOrder = $this->db->prepare("
                INSERT INTO pedidos (
                    usuario_id, cliente_nombre, cliente_email, cliente_telefono,
                    envio_destinatario, envio_telefono, envio_direccion, envio_cp, envio_ciudad, envio_provincia,
                    modalidad_entrega, notas_entrega, metodo_pago, referencia_pago,
                    subtotal, gastos_envio, estado
                ) VALUES (
                    :uid, :cnombre, :cemail, :ctel,
                    :dest, :etel, :edir, :ecp, :eciudad, :eprov,
                    :mod, :notas, :metodo, :ref,
                    :sub, :env, :estado
                )
            ");
            $insOrder->execute([
                ':uid'     => $payload['usuario_id'] ?? null,
                ':cnombre' => $payload['cliente_nombre'],
                ':cemail'  => $payload['cliente_email'],
                ':ctel'    => $payload['cliente_telefono'],
                ':dest'    => $payload['envio_destinatario'],
                ':etel'    => $payload['envio_telefono'],
                ':edir'    => $payload['envio_direccion'],
                ':ecp'     => $payload['envio_cp'],
                ':eciudad' => $payload['envio_ciudad'],
                ':eprov'   => $payload['envio_provincia'] ?: 'Almería',
                ':mod'     => $modalidad,
                ':notas'   => !empty($payload['notas_entrega']) ? $payload['notas_entrega'] : null,
                ':metodo'  => $metodoPago,
                ':ref'     => $referenciaPago,
                ':sub'     => $subtotal,
                ':env'     => $shipping,
                ':estado'  => $estadoPedido,
            ]);
            $pedidoId = (int)$this->db->lastInsertId();

            // 2. Insertar líneas en `pedido_lineas` (el trigger `trg_pl_stock` descuenta stock en `producto_opciones`)
            $insLine = $this->db->prepare("
                INSERT INTO pedido_lineas (pedido_id, producto_id, opcion_id, nombre_producto, opcion, precio_unitario, cantidad)
                VALUES (:pid, :prodId, :optId, :nombre, :opcion, :precio, :cant)
            ");
            foreach ($resolvedLines as $line) {
                $insLine->execute([
                    ':pid'    => $pedidoId,
                    ':prodId' => $line['producto_id'],
                    ':optId'  => $line['opcion_id'],
                    ':nombre' => $line['nombre'],
                    ':opcion' => $line['opcion'],
                    ':precio' => $line['precio'],
                    ':cant'   => $line['cantidad'],
                ]);
            }

            // 3. Insertar registro en `pagos`
            $insPay = $this->db->prepare("
                INSERT INTO pagos (pedido_id, metodo, importe, moneda, referencia_pasarela, mascara_medio, estado)
                VALUES (:pid, :metodo, :importe, 'EUR', :ref, :mascara, :estado)
            ");
            $insPay->execute([
                ':pid'     => $pedidoId,
                ':metodo'  => $metodoPago,
                ':importe' => $total,
                ':ref'     => $referenciaPago,
                ':mascara' => $payload['mascara_medio'] ?? null,
                ':estado'  => $estadoPago,
            ]);

            // 4. Insertar registro en `facturas`
            $numFactura = sprintf('FAC-%s-%04d', date('Y'), $pedidoId);
            $baseImponible = round($subtotal / 1.21, 2);
            $ivaImporte = round($subtotal - $baseImponible, 2);
            $dirFiscal = sprintf('%s, %s %s', $payload['envio_direccion'], $payload['envio_cp'], $payload['envio_ciudad']);

            $insInv = $this->db->prepare("
                INSERT INTO facturas (numero_factura, pedido_id, cliente_nombre, cliente_dni, cliente_email, direccion_fiscal, base_imponible, iva_porcentaje, iva_importe, gastos_envio, total)
                VALUES (:num, :pid, :cnombre, :cdni, :cemail, :dir, :base, 21.00, :iva, :envio, :total)
            ");
            $insInv->execute([
                ':num'     => $numFactura,
                ':pid'     => $pedidoId,
                ':cnombre' => $payload['cliente_nombre'],
                ':cdni'    => !empty($payload['cliente_dni']) ? $payload['cliente_dni'] : null,
                ':cemail'  => $payload['cliente_email'],
                ':dir'     => $dirFiscal,
                ':base'    => $baseImponible,
                ':iva'     => $ivaImporte,
                ':envio'   => $shipping,
                ':total'   => $total,
            ]);

            // 5. Actualizar dirección por defecto en `usuarios` si está autenticado
            if (!empty($payload['usuario_id']) && $modalidad === 'domicilio') {
                $updUser = $this->db->prepare("
                    UPDATE usuarios
                       SET direccion = :dir, ciudad = :ciudad, codigo_postal = :cp, provincia = :prov
                     WHERE id = :uid
                ");
                $updUser->execute([
                    ':dir'    => $payload['envio_direccion'],
                    ':ciudad' => $payload['envio_ciudad'],
                    ':cp'     => $payload['envio_cp'],
                    ':prov'   => $payload['envio_provincia'] ?: 'Almería',
                    ':uid'    => (int)$payload['usuario_id'],
                ]);
            }

            $codeStmt = $this->db->prepare("SELECT codigo FROM pedidos WHERE id = :id");
            $codeStmt->execute([':id' => $pedidoId]);
            $codigoPedido = (string)$codeStmt->fetchColumn();

            $this->db->commit();

            Security::audit(
                !empty($payload['usuario_id']) ? (int)$payload['usuario_id'] : null,
                'CHECKOUT_COMPLETED',
                'pedidos',
                $codigoPedido,
                "Venta registrada en pedidos, pedido_lineas, pagos ({$referenciaPago}) y facturas ({$numFactura}) por {$total} €"
            );

            $orderResult = $this->getByCode($codigoPedido) ?? ['id' => $codigoPedido];
            if (!empty($createdContracts)) {
                $orderResult['createdContracts'] = $createdContracts;
            }
            return $orderResult;
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Calcula en servidor el importe de una contratación añadida al carrito
     * con las mismas tarifas oficiales que el calculador del formulario.
     */
    public static function calculateContractPrice(string $service, int $hours = 1, int $musicians = 6, bool $displacement = false): float
    {
        $slug = strtolower(trim($service));
        $baseRate = 180.0;
        if (str_contains($slug, 'boda')) {
            $baseRate = 220.0;
        } elseif (str_contains($slug, 'academ')) {
            $baseRate = 200.0;
        }
        $hourlyExtra = max(0, $hours - 1) * 70.0;
        $tunoExtra   = max(0, $musicians - 4) * 25.0;
        $dispExtra   = $displacement ? 50.0 : 0.0;
        return round($baseRate + $hourlyExtra + $tunoExtra + $dispExtra, 2);
    }

    public function updateStatus(string $codigo, string $newStatus): bool
    {
        $stmt = $this->db->prepare("UPDATE pedidos SET estado = :st WHERE codigo = :cod");
        $ok = $stmt->execute([':st' => $newStatus, ':cod' => $codigo]);
        if ($ok && $newStatus === 'Devuelto') {
            $updPay = $this->db->prepare("
                UPDATE pagos SET estado = 'Reembolsado'
                 WHERE pedido_id = (SELECT id FROM pedidos WHERE codigo = :cod)
            ");
            $updPay->execute([':cod' => $codigo]);
        }
        return $ok;
    }

    /** Motivos de devolución: los mismos valores que el ENUM devoluciones.motivo y el desplegable de PedidoDevolucion.html */
    public const RETURN_REASONS = ['Talla incorrecta', 'Producto defectuoso', 'Producto equivocado', 'Otro motivo'];

    /** Estados en los que el cliente todavía puede cambiar la dirección (igual que cliente.js) */
    public const EDITABLE_STATUSES = ['Pendiente', 'En preparación'];

    public function updateShippingAddress(string $codigo, ?int $userId, array $data): bool
    {
        // Comprobar antes que el pedido existe, es del cliente y sigue siendo editable:
        // así nunca se responde «éxito» ni se devuelven datos de un pedido ajeno
        $check = $this->db->prepare("SELECT usuario_id, estado FROM pedidos WHERE codigo = :cod");
        $check->execute([':cod' => $codigo]);
        $row = $check->fetch();
        if (!$row || ($userId !== null && (int)$row['usuario_id'] !== $userId)) {
            throw new RuntimeException('El pedido no existe o no pertenece a tu cuenta.');
        }
        if ($userId !== null && !in_array($row['estado'], self::EDITABLE_STATUSES, true)) {
            throw new RuntimeException("El pedido ya está «{$row['estado']}»: la dirección solo se puede cambiar mientras está pendiente o en preparación.");
        }

        $sql = "
            UPDATE pedidos
               SET envio_direccion = :dir,
                   envio_cp = :cp,
                   envio_ciudad = :ciudad,
                   envio_destinatario = COALESCE(NULLIF(:dest, ''), envio_destinatario)
             WHERE codigo = :cod
        ";
        $params = [
            ':dir'    => $data['direccion'],
            ':cp'     => $data['cp'],
            ':ciudad' => $data['ciudad'],
            ':dest'   => $data['destinatario'] ?? '',
            ':cod'    => $codigo,
        ];
        if ($userId !== null) {
            $sql .= " AND usuario_id = :uid";
            $params[':uid'] = $userId;
        }
        $stmt = $this->db->prepare($sql);
        return $stmt->execute($params);
    }

    public function createReturnRequest(string $codigo, int $userId, string $motivo, string $comentarios, array $itemNames): bool
    {
        $this->db->beginTransaction();
        try {
            $stmt = $this->db->prepare("SELECT id, estado FROM pedidos WHERE codigo = :cod AND usuario_id = :uid FOR UPDATE");
            $stmt->execute([':cod' => $codigo, ':uid' => $userId]);
            $order = $stmt->fetch();
            if (!$order) {
                throw new RuntimeException('El pedido no existe o no pertenece a tu cuenta.');
            }
            if ($order['estado'] !== 'Entregado') {
                throw new RuntimeException('Solo pueden solicitarse devoluciones sobre pedidos en estado «Entregado».');
            }

            $insDev = $this->db->prepare("INSERT INTO devoluciones (pedido_id, motivo, comentarios) VALUES (:pid, :mot, :com)");
            $insDev->execute([
                ':pid' => (int)$order['id'],
                ':mot' => $motivo,
                ':com' => $comentarios,
            ]);
            $devId = (int)$this->db->lastInsertId();

            $lineStmt = $this->db->prepare("SELECT id, nombre_producto FROM pedido_lineas WHERE pedido_id = :pid");
            $lineStmt->execute([':pid' => (int)$order['id']]);
            $allLines = $lineStmt->fetchAll();

            $insDl = $this->db->prepare("INSERT IGNORE INTO devolucion_lineas (devolucion_id, pedido_linea_id) VALUES (:did, :lid)");
            $matched = 0;
            foreach ($allLines as $l) {
                if (empty($itemNames) || in_array($l['nombre_producto'], $itemNames, true)) {
                    $insDl->execute([':did' => $devId, ':lid' => (int)$l['id']]);
                    $matched++;
                }
            }
            if ($matched === 0) {
                throw new RuntimeException('Los artículos seleccionados no pertenecen a este pedido.');
            }

            $this->db->commit();
            return true;
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $e;
        }
    }

    public function deleteByCode(string $codigo): bool
    {
        $stmt = $this->db->prepare("DELETE FROM pedidos WHERE codigo = :cod");
        return $stmt->execute([':cod' => $codigo]);
    }

    private function resolveProductRow(array $item): array
    {
        $idOrCode = (string)($item['id'] ?? '');
        $name = trim((string)($item['name'] ?? ''));

        if ($idOrCode !== '') {
            $stmt = $this->db->prepare("SELECT id, codigo, nombre, precio FROM productos WHERE (codigo = :c OR id = :numId) AND activo = 1 LIMIT 1");
            $stmt->execute([
                ':c'     => $idOrCode,
                ':numId' => is_numeric($idOrCode) ? (int)$idOrCode : 0,
            ]);
            $row = $stmt->fetch();
            if ($row) {
                return $row;
            }
        }

        if ($name !== '') {
            $stmt = $this->db->prepare("SELECT id, codigo, nombre, precio FROM productos WHERE LOWER(nombre) LIKE LOWER(:n) AND activo = 1 LIMIT 1");
            $stmt->execute([':n' => '%' . substr($name, 0, 18) . '%']);
            $row = $stmt->fetch();
            if ($row) {
                return $row;
            }
        }

        throw new RuntimeException("El producto «{$name}» ya no se encuentra disponible en el catálogo.");
    }

    private function resolveProductOption(int $productId, string $size): ?array
    {
        if ($size !== '') {
            $stmt = $this->db->prepare("SELECT id, nombre, stock FROM producto_opciones WHERE producto_id = :pid AND LOWER(nombre) = LOWER(:s) LIMIT 1");
            $stmt->execute([':pid' => $productId, ':s' => trim($size)]);
            $opt = $stmt->fetch();
            if ($opt) {
                return $opt;
            }
            // Una talla u opción que no existe no se cambia en silencio por otra: se avisa al cliente.
            // Solo «Estándar» (valor por defecto de la cesta) usa la primera opción disponible.
            $hasOptions = $this->db->prepare("SELECT COUNT(*) FROM producto_opciones WHERE producto_id = :pid");
            $hasOptions->execute([':pid' => $productId]);
            if ((int)$hasOptions->fetchColumn() > 0 && mb_strtolower(trim($size)) !== 'estándar') {
                throw new RuntimeException("La opción «{$size}» no existe para este producto. Vuelve a elegirla en la tienda.");
            }
        }
        $fallback = $this->db->prepare("SELECT id, nombre, stock FROM producto_opciones WHERE producto_id = :pid ORDER BY orden ASC, id ASC LIMIT 1");
        $fallback->execute([':pid' => $productId]);
        $row = $fallback->fetch();
        return $row ?: null;
    }
}
