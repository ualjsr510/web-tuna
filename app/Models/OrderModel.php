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
            $escaped = strtr(trim((string)$filters['search']), ['\\' => '\\\\', '%' => '\\%', '_' => '\\_']);
            $q = '%' . $escaped . '%';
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
                   GROUP_CONCAT(CONCAT(pl.nombre_producto, IF(pl.opcion IS NOT NULL AND pl.opcion <> '', CONCAT(' (', pl.opcion, ')'), '')) SEPARATOR ', ') AS items_str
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
     * Busca un pedido por la referencia de pasarela guardada en `pagos` (idempotencia Stripe).
     */
    public function findByPaymentReference(string $ref): ?array
    {
        if ($ref === '') {
            return null;
        }
        $stmt = $this->db->prepare("
            SELECT p.codigo
              FROM pagos pg
              JOIN pedidos p ON p.id = pg.pedido_id
             WHERE pg.referencia_pasarela = :ref
             LIMIT 1
        ");
        $stmt->execute([':ref' => $ref]);
        $code = $stmt->fetchColumn();
        return $code ? $this->getByCode((string)$code) : null;
    }

    /**
     * Calcula en servidor los importes reales y valida stock y fechas de contratación
     * antes de crear una sesión de Stripe Checkout (sin modificar aún la base de datos).
     */
    public function quoteCheckout(array $payload): array
    {
        $items = $payload['items'] ?? [];
        if (empty($items) || !is_array($items)) {
            throw new RuntimeException('La cesta de la compra está vacía.');
        }

        // En quoteCheckout validamos qty antes de resolver producto
        foreach ($items as $idx => $chkItem) {
            $isC = (($chkItem['type'] ?? '') === 'contract') || !empty($chkItem['contractData']);
            if (!$isC) {
                $q = (int)($chkItem['qty'] ?? 1);
                if ($q < 1 || $q > self::MAX_QTY_PER_LINE) {
                    throw new \InvalidArgumentException('La cantidad de cada artículo debe estar entre 1 y ' . self::MAX_QTY_PER_LINE . ' unidades.');
                }
            }
        }
        $lines = [];
        $subtotal = 0.0;
        $physicalSubtotal = 0.0;
        $hasPhysicalProducts = false;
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
                $hours   = max(1, min(8, (int)($cData['hours'] ?? 1)));
                $musicians = max(3, min(25, (int)($cData['musicians'] ?? 6)));
                $displacement = !empty($cData['displacement']);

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
                $cartContractDates[] = $fecha;
                $fechaEs = date('d/m/Y', (int)strtotime($fecha));
                $serviceLabel = trim((string)($item['name'] ?? "Contratación ({$fechaEs})"));

                $subtotal += $unitPrice;
                $lines[] = [
                    'name'        => mb_substr($serviceLabel, 0, 120),
                    'description' => mb_substr("{$hora} · {$lugar} ({$hours}h, {$musicians} tunos)", 0, 180),
                    'unit_price'  => $unitPrice,
                    'qty'         => 1,
                ];
                continue;
            }

            $qty = (int)($item['qty'] ?? 1);
            $prodRow = $this->resolveProductRow($item);
            $optRow = $this->resolveProductOption((int)$prodRow['id'], (string)($item['size'] ?? ''));

            if ($optRow && $optRow['stock'] !== null && (int)$optRow['stock'] < $qty) {
                throw new RuntimeException(
                    sprintf('Stock insuficiente para «%s» (%s): disponibles %d uds.', $prodRow['nombre'], $optRow['nombre'], (int)$optRow['stock'])
                );
            }

            $optLabel = $optRow ? $optRow['nombre'] : ((string)($item['size'] ?? 'Estándar'));
            $isDigital = str_contains(mb_strtolower($optLabel), 'digital') || str_contains(mb_strtolower($optLabel), 'flac');
            if (!$isDigital) {
                $hasPhysicalProducts = true;
            }
            $unitPrice = (float)$prodRow['precio'];
            $subtotal += $unitPrice * $qty;
            if (!$isDigital) {
                $physicalSubtotal = ($physicalSubtotal ?? 0.0) + ($unitPrice * $qty);
            }
            $lines[] = [
                'product_id'  => (int)$prodRow['id'],
                'name'        => mb_substr((string)$prodRow['nombre'], 0, 120),
                'description' => mb_substr("Opción/Talla: {$optLabel}", 0, 180),
                'unit_price'  => $unitPrice,
                'qty'         => $qty,
            ];
        }

        $subtotal = round($subtotal, 2);
        $physicalSubtotal = round($physicalSubtotal ?? 0.0, 2);
        $modalidad = ($payload['modalidad_entrega'] ?? 'domicilio') === 'recogida' ? 'recogida' : 'domicilio';
        $shipping = (!$hasPhysicalProducts || $modalidad === 'recogida' || $physicalSubtotal > 40.0) ? 0.00 : 4.50;
        $total = round($subtotal + $shipping, 2);

        return [
            'lines'               => $lines,
            'subtotal'            => $subtotal,
            'shipping'            => $shipping,
            'total'               => $total,
            'hasPhysicalProducts' => $hasPhysicalProducts,
        ];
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

        // Reservar en exclusiva las fechas de actuación de la cesta: nadie más puede ocuparlas mientras se registra el pedido
        $lockModel = new ContractModel();
        $lockedDates = [];
        foreach ($items as $it) {
            $f = (string)(is_array($it['contractData'] ?? null) ? ($it['contractData']['date'] ?? '') : '');
            if ($f !== '' && !in_array($f, $lockedDates, true)) {
                $lockedDates[] = $f;
            }
        }
        sort($lockedDates);
        foreach ($lockedDates as $f) {
            $lockModel->acquireDateLock($f);
        }

        $this->db->beginTransaction();
        try {
            $resolvedLines = [];
            $subtotal = 0.0;
            $physicalSubtotal = 0.0;
            $hasPhysicalProducts = false;
            $createdContracts = [];
            $cartContractDates = [];
            $contractModel = null;
            $lockedPrices = is_array($payload['locked_prices'] ?? null) ? $payload['locked_prices'] : [];

            foreach ($items as $itemIdx => $item) {
                $isContract = (($item['type'] ?? '') === 'contract') || !empty($item['contractData']);
                if ($isContract) {
                    $cData = is_array($item['contractData'] ?? null) ? $item['contractData'] : [];
                    $service = trim((string)($cData['service'] ?? 'boda'));
                    $fecha   = trim((string)($cData['date'] ?? ''));
                    $hora    = trim((string)($cData['time'] ?? '20:00')) ?: '20:00';
                    $lugar   = trim((string)($cData['location'] ?? ''));
                    $guests  = ($cData['guests'] ?? null) !== null && $cData['guests'] !== '' ? max(1, min(5000, (int)$cData['guests'])) : null;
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

                    $unitPrice = isset($lockedPrices[$itemIdx])
                        ? (float)$lockedPrices[$itemIdx]
                        : self::calculateContractPrice($service, $hours, $musicians, $displacement);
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

                $optLabel = $optRow ? $optRow['nombre'] : ((string)($item['size'] ?? 'Estándar'));
                $isDigital = str_contains(mb_strtolower($optLabel), 'digital') || str_contains(mb_strtolower($optLabel), 'flac');
                if (!$isDigital) {
                    $hasPhysicalProducts = true;
                }

                $unitPrice = isset($lockedPrices[$itemIdx]) ? (float)$lockedPrices[$itemIdx] : (float)$prodRow['precio'];
                $subtotal += $unitPrice * $qty;
                if (!$isDigital) {
                    $physicalSubtotal += $unitPrice * $qty;
                }
                $resolvedLines[] = [
                    'producto_id' => (int)$prodRow['id'],
                    'opcion_id'   => $optRow ? (int)$optRow['id'] : null,
                    'nombre'      => $prodRow['nombre'],
                    'opcion'      => $optLabel,
                    'precio'      => $unitPrice,
                    'cantidad'    => $qty,
                ];
            }

            $subtotal = round($subtotal, 2);
            $physicalSubtotal = round($physicalSubtotal, 2);
            $modalidad = ($payload['modalidad_entrega'] ?? 'domicilio') === 'recogida' ? 'recogida' : 'domicilio';
            $shipping = isset($payload['locked_shipping'])
                ? (float)$payload['locked_shipping']
                : ((!$hasPhysicalProducts || $modalidad === 'recogida' || $physicalSubtotal > 40.0) ? 0.00 : 4.50);
            $total = round($subtotal + $shipping, 2);

            $metodoPago = $payload['metodo_pago'];
            $customRef = trim((string)($payload['referencia_pago'] ?? ''));
            if ($customRef !== '') {
                $referenciaPago = mb_substr($customRef, 0, 80);
            } else {
                $prefixRef = match ($metodoPago) {
                    'Bizum'         => 'BZM',
                    'Transferencia' => 'TRF',
                    default         => 'TXN',
                };
                $referenciaPago = sprintf('%s-%s-%s', $prefixRef, date('Y'), strtoupper(substr(bin2hex(random_bytes(3)), 0, 5)));
            }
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

            // Vincular contrataciones creadas en este checkout con su pedido pagado
            if (!empty($createdContracts)) {
                $linkStmt = $this->db->prepare("UPDATE contratos SET pedido_id = :pid WHERE codigo = :cod");
                foreach ($createdContracts as &$cc) {
                    if (!empty($cc['id'])) {
                        $linkStmt->execute([':pid' => $pedidoId, ':cod' => $cc['id']]);
                        $cc['pedidoId'] = $pedidoId;
                    }
                }
                unset($cc);
            }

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

            // 4. Insertar registro en `facturas` (con datos fiscales del comprador e IVA sobre el total con envío)
            $numFactura = sprintf('FAC-%s-%04d', date('Y'), $pedidoId);
            $baseImponible = round($total / 1.21, 2);
            $ivaImporte = round($total - $baseImponible, 2);
            $fiscalNombre = !empty($payload['fiscal_nombre']) ? (string)$payload['fiscal_nombre'] : (string)$payload['cliente_nombre'];
            $fiscalDni = !empty($payload['fiscal_dni']) ? mb_substr((string)$payload['fiscal_dni'], 0, 12) : (!empty($payload['cliente_dni']) ? mb_substr((string)$payload['cliente_dni'], 0, 12) : null);
            $dirFiscal = !empty($payload['fiscal_direccion'])
                ? mb_substr((string)$payload['fiscal_direccion'], 0, 250)
                : ($modalidad === 'recogida' || !$hasPhysicalProducts
                    ? 'No facilitada (recogida / servicio)'
                    : mb_substr(sprintf('%s, %s %s', $payload['envio_direccion'], $payload['envio_cp'], $payload['envio_ciudad']), 0, 250));

            $insInv = $this->db->prepare("
                INSERT INTO facturas (numero_factura, pedido_id, cliente_nombre, cliente_dni, cliente_email, direccion_fiscal, base_imponible, iva_porcentaje, iva_importe, gastos_envio, total)
                VALUES (:num, :pid, :cnombre, :cdni, :cemail, :dir, :base, 21.00, :iva, :envio, :total)
            ");
            $insInv->execute([
                ':num'     => $numFactura,
                ':pid'     => $pedidoId,
                ':cnombre' => $fiscalNombre,
                ':cdni'    => $fiscalDni,
                ':cemail'  => $payload['cliente_email'],
                ':dir'     => $dirFiscal,
                ':base'    => $baseImponible,
                ':iva'     => $ivaImporte,
                ':envio'   => $shipping,
                ':total'   => $total,
            ]);

            // 5. No sobrescribir la dirección fiscal existente del perfil de usuario al enviar un regalo a otra dirección;
            // solo rellenarla si el perfil aún no tenía ninguna dirección guardada.
            if (!empty($payload['usuario_id']) && $modalidad === 'domicilio' && $hasPhysicalProducts) {
                $updUser = $this->db->prepare("
                    UPDATE usuarios
                       SET direccion = :dir, ciudad = :ciudad, codigo_postal = :cp, provincia = :prov
                     WHERE id = :uid AND (direccion IS NULL OR TRIM(direccion) = '')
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
        } finally {
            foreach ($lockedDates as $f) {
                $lockModel->releaseDateLock($f);
            }
        }
    }

    /**
     * Pagos iniciados en Stripe que aún no son pedido. Se guardan en MySQL (no solo en la sesión)
     * para poder registrar el pedido aunque el cliente cierre la pestaña o vuelva desde otro navegador.
     */
    public function savePendingCheckout(string $sessionId, array $pending): void
    {
        $this->db->exec("DELETE FROM pagos_pendientes WHERE creado_en < DATE_SUB(NOW(), INTERVAL 3 DAY)");
        $stmt = $this->db->prepare("
            REPLACE INTO pagos_pendientes (stripe_session_id, usuario_id, datos, total_centimos, creado_en)
            VALUES (:sid, :uid, :datos, :total, NOW())
        ");
        $stmt->execute([
            ':sid'   => $sessionId,
            ':uid'   => $pending['payload']['usuario_id'] ?? null,
            ':datos' => json_encode($pending, JSON_UNESCAPED_UNICODE),
            ':total' => (int)$pending['expected_total_cents'],
        ]);
    }

    public function findPendingCheckout(string $sessionId): ?array
    {
        $stmt = $this->db->prepare("SELECT datos FROM pagos_pendientes WHERE stripe_session_id = :sid");
        $stmt->execute([':sid' => $sessionId]);
        $data = json_decode((string)$stmt->fetchColumn(), true);
        return is_array($data) ? $data : null;
    }

    public function deletePendingCheckout(string $sessionId): void
    {
        $this->db->prepare("DELETE FROM pagos_pendientes WHERE stripe_session_id = :sid")->execute([':sid' => $sessionId]);
    }

    /** Pagos sin cerrar que toca volver a consultar en Stripe (como mucho 3, una vez por minuto cada uno). */
    public function takePendingCheckoutsToCheck(?int $userId): array
    {
        $sql = "SELECT stripe_session_id FROM pagos_pendientes
                 WHERE creado_en < DATE_SUB(NOW(), INTERVAL 1 MINUTE)
                   AND (revisado_en IS NULL OR revisado_en < DATE_SUB(NOW(), INTERVAL 1 MINUTE))";
        $params = [];
        if ($userId !== null) {
            $sql .= " AND usuario_id = :uid";
            $params[':uid'] = $userId;
        }
        $stmt = $this->db->prepare($sql . " ORDER BY creado_en ASC LIMIT 3");
        $stmt->execute($params);
        $ids = $stmt->fetchAll(\PDO::FETCH_COLUMN);
        foreach ($ids as $id) {
            $this->db->prepare("UPDATE pagos_pendientes SET revisado_en = NOW() WHERE stripe_session_id = :sid")->execute([':sid' => $id]);
        }
        return $ids;
    }

    /**
     * Calcula en servidor el importe de una contratación añadida al carrito
     * con las mismas tarifas oficiales que el calculador del formulario.
     */
    public static function calculateContractPrice(string $service, int $hours = 1, int $musicians = 6, bool $displacement = false): float
    {
        $slug = mb_strtolower(trim($service), 'UTF-8');
        $baseRate = 180.0;
        if (str_contains($slug, 'boda')) {
            $baseRate = 220.0;
        } elseif (str_contains($slug, 'academ') || str_contains($slug, 'académ')) {
            $baseRate = 200.0;
        } elseif (str_contains($slug, 'certam')) {
            $baseRate = 300.0;
        }
        $hourlyExtra = max(0, $hours - 1) * 70.0;
        $tunoExtra   = max(0, $musicians - 4) * 25.0;
        $dispExtra   = $displacement ? 50.0 : 0.0;
        return round($baseRate + $hourlyExtra + $tunoExtra + $dispExtra, 2);
    }

    public function updateStatus(string $codigo, string $newStatus): bool
    {
        $curStmt = $this->db->prepare("SELECT id, estado FROM pedidos WHERE codigo = :cod LIMIT 1");
        $curStmt->execute([':cod' => $codigo]);
        $cur = $curStmt->fetch();
        if (!$cur) {
            throw new RuntimeException('El pedido indicado no existe.');
        }
        if ($cur['estado'] === $newStatus) {
            return true;
        }
        if ($cur['estado'] === 'Devuelto' && $newStatus !== 'Devuelto') {
            throw new RuntimeException('Un pedido ya devuelto y reembolsado no puede volver a un estado activo.');
        }

        $stmt = $this->db->prepare("UPDATE pedidos SET estado = :st, stock_repuesto = IF(:st2 = 'Devuelto', 1, stock_repuesto) WHERE codigo = :cod");
        $ok = $stmt->execute([':st' => $newStatus, ':st2' => $newStatus, ':cod' => $codigo]);
        if ($ok && $newStatus === 'Devuelto') {
            $payStmt = $this->db->prepare("SELECT referencia_pasarela, estado FROM pagos WHERE pedido_id = :pid LIMIT 1");
            $payStmt->execute([':pid' => (int)$cur['id']]);
            $pay = $payStmt->fetch();
            if ($pay && ($pay['estado'] ?? '') !== 'Reembolsado') {
                $ref = (string)($pay['referencia_pasarela'] ?? '');
                if (str_starts_with($ref, 'pi_') && \App\Core\StripeClient::isConfigured()) {
                    try {
                        \App\Core\StripeClient::refundPaymentIntent($ref);
                    } catch (\Throwable $_) {
                        // Si el cargo es de prueba o ya fue reembolsado en el dashboard de Stripe, continuamos
                    }
                }
                $updPay = $this->db->prepare("UPDATE pagos SET estado = 'Reembolsado' WHERE pedido_id = :pid");
                $updPay->execute([':pid' => (int)$cur['id']]);
            }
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
        $check = $this->db->prepare("SELECT usuario_id, estado, modalidad_entrega FROM pedidos WHERE codigo = :cod");
        $check->execute([':cod' => $codigo]);
        $row = $check->fetch();
        if (!$row || ($userId !== null && (int)$row['usuario_id'] !== $userId)) {
            throw new RuntimeException('El pedido no existe o no pertenece a tu cuenta.');
        }
        if ($userId !== null && !in_array($row['estado'], self::EDITABLE_STATUSES, true)) {
            throw new RuntimeException("El pedido ya está «{$row['estado']}»: la dirección solo se puede cambiar mientras está pendiente o en preparación.");
        }
        if (($row['modalidad_entrega'] ?? '') === 'recogida' && $userId !== null) {
            throw new RuntimeException('Este pedido se tramitó con recogida gratuita en el local de ensayo; para cambiarlo a envío a domicilio contacta con la Tuna.');
        }

        $sql = "
            UPDATE pedidos
               SET envio_direccion = :dir,
                   envio_cp = :cp,
                   envio_ciudad = :ciudad,
                   envio_destinatario = COALESCE(NULLIF(:dest, ''), envio_destinatario),
                   envio_telefono = COALESCE(NULLIF(:tel, ''), envio_telefono)
             WHERE codigo = :cod
        ";
        $params = [
            ':dir'    => $data['direccion'],
            ':cp'     => $data['cp'],
            ':ciudad' => $data['ciudad'],
            ':dest'   => $data['destinatario'] ?? '',
            ':tel'    => $data['telefono'] ?? '',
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
            $stmt = $this->db->prepare("SELECT id, estado, creado_en FROM pedidos WHERE codigo = :cod AND usuario_id = :uid FOR UPDATE");
            $stmt->execute([':cod' => $codigo, ':uid' => $userId]);
            $order = $stmt->fetch();
            if (!$order) {
                throw new RuntimeException('El pedido no existe o no pertenece a tu cuenta.');
            }

            $dupStmt = $this->db->prepare("SELECT id FROM devoluciones WHERE pedido_id = :pid LIMIT 1");
            $dupStmt->execute([':pid' => (int)$order['id']]);
            if ($dupStmt->fetch()) {
                throw new RuntimeException('Ya existe una solicitud de devolución registrada para este pedido.');
            }

            if ($order['estado'] !== 'Entregado') {
                throw new RuntimeException('Solo pueden solicitarse devoluciones sobre pedidos en estado «Entregado».');
            }

            if (!empty($order['creado_en'])) {
                $createdDt = new \DateTime((string)$order['creado_en']);
                $daysElapsed = (int)$createdDt->diff(new \DateTime())->format('%a');
                if ($daysElapsed > 30) {
                    throw new RuntimeException('Ha transcurrido el plazo legal de desistimiento y devolución para este pedido.');
                }
            }

            $lineStmt = $this->db->prepare("SELECT id, producto_id, nombre_producto, opcion FROM pedido_lineas WHERE pedido_id = :pid");
            $lineStmt->execute([':pid' => (int)$order['id']]);
            $allLines = $lineStmt->fetchAll();

            $returnableLines = array_values(array_filter($allLines, static fn($l) => $l['producto_id'] !== null));
            if (empty($returnableLines)) {
                throw new RuntimeException('Este pedido solo contiene servicios de contratación y no admite devolución de artículos físicos.');
            }

            $insDev = $this->db->prepare("INSERT INTO devoluciones (pedido_id, motivo, comentarios) VALUES (:pid, :mot, :com)");
            $insDev->execute([
                ':pid' => (int)$order['id'],
                ':mot' => $motivo,
                ':com' => $comentarios,
            ]);
            $devId = (int)$this->db->lastInsertId();

            $insDl = $this->db->prepare("INSERT IGNORE INTO devolucion_lineas (devolucion_id, pedido_linea_id) VALUES (:did, :lid)");
            $matched = 0;
            $wantedIds = array_map('intval', array_filter($itemNames, static fn($v) => is_numeric($v)));
            $wantedStrings = array_map('strval', $itemNames);

            foreach ($returnableLines as $l) {
                $lid = (int)$l['id'];
                $withSize = $l['nombre_producto'] . (!empty($l['opcion']) ? " ({$l['opcion']})" : '');
                $isMatch = empty($itemNames)
                    || in_array($lid, $wantedIds, true)
                    || in_array((string)$l['nombre_producto'], $wantedStrings, true)
                    || in_array($withSize, $wantedStrings, true);
                if ($isMatch) {
                    $insDl->execute([':did' => $devId, ':lid' => $lid]);
                    $matched++;
                }
            }
            if ($matched === 0) {
                throw new RuntimeException('Selecciona al menos un producto físico válido del pedido para solicitar su devolución.');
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
        $curStmt = $this->db->prepare("SELECT id, estado, stock_repuesto FROM pedidos WHERE codigo = :cod LIMIT 1");
        $curStmt->execute([':cod' => $codigo]);
        $cur = $curStmt->fetch();
        if (!$cur) {
            return false;
        }
        // Si el pedido no había repuesto stock todavía, reponerlo antes de darlo de baja/cancelarlo
        if (($cur['estado'] ?? '') !== 'Devuelto' && empty($cur['stock_repuesto'])) {
            $this->updateStatus($codigo, 'Devuelto');
        }
        return true;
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
