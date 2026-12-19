<?php
declare(strict_types=1);

namespace App\Core;

use RuntimeException;

/**
 * Cliente REST ligero para Stripe Checkout (sin dependencias de Composer).
 * Lee la clave secreta desde la variable de entorno `STRIPE_SECRET_KEY`
 * o, en desarrollo local, desde `app/Config/stripe.local.php`.
 */
class StripeClient
{
    private const API_BASE = 'https://api.stripe.com/v1';

    public static function secretKey(): string
    {
        $envKey = trim((string)(getenv('STRIPE_SECRET_KEY') ?: ''));
        if ($envKey !== '') {
            return $envKey;
        }

        $localFile = dirname(__DIR__) . '/Config/stripe.local.php';
        if (is_file($localFile)) {
            $cfg = require $localFile;
            if (is_array($cfg) && !empty($cfg['secret_key'])) {
                return trim((string)$cfg['secret_key']);
            }
        }

        return '';
    }

    public static function isConfigured(): bool
    {
        $key = self::secretKey();
        return $key !== '' && (
            str_starts_with($key, 'sk_test_')
            || str_starts_with($key, 'sk_live_')
            || str_starts_with($key, 'rk_test_')
            || str_starts_with($key, 'rk_live_')
        );
    }

    public static function isLiveMode(): bool
    {
        $key = self::secretKey();
        return str_starts_with($key, 'sk_live_') || str_starts_with($key, 'rk_live_');
    }

    public static function modeLabel(): string
    {
        if (!self::isConfigured()) {
            return 'unconfigured';
        }
        return self::isLiveMode() ? 'live' : 'test';
    }

    /**
     * Crea una Stripe Checkout Session en modo `payment` y devuelve el objeto de sesión (incluye `id` y `url`).
     */
    public static function createCheckoutSession(array $params): array
    {
        return self::request('POST', '/checkout/sessions', $params);
    }

    /**
     * Recupera una Stripe Checkout Session directamente desde Stripe para verificar `payment_status === 'paid'`.
     */
    public static function retrieveCheckoutSession(string $sessionId): array
    {
        if (!preg_match('/^cs_(test|live)_[A-Za-z0-9]+$/', $sessionId)) {
            throw new \InvalidArgumentException('Identificador de sesión de Stripe no válido.');
        }

        return self::request('GET', '/checkout/sessions/' . rawurlencode($sessionId), [
            'expand' => ['payment_intent.payment_method'],
        ]);
    }

    /**
     * Emite un reembolso total o parcial en Stripe sobre un PaymentIntent (`pi_...`).
     */
    public static function refundPaymentIntent(string $paymentIntentId, ?int $amountCents = null): array
    {
        if (!preg_match('/^pi_[A-Za-z0-9]+$/', $paymentIntentId)) {
            throw new \InvalidArgumentException('Identificador de PaymentIntent no válido para reembolso.');
        }
        $params = ['payment_intent' => $paymentIntentId];
        if ($amountCents !== null && $amountCents > 0) {
            $params['amount'] = $amountCents;
        }
        return self::request('POST', '/refunds', $params);
    }

    private static function request(string $method, string $path, array $params = []): array
    {
        $key = self::secretKey();
        if (!self::isConfigured()) {
            throw new RuntimeException(
                'La pasarela de pago Stripe no está configurada todavía. '
                . 'Configura STRIPE_SECRET_KEY en las variables de entorno o en app/Config/stripe.local.php.'
            );
        }

        if (!function_exists('curl_init')) {
            throw new RuntimeException('La extensión PHP cURL no está habilitada en el servidor.');
        }

        $url = self::API_BASE . $path;
        $ch = curl_init();

        if ($method === 'GET' && !empty($params)) {
            $url .= '?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
        }

        $opts = [
            CURLOPT_URL            => $url,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 25,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_HTTPHEADER     => [
                'Authorization: Bearer ' . $key,
                'Stripe-Version: 2024-06-20',
            ],
        ];

        if ($method === 'POST') {
            $opts[CURLOPT_POST] = true;
            $opts[CURLOPT_POSTFIELDS] = http_build_query($params, '', '&', PHP_QUERY_RFC3986);
            $opts[CURLOPT_HTTPHEADER][] = 'Content-Type: application/x-www-form-urlencoded';
        }

        curl_setopt_array($ch, $opts);
        $raw = curl_exec($ch);
        $curlErr = curl_error($ch);
        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($raw === false) {
            throw new RuntimeException('Error de conexión con Stripe: ' . ($curlErr ?: 'sin respuesta'));
        }

        $data = json_decode((string)$raw, true);
        if (!is_array($data)) {
            throw new RuntimeException("Respuesta inesperada de Stripe (HTTP {$httpCode}).");
        }

        if ($httpCode < 200 || $httpCode >= 300 || isset($data['error'])) {
            $msg = (string)($data['error']['message'] ?? "Error HTTP {$httpCode}");
            throw new RuntimeException('Stripe rechazó la operación: ' . $msg);
        }

        return $data;
    }
}
