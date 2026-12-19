<?php
/**
 * Copia este archivo a `app/Config/stripe.local.php` (ignorado por Git)
 * y pega tu clave secreta de Stripe (`sk_test_...` para pruebas reales en Sandbox
 * o `sk_live_...` para cobros reales en producción).
 *
 * En Railway / producción, configura en su lugar la variable de entorno:
 *   STRIPE_SECRET_KEY=sk_live_...
 */
return [
    'secret_key' => 'sk_test_REEMPLAZA_CON_TU_CLAVE_SECRETA_DE_STRIPE',
];
