<?php
use App\Core\Security;
?>
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><?= Security::esc($titulo ?? 'Política de Privacidad') ?></title>
  <link rel="stylesheet" href="css/styles.css">
</head>
<body style="padding: 32px 16px;">
  <main style="max-width: 860px; margin: 0 auto; background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 32px;">
    <h1>Política de Privacidad y Protección de Datos (RGPD / LOPDGDD)</h1>
    <p style="color:var(--muted); margin-top:8px;">Asociación Cultural Tuna de la Facultad de Derecho de la Universidad de Almería.</p>
    <p><a href="visitante/PoliticaPrivacidad.html" class="btn btn-primary" style="margin-top:14px; display:inline-block;">Abrir vista completa con preferencias de Cookies</a></p>
  </main>
</body>
</html>
