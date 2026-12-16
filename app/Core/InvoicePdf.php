<?php
declare(strict_types=1);

namespace App\Core;

/**
 * Factura fiscal en PDF construida con los datos de MySQL (tablas pedidos, pedido_lineas, pagos y facturas).
 * La usan la descarga (OrderController::downloadInvoicePdf) y el correo con la factura adjunta.
 */
class InvoicePdf
{
    /**
     * @param array $order Pedido tal como lo devuelve OrderModel::getByCode()
     * @return array{filename: string, bytes: string, number: string}
     */
    public static function build(array $order): array
    {
        $inv = $order['invoice'] ?? [];
        $pay = $order['payment'] ?? [];
        $numFactura = (string)($inv['invoiceNumber'] ?? ('FAC-' . $order['id']));
        $issuedAt = (string)($inv['issuedAt'] ?? $order['date']);
        $fiscalAddress = (string)(($inv['fiscalAddress'] ?? '') ?: $order['address']);
        $clientDni = (string)(($inv['clientDni'] ?? '') ?: 'No facilitado');
        $vatRate = (float)($inv['vatRate'] ?? 21.0);
        $taxBase = isset($inv['taxBase']) ? (float)$inv['taxBase'] : round(((float)$order['subtotal']) / (1 + $vatRate / 100), 2);
        $vatAmount = isset($inv['vatAmount']) ? (float)$inv['vatAmount'] : round(((float)$order['subtotal']) - $taxBase, 2);
        $shipping = (float)($inv['shipping'] ?? $order['shipping'] ?? 0);
        $total = (float)($inv['total'] ?? $order['total'] ?? 0);
        $fmt = static fn(float $n): string => number_format($n, 2, ',', '.') . ' EUR';

        $pdf = new SimplePdf();
        $pdf->text('FACTURA OFICIAL', 17, true);
        $pdf->text("Número de factura: {$numFactura}   |   Pedido: {$order['id']}", 11, true);
        $pdf->text("Fecha de emisión: {$issuedAt}", 10);
        $pdf->space(12);

        $pdf->text('DATOS DEL EMISOR', 11, true);
        $pdf->text('Razón social: Tuna de la Facultad de Derecho de Almería (Asociación Musical Universitaria)', 10);
        $pdf->text('CIF / NIF: G-04199326', 10);
        $pdf->text('Domicilio fiscal: Edificio CAE, Ctra. de Sacramento s/n, Universidad de Almería, 04120 Almería (España)', 10);
        $pdf->text('Contacto: 685 99 55 10 · tunaderechoalmeria@hotmail.es', 10);
        $pdf->space(10);

        $pdf->text('DATOS FISCALES DEL CLIENTE', 11, true);
        $pdf->text('Nombre / Razón social: ' . ($order['clientName'] ?? ''), 10);
        $pdf->text('DNI / NIF: ' . $clientDni, 10);
        $pdf->text('Dirección fiscal: ' . $fiscalAddress, 10);
        $pdf->text('Dirección de entrega: ' . ($order['address'] ?? ''), 10);
        $pdf->text('Email: ' . ($order['clientEmail'] ?? '') . '   |   Tel: ' . ($order['clientPhone'] ?? ''), 10);
        $pdf->space(12);

        $pdf->text('CONCEPTOS FACTURADOS', 11, true);
        foreach (($order['items'] ?? []) as $it) {
            $qty = (int)($it['qty'] ?? 1);
            $unit = (float)($it['price'] ?? 0);
            $size = !empty($it['size']) ? " ({$it['size']})" : '';
            $pdf->text("- {$qty}x {$it['name']}{$size}  @  " . $fmt($unit) . '  =  ' . $fmt($unit * $qty), 10);
        }
        $pdf->space(12);

        $pdf->text('RESUMEN FISCAL', 11, true);
        $pdf->text('Base imponible: ' . $fmt($taxBase), 10);
        $pdf->text("IVA ({$vatRate}%): " . $fmt($vatAmount), 10);
        $pdf->text('Gastos de envío: ' . ($shipping > 0 ? $fmt($shipping) : '0,00 EUR (Gratis)'), 10);
        $pdf->text('TOTAL FACTURA: ' . $fmt($total), 12, true);
        $pdf->space(10);

        $payMethod = (string)($pay['method'] ?? $order['paymentMethod'] ?? 'Tarjeta');
        $payRef = !empty($pay['reference']) ? " | Ref: {$pay['reference']}" : '';
        $payMask = !empty($pay['masked']) ? " ({$pay['masked']})" : '';
        $pdf->text("Forma de pago: {$payMethod}{$payMask}{$payRef}", 10);
        $pdf->space(12);
        $pdf->text('Factura emitida conforme al Real Decreto 1619/2012. Datos tratados conforme al RGPD (UE) 2016/679.', 9);

        return [
            'filename' => 'factura_' . preg_replace('/[^A-Za-z0-9\-]/', '', $numFactura) . '.pdf',
            'bytes'    => $pdf->output(),
            'number'   => $numFactura,
        ];
    }
}
