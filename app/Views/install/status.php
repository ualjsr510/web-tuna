<?php
use App\Core\Security;
?>
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Monitor en Directo MySQL & XAMPP · Tuna de Derecho UAL</title>
  <link rel="stylesheet" href="prototipo/css/styles.css">
</head>
<body style="padding: 28px 16px;">
  <main style="max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px;">
    <section style="background: var(--card); border: 2px solid var(--gold); border-radius: 10px; padding: 24px;">
      <h1 style="font-size: 24px; margin-bottom: 8px;">Monitor en Directo XAMPP + PHP MVC + MySQL</h1>
      <p style="margin: 0; color: var(--muted); font-size: 14px;">
        Pulsa sobre cualquier tabla para inspeccionar sus registros reales en directo o ábrela en <strong>phpMyAdmin</strong>.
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

      <div style="margin-top: 18px; display: flex; gap: 12px; flex-wrap: wrap; align-items: center;">
        <span class="badge <?= $connected ? 'badge-ok' : 'badge-bad' ?>" style="font-size: 13px; padding: 6px 12px;">
          <?= $connected ? 'CONECTADO A MYSQL (' . Security::esc($activeCfg['host'] . ':' . $activeCfg['port']) . ')' : 'SIN CONEXIÓN MYSQL' ?>
        </span>
        <a href="prototipo/visitante/index.html" class="btn btn-primary" style="padding: 8px 18px;">Ir al Portal Web →</a>
        <a href="/phpmyadmin/index.php?route=/database/structure&db=tuna" target="_blank" class="btn btn-outline" style="padding: 8px 16px;">
          Abrir BD «tuna» en phpMyAdmin ↗
        </a>
        <a href="install.php?table=<?= urlencode($selectedTable) ?>" class="btn btn-outline" style="padding: 8px 14px;">
          ↻ Refrescar datos en vivo
        </a>
      </div>
    </section>

    <?php if ($connected): ?>
      <section style="background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 24px;">
        <h2 style="font-size: 18px; margin-bottom: 12px;">Tablas en Vivo en MySQL (<?= count($tables) ?> objetos SQL — haz clic en una tabla para ver sus filas)</h2>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 10px;">
          <?php foreach ($counts as $tbl => $cnt): ?>
            <?php $active = ($tbl === $selectedTable); ?>
            <a href="install.php?table=<?= urlencode($tbl) ?>#visor"
               style="text-decoration:none; padding: 11px 12px; border: <?= $active ? '2px solid var(--accent)' : '1px solid var(--line)' ?>; border-radius: 6px; background: <?= $active ? 'var(--soft)' : 'var(--soft-2)' ?>;">
              <strong style="display:block; font-size:11.5px; color:var(--ink); word-break:break-word;"><?= Security::esc($tbl) ?></strong>
              <span style="font-size:18px; font-weight:700; color:var(--accent);"><?= (int)$cnt ?> filas</span>
            </a>
          <?php endforeach; ?>
        </div>

        <!-- Visor en directo de filas de la tabla elegida -->
        <div id="visor" style="margin-top: 22px; border-top: 2px solid var(--line); padding-top: 18px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
            <h3 style="font-size:16px; margin:0;">
              Registros en directo de <code><?= Security::esc($selectedTable) ?></code> (últimos <?= count($liveRows) ?>)
            </h3>
            <a href="/phpmyadmin/index.php?route=/sql&db=tuna&table=<?= urlencode($selectedTable) ?>" target="_blank" style="font-size:12.5px; font-weight:600; text-decoration:underline;">
              Ver / editar tabla <code><?= Security::esc($selectedTable) ?></code> en phpMyAdmin ↗
            </a>
          </div>

          <div class="table-responsive-wrap" style="border:1px solid var(--line); border-radius:6px;">
            <table style="width:100%; border-collapse:collapse; font-size:12px;">
              <thead>
                <tr style="background:var(--soft); text-align:left;">
                  <?php foreach ($liveCols as $col): ?>
                    <th style="padding:8px 10px; border-bottom:1px solid var(--line); white-space:nowrap;"><?= Security::esc($col) ?></th>
                  <?php endforeach; ?>
                </tr>
              </thead>
              <tbody>
                <?php if (empty($liveRows)): ?>
                  <tr>
                    <td colspan="<?= max(1, count($liveCols)) ?>" style="padding:16px; text-align:center; color:var(--muted);">
                      La tabla <code><?= Security::esc($selectedTable) ?></code> está vacía actualmente.
                    </td>
                  </tr>
                <?php else: ?>
                  <?php foreach ($liveRows as $row): ?>
                    <tr style="border-bottom:1px solid var(--line-soft);">
                      <?php foreach ($liveCols as $col): ?>
                        <?php
                          $val = in_array($col, ['password_hash', 'session_token', 'ip_hash'], true) ? '••••••' : ($row[$col] ?? 'NULL');
                          $strVal = is_string($val) && mb_strlen($val) > 68 ? (mb_substr($val, 0, 65) . '…') : (string)$val;
                        ?>
                        <td style="padding:7px 10px; vertical-align:top; color:var(--ink-2);"><?= Security::esc($strVal) ?></td>
                      <?php endforeach; ?>
                    </tr>
                  <?php endforeach; ?>
                <?php endif; ?>
              </tbody>
            </table>
          </div>
        </div>

        <form method="post" style="margin-top: 20px;" onsubmit="return confirm('¿Restaurar la base de datos MySQL a los datos iniciales de semilla?');">
          <input type="hidden" name="_csrf" value="<?= Security::esc($csrf) ?>">
          <input type="hidden" name="action" value="reinstall_db">
          <button type="submit" class="btn btn-outline">Reiniciar / Reinstalar Base de Datos MySQL (Seed)</button>
        </form>
      </section>
    <?php endif; ?>
  </main>
</body>
</html>
