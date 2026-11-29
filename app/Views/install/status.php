<?php
use App\Core\Security;
?>
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Estado XAMPP & MySQL · Tuna de Derecho UAL</title>
  <link rel="stylesheet" href="prototipo/css/styles.css">
</head>
<body style="padding: 32px 16px;">
  <main style="max-width: 900px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px;">
    <section style="background: var(--card); border: 2px solid var(--gold); border-radius: 10px; padding: 24px;">
      <h1 style="font-size: 24px; margin-bottom: 8px;">Panel de Diagnóstico XAMPP + PHP MVC + MySQL</h1>
      <p style="margin: 0; color: var(--muted); font-size: 14px;">
        Verifica la conexión en tiempo real con la base de datos relacional <code>tuna</code> en MySQL / MariaDB.
      </p>

      <?php if ($message !== ''): ?>
        <div style="margin-top:16px; padding:12px 16px; background:#ebfbee; border:1px solid #2b8a3e; color:#1b4332; border-radius:6px;">
          ✓ <?= Security::esc($message) ?>
        </div>
      <?php endif; ?>

      <?php if ($error !== ''): ?>
        <div style="margin-top:16px; padding:12px 16px; background:#fff5f5; border:1px solid #c92a2a; color:#842029; border-radius:6px;">
          ⚠ <?= Security::esc($error) ?>
        </div>
      <?php endif; ?>

      <div style="margin-top: 18px; display: flex; gap: 12px; flex-wrap: wrap;">
        <span class="badge <?= $connected ? 'badge-ok' : 'badge-bad' ?>" style="font-size: 13px; padding: 6px 12px;">
          <?= $connected ? 'CONECTADO A MYSQL (' . Security::esc($activeCfg['host'] . ':' . $activeCfg['port']) . ')' : 'SIN CONEXIÓN MYSQL' ?>
        </span>
        <a href="prototipo/visitante/index.html" class="btn btn-primary" style="padding: 8px 18px;">Ir al Portal Web →</a>
      </div>
    </section>

    <?php if ($connected): ?>
      <section style="background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 24px;">
        <h2 style="font-size: 18px; margin-bottom: 12px;">Resumen de Tablas Principales en MySQL (<?= count($tables) ?> objetos SQL)</h2>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px;">
          <?php foreach ($counts as $tbl => $cnt): ?>
            <div style="padding: 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--soft-2);">
              <strong style="display:block; font-size:12px; color:var(--muted); text-transform:uppercase;"><?= Security::esc($tbl) ?></strong>
              <span style="font-size:20px; font-weight:700; color:var(--accent);"><?= (int)$cnt ?> registros</span>
            </div>
          <?php endforeach; ?>
        </div>

        <form method="post" style="margin-top: 20px;" onsubmit="return confirm('¿Restaurar la base de datos MySQL a los datos iniciales de semilla?');">
          <input type="hidden" name="_csrf" value="<?= Security::esc($csrf) ?>">
          <input type="hidden" name="action" value="reinstall_db">
          <button type="submit" class="btn btn-outline">Reiniciar / Reinstalar Base de Datos MySQL (Seed)</button>
        </form>
      </section>
    <?php endif; ?>

    <section style="background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 24px;">
      <h2 style="font-size: 18px; margin-bottom: 12px;">Configurar Credenciales MySQL (Opcional si tu root tiene contraseña)</h2>
      <form method="post" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; align-items: end;">
        <input type="hidden" name="_csrf" value="<?= Security::esc($csrf) ?>">
        <input type="hidden" name="action" value="save_config">
        <label style="display:flex; flex-direction:column; gap:4px; font-size:12px; font-weight:600;">Host
          <input type="text" name="host" value="<?= Security::esc($activeCfg['host'] ?? '127.0.0.1') ?>" style="height:36px; padding:0 10px; border:1px solid var(--line);">
        </label>
        <label style="display:flex; flex-direction:column; gap:4px; font-size:12px; font-weight:600;">Puerto
          <input type="number" name="port" value="<?= (int)($activeCfg['port'] ?? 3306) ?>" style="height:36px; padding:0 10px; border:1px solid var(--line);">
        </label>
        <label style="display:flex; flex-direction:column; gap:4px; font-size:12px; font-weight:600;">Base de datos
          <input type="text" name="dbname" value="<?= Security::esc($activeCfg['dbname'] ?? 'tuna') ?>" style="height:36px; padding:0 10px; border:1px solid var(--line);">
        </label>
        <label style="display:flex; flex-direction:column; gap:4px; font-size:12px; font-weight:600;">Usuario
          <input type="text" name="user" value="<?= Security::esc($activeCfg['user'] ?? 'root') ?>" style="height:36px; padding:0 10px; border:1px solid var(--line);">
        </label>
        <label style="display:flex; flex-direction:column; gap:4px; font-size:12px; font-weight:600;">Contraseña
          <input type="password" name="pass" value="" placeholder="Vacío en XAMPP por defecto" style="height:36px; padding:0 10px; border:1px solid var(--line);">
        </label>
        <button type="submit" class="btn btn-primary" style="height:36px;">Guardar conexión</button>
      </form>
    </section>
  </main>
</body>
</html>
