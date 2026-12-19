/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Controlador de Administración MVC (admin.js) -> PHP + MySQL
 * Soporta Alta, Modificación, Borrado, Listado Multicriterio y Exportación XML/JSON.
 */

const TunaAdmin = {
  clientName(userId, fallback) {
    const user = userId ? TunaDB.users.getById(userId) : null;
    return user ? `${user.nombre} ${user.apellidos || ''}`.trim() : (fallback || 'Cliente web');
  },

  // Imagen elegida en el formulario: undefined si no hay ninguna, null si no es válida
  readImageFile(input) {
    const file = input?.files?.[0];
    if (!file) return undefined;
    let error = '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) error = 'La foto debe ser una imagen JPG, PNG o WebP.';
    else if (file.size > 5 * 1024 * 1024) error = 'La foto no puede superar los 5 MB.';
    if (!error) return file;
    if (window.TunaValidator) TunaValidator.setFieldError(input, error);
    else TunaApp.showToast(error, 'error');
    return null;
  },

  exportJsonFile(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    TunaApp.showToast(`Archivo ${filename} exportado correctamente`, 'success');
  },

  // =========================================================================
  // 1. PANEL PRINCIPAL Y AUDITORÍA DE SEGURIDAD (admin/index.html)
  // =========================================================================
  renderDashboard() {
    const f = TunaApp.format;
    const contracts = TunaDB.contracts.getAll();
    const orders = TunaDB.orders.getAll();
    this.renderStats(contracts, orders);

    const lc = document.getElementById('admin-last-contracts');
    if (lc) {
      lc.innerHTML = contracts.slice(0, 4).map((c) => `
        <tr>
          <td><strong>${f.esc(c.id)}</strong></td>
          <td>${f.esc(this.clientName(c.userId, c.clientName))}</td>
          <td>${f.contractBadge(c.status)}</td>
          <td><a href="ContratoDetalle.html?id=${encodeURIComponent(c.id)}">Ver</a></td>
        </tr>
      `).join('') || f.emptyRow(4, 'Sin contratos.');
    }

    const lo = document.getElementById('admin-last-orders');
    if (lo) {
      lo.innerHTML = orders.slice(0, 4).map((o) => `
        <tr>
          <td><strong>${f.esc(o.id)}</strong></td>
          <td>${f.esc(this.clientName(o.userId, o.clientName))}</td>
          <td>${f.orderBadge(o.status)}</td>
          <td><a href="PedidoDetalle.html?id=${encodeURIComponent(o.id)}">Ver</a></td>
        </tr>
      `).join('') || f.emptyRow(4, 'Sin pedidos.');
    }

    // Añadir bloque de Auditoría de Seguridad MySQL al final del panel
    const main = document.querySelector('main');
    if (main && !document.getElementById('admin-audit-section')) {
      const logs = TunaDB.state.auditLogs || [];
      const auditHtml = `
        <section class="border-line bg-card p-16 d-flex flex-column gap-10" id="admin-audit-section">
          <div class="d-flex justify-between items-center flex-wrap gap-8">
            <h2 class="titulo-bloque">Actividad reciente</h2>
            <span class="badge badge-ok">${TunaDB.state.connectedMysql ? 'Conectado' : 'Sin conexión'}</span>
          </div>
          <div class="table-responsive-wrap">
            <table class="tabla">
              <thead>
                <tr class="bg-soft fs-12 text-left">
                  <th class="p-8-10 border-b-line">Fecha</th>
                  <th class="p-8-10 border-b-line">Evento</th>
                  <th class="p-8-10 border-b-line">Usuario</th>
                  <th class="p-8-10 border-b-line">Detalle</th>
                </tr>
              </thead>
              <tbody>
                ${logs.slice(0, 8).map(l => `
                  <tr class="fs-12 border-b-line-soft">
                    <td class="p-7-10 ws-nowrap">${f.esc(l.fecha)}</td>
                    <td class="p-7-10"><strong>${f.esc(l.accion)}</strong></td>
                    <td class="p-7-10">${f.esc(l.usuario)}</td>
                    <td class="p-7-10 c-muted">${f.esc(l.detalle)}</td>
                  </tr>
                `).join('') || f.emptyRow(4, 'Aún no hay eventos registrados en esta sesión.')}
              </tbody>
            </table>
          </div>
        </section>
      `;
      main.insertAdjacentHTML('beforeend', auditHtml);
    }
  },

  renderHomeEditor() {
    const main = document.querySelector('main');
    if (!main || document.getElementById('admin-home-editor')) return;

    const f = TunaApp.format;
    const cfg = TunaDB.home?.getSettings?.() || {
      portada_subtitulo: 'Facultad de Derecho · Universidad de Almería',
      portada_titulo: 'Tuna de la Facultad de Derecho de Almería',
      portada_descripcion: 'Rondas, serenatas y actuaciones para bodas y eventos en Almería desde 1993',
      galardones: '18',
      albumes_grabados: '4',
      rondas_bodas: '+150',
    };

    const section = document.createElement('section');
    section.id = 'admin-home-editor';
    section.className = 'd-grid cols-2 gap-16 rejilla-movil';
    section.innerHTML = `
      <section class="tarjeta gap-12">
        <div>
          <h2 class="titulo-bloque">Información de la portada</h2>
          <p class="texto-ayuda">Edita los textos y cifras principales que se muestran en la página de inicio.</p>
        </div>
        <form id="admin-home-settings-form" class="d-flex flex-column gap-10">
          <label class="d-flex flex-column gap-4 fs-12 fw-600">
            <span>Subtítulo superior</span>
            <input type="text" id="home-cfg-subtitulo" class="control" maxlength="120" value="${f.esc(cfg.portada_subtitulo || '')}" required>
          </label>
          <label class="d-flex flex-column gap-4 fs-12 fw-600">
            <span>Título principal</span>
            <input type="text" id="home-cfg-titulo" class="control" maxlength="140" value="${f.esc(cfg.portada_titulo || '')}" required>
          </label>
          <label class="d-flex flex-column gap-4 fs-12 fw-600">
            <span>Descripción destacada</span>
            <textarea id="home-cfg-desc" class="control h-80 p-8-10" rows="2" maxlength="260" required>${f.esc(cfg.portada_descripcion || '')}</textarea>
          </label>
          <div class="d-grid cols-3 gap-10 rejilla-movil">
            <label class="d-flex flex-column gap-4 fs-12 fw-600">
              <span>Galardones</span>
              <input type="text" id="home-cfg-galardones" class="control" maxlength="20" value="${f.esc(cfg.galardones || '')}" required>
            </label>
            <label class="d-flex flex-column gap-4 fs-12 fw-600">
              <span>Álbumes</span>
              <input type="text" id="home-cfg-albumes" class="control" maxlength="20" value="${f.esc(cfg.albumes_grabados || '')}" required>
            </label>
            <label class="d-flex flex-column gap-4 fs-12 fw-600">
              <span>Rondas / bodas</span>
              <input type="text" id="home-cfg-rondas" class="control" maxlength="20" value="${f.esc(cfg.rondas_bodas || '')}" required>
            </label>
          </div>
          <div class="d-flex gap-10 items-center">
            <button type="submit" class="btn btn-primary fs-13">Guardar portada</button>
            <a href="../visitante/index.html" target="_blank" class="fs-12">Ver portada</a>
          </div>
        </form>
      </section>

      <section class="tarjeta gap-12">
        <div>
          <h2 class="titulo-bloque">Próximas actuaciones (Portada)</h2>
          <p class="texto-ayuda">Añade, edita o elimina las actuaciones que aparecen en la agenda de inicio.</p>
        </div>
        <form id="admin-perf-form" class="d-flex flex-column gap-10">
          <input type="hidden" id="perf-id" value="">
          <div class="d-grid cols-2 gap-10">
            <label class="d-flex flex-column gap-4 fs-12 fw-600">
              <span>Título de la actuación</span>
              <input type="text" id="perf-titulo" class="control" maxlength="150" placeholder="Ej. Ronda de Primavera" required>
            </label>
            <label class="d-flex flex-column gap-4 fs-12 fw-600">
              <span>Lugar</span>
              <input type="text" id="perf-lugar" class="control" maxlength="150" placeholder="Ej. Plaza de la Catedral" required>
            </label>
          </div>
          <div class="d-grid cols-2 gap-10">
            <label class="d-flex flex-column gap-4 fs-12 fw-600">
              <span>Fecha</span>
              <input type="date" id="perf-fecha" class="control" required>
            </label>
            <label class="d-flex flex-column gap-4 fs-12 fw-600">
              <span>Hora</span>
              <input type="time" id="perf-hora" class="control" value="20:30">
            </label>
          </div>
          <label class="d-flex items-center gap-8 fs-12">
            <input type="checkbox" id="perf-publica" checked>
            <span>Visible públicamente en la portada</span>
          </label>
          <div class="d-flex gap-8 flex-wrap">
            <button type="submit" class="btn btn-primary fs-13" id="perf-submit-btn">Añadir actuación</button>
            <button type="button" class="btn btn-outline fs-13" id="perf-cancel-btn" hidden>Cancelar edición</button>
          </div>
        </form>

        <div class="table-responsive-wrap">
          <table class="tabla">
            <thead>
              <tr>
                <th class="tabla-cabecera">Fecha</th>
                <th class="tabla-cabecera">Actuación</th>
                <th class="tabla-cabecera">Estado</th>
                <th class="tabla-cabecera"></th>
              </tr>
            </thead>
            <tbody id="admin-perf-rows" class="db-rows"></tbody>
          </table>
        </div>
      </section>
    `;

    main.appendChild(section);

    const settingsForm = section.querySelector('#admin-home-settings-form');
    settingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        portada_subtitulo: section.querySelector('#home-cfg-subtitulo').value.trim(),
        portada_titulo: section.querySelector('#home-cfg-titulo').value.trim(),
        portada_descripcion: section.querySelector('#home-cfg-desc').value.trim(),
        galardones: section.querySelector('#home-cfg-galardones').value.trim(),
        albumes_grabados: section.querySelector('#home-cfg-albumes').value.trim(),
        rondas_bodas: section.querySelector('#home-cfg-rondas').value.trim(),
      };
      const res = await TunaDB.home.updateSettingsAsync(payload);
      if (!res.success) {
        TunaApp.showToast(res.error || 'No se pudo actualizar la portada.', 'error');
        return;
      }
      TunaApp.showToast('Información de la portada guardada', 'success');
    });

    const perfForm = section.querySelector('#admin-perf-form');
    const perfIdEl = section.querySelector('#perf-id');
    const perfTituloEl = section.querySelector('#perf-titulo');
    const perfLugarEl = section.querySelector('#perf-lugar');
    const perfFechaEl = section.querySelector('#perf-fecha');
    const perfHoraEl = section.querySelector('#perf-hora');
    const perfPublicaEl = section.querySelector('#perf-publica');
    const perfSubmitBtn = section.querySelector('#perf-submit-btn');
    const perfCancelBtn = section.querySelector('#perf-cancel-btn');
    const perfRows = section.querySelector('#admin-perf-rows');

    const resetPerfForm = () => {
      perfIdEl.value = '';
      perfTituloEl.value = '';
      perfLugarEl.value = '';
      perfFechaEl.value = '';
      perfHoraEl.value = '20:30';
      perfPublicaEl.checked = true;
      perfSubmitBtn.textContent = 'Añadir actuación';
      perfCancelBtn.hidden = true;
    };

    const drawPerformances = () => {
      const items = TunaDB.home.getPerformances();
      perfRows.innerHTML = items.map((p) => `
        <tr>
          <td class="ws-nowrap fs-12">${f.esc(f.date(p.fecha))}${p.hora ? ` · ${f.esc(p.hora)}` : ''}</td>
          <td class="fs-12"><strong>${f.esc(p.titulo)}</strong><br><span class="c-muted">${f.esc(p.lugar)}</span></td>
          <td class="fs-12">${p.publica ? '<span class="badge badge-ok">Visible</span>' : '<span class="badge">Oculta</span>'}</td>
          <td class="ws-nowrap">
            <button type="button" class="btn btn-outline fs-12 p-4-8" data-perf-edit="${p.id}">Editar</button>
            <button type="button" class="btn btn-outline fs-12 p-4-8" data-perf-del="${p.id}">Borrar</button>
          </td>
        </tr>
      `).join('') || f.emptyRow(4, 'No hay actuaciones programadas.');
    };

    drawPerformances();

    perfCancelBtn.addEventListener('click', resetPerfForm);

    perfRows.addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-perf-edit]');
      if (editBtn) {
        const id = Number(editBtn.getAttribute('data-perf-edit'));
        const item = TunaDB.home.getPerformances().find((p) => p.id === id);
        if (!item) return;
        perfIdEl.value = String(item.id);
        perfTituloEl.value = item.titulo;
        perfLugarEl.value = item.lugar;
        perfFechaEl.value = item.fecha;
        perfHoraEl.value = item.hora || '';
        perfPublicaEl.checked = Boolean(item.publica);
        perfSubmitBtn.textContent = 'Guardar cambios';
        perfCancelBtn.hidden = false;
        perfTituloEl.focus();
        return;
      }

      const delBtn = e.target.closest('[data-perf-del]');
      if (delBtn) {
        const id = Number(delBtn.getAttribute('data-perf-del'));
        const perf = TunaDB.home.getPerformances().find((p) => p.id === id);
        if (!confirm(`¿Borrar la actuación «${perf?.titulo || ''}» de la agenda?`)) return;
        const res = await TunaDB.home.deletePerformanceAsync(id);
        if (!res.success) {
          TunaApp.showToast(res.error || 'No se pudo eliminar la actuación.', 'error');
          return;
        }
        if (Number(perfIdEl.value) === id) resetPerfForm();
        drawPerformances();
        TunaApp.showToast('Actuación eliminada de la portada', 'info');
      }
    });

    perfForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = Number(perfIdEl.value || 0);
      const payload = {
        titulo: perfTituloEl.value.trim(),
        lugar: perfLugarEl.value.trim(),
        fecha: perfFechaEl.value,
        hora: perfHoraEl.value,
        publica: perfPublicaEl.checked,
      };
      const res = id > 0
        ? await TunaDB.home.updatePerformanceAsync({ ...payload, id })
        : await TunaDB.home.createPerformanceAsync(payload);

      if (!res.success) {
        TunaApp.showToast(res.error || 'No se pudo guardar la actuación.', 'error');
        return;
      }
      resetPerfForm();
      drawPerformances();
      TunaApp.showToast(id > 0 ? 'Actuación actualizada' : 'Nueva actuación añadida a la portada', 'success');
    });
  },

  // Totales y gráficas SVG reales de los últimos 12 meses, calculados con los datos de MySQL
  renderStats(contracts, orders) {
    const f = TunaApp.format;
    // Abreviaturas de mes en el idioma activo (con el diccionario general «Mar» chocaría con «martes»)
    const MONTHS_BY_LANG = {
      es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
      en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      fr: ['Janv', 'Févr', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'],
    };
    const lang = (typeof TunaI18n !== 'undefined' && TunaI18n.current) || 'es';
    const MONTH_SHORT = MONTHS_BY_LANG[lang] || MONTHS_BY_LANG.es;
    const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const parseToMonthKey = (raw) => {
      const s = String(raw || '').trim();
      if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
      const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
      if (m) return `${m[3]}-${m[2]}`;
      return '';
    };

    const now = new Date();
    const thisMonth = monthKey(now);
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      return {
        key: monthKey(d),
        short: MONTH_SHORT[d.getMonth()],
        full: `${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`
      };
    });

    const contractMonth = (c) => parseToMonthKey(c.created) || parseToMonthKey(c.date);
    const orderMonth = (o) => parseToMonthKey(o.date);
    // Las transferencias pendientes aún no se han cobrado y los pedidos devueltos se han reembolsado
    const paid = orders.filter((o) => !['Pendiente', 'Devuelto'].includes(o.status));
    const sum = (list) => list.reduce((acc, o) => acc + Number(o.total || 0), 0);

    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    set('stat-contracts', contracts.filter((c) => c.status === 'Pendiente').length);
    set('stat-orders', orders.filter((o) => ['Pendiente', 'En preparación'].includes(o.status)).length);
    set('stat-income', f.money(sum(paid.filter((o) => orderMonth(o) === thisMonth))));
    set('stat-clients', TunaDB.users.getAll().filter((u) => u.rol === 'cliente' && String(u.fechaRegistro || '').startsWith(thisMonth)).length);

    // 1) Gráfica SVG real de Contratos por mes (barras apiladas: Confirmados/Realizados + Pendientes)
    const contractsBox = document.getElementById('chart-contracts');
    if (contractsBox) {
      const series = months.map((m) => {
        const list = contracts.filter((c) => contractMonth(c) === m.key && c.status !== 'Rechazado');
        const confirmed = list.filter((c) => c.status === 'Confirmado' || c.status === 'Realizado').length;
        const pending = list.filter((c) => c.status === 'Pendiente').length;
        return { ...m, total: confirmed + pending, confirmed, pending };
      });

      const total12 = series.reduce((a, s) => a + s.total, 0);
      const totalConfirmed = series.reduce((a, s) => a + s.confirmed, 0);
      const totalPending = series.reduce((a, s) => a + s.pending, 0);
      const maxVal = Math.max(...series.map((s) => s.total), 4);
      const yMax = Math.ceil(maxVal / 2) * 2;
      const W = 520, H = 210, padL = 34, padR = 12, padT = 18, padB = 28;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const step = plotW / series.length;
      const barW = Math.max(14, Math.min(24, step * 0.58));

      const yTicks = [0, Math.round(yMax / 2), yMax];
      const gridLines = yTicks.map((tv) => {
        const y = padT + plotH - (tv / yMax) * plotH;
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e6dccb" stroke-dasharray="${tv === 0 ? '0' : '3 3'}" />
          <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#6e5f57">${tv}</text>
        `;
      }).join('');

      const bars = series.map((s, idx) => {
        const cx = padL + idx * step + step / 2;
        const x = cx - barW / 2;
        const hConf = (s.confirmed / yMax) * plotH;
        const hPend = (s.pending / yMax) * plotH;
        const yConf = padT + plotH - hConf;
        const yPend = yConf - hPend;
        const tip = `${s.full}: ${s.total} ${s.total === 1 ? 'contrato' : 'contratos'} (${s.confirmed} confirmados, ${s.pending} pendientes)`;

        return `
          <g class="admin-chart-bar-hit" tabindex="0" role="img" aria-label="${f.esc(tip)}" data-tip="${f.esc(tip)}">
            <rect x="${(cx - step / 2).toFixed(1)}" y="${padT}" width="${step.toFixed(1)}" height="${plotH}" fill="transparent" />
            ${hConf > 0 ? `<rect class="admin-chart-bar" x="${x.toFixed(1)}" y="${yConf.toFixed(1)}" width="${barW.toFixed(1)}" height="${hConf.toFixed(1)}" rx="${hPend > 0 ? '0' : '4'}" fill="#7a1f2b" />` : ''}
            ${hPend > 0 ? `<rect class="admin-chart-bar" x="${x.toFixed(1)}" y="${yPend.toFixed(1)}" width="${barW.toFixed(1)}" height="${hPend.toFixed(1)}" rx="4" fill="#c59b3f" />` : ''}
            ${s.total > 0 ? `<text x="${cx.toFixed(1)}" y="${(yPend - 5).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#181214">${s.total}</text>` : ''}
            <text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#52443e" translate="no">${s.short}</text>
          </g>
        `;
      }).join('');

      contractsBox.innerHTML = `
        <div class="admin-chart-kpis">
          <span>Total 12 meses: <strong>${total12}</strong></span>
          <span>Confirmados/Realizados: <strong>${totalConfirmed}</strong></span>
          <span>Pendientes: <strong>${totalPending}</strong></span>
        </div>
        <div class="admin-chart-svg-wrap">
          <div class="admin-chart-tooltip" aria-live="polite"></div>
          <svg class="admin-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfica de contratos por mes en los últimos 12 meses">
            ${gridLines}
            ${bars}
          </svg>
        </div>
        <div class="admin-chart-legend">
          <span class="admin-chart-legend-item"><span class="admin-chart-swatch" style="background:#7a1f2b"></span>Confirmados / Realizados</span>
          <span class="admin-chart-legend-item"><span class="admin-chart-swatch" style="background:#c59b3f"></span>Pendientes</span>
        </div>
      `;
      this._bindChartTooltip(contractsBox);
    }

    // 2) Gráfica SVG real de Ventas de la tienda por mes (área + línea + puntos interactivos)
    const salesBox = document.getElementById('chart-sales');
    if (salesBox) {
      const series = months.map((m) => {
        const list = paid.filter((o) => orderMonth(o) === m.key);
        return { ...m, total: sum(list), count: list.length };
      });

      const total12 = series.reduce((a, s) => a + s.total, 0);
      const totalOrders = series.reduce((a, s) => a + s.count, 0);
      const avgTicket = totalOrders > 0 ? total12 / totalOrders : 0;
      const rawMax = Math.max(...series.map((s) => s.total), 20);
      const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
      const yMax = Math.ceil(rawMax / (magnitude / 2)) * (magnitude / 2);

      const W = 520, H = 210, padL = 48, padR = 16, padT = 18, padB = 28;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const step = plotW / (series.length - 1);

      const yTicks = [0, yMax / 2, yMax];
      const gridLines = yTicks.map((tv) => {
        const y = padT + plotH - (tv / yMax) * plotH;
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e6dccb" stroke-dasharray="${tv === 0 ? '0' : '3 3'}" />
          <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#6e5f57">${Math.round(tv)} €</text>
        `;
      }).join('');

      const points = series.map((s, idx) => ({
        ...s,
        x: padL + idx * step,
        y: padT + plotH - (s.total / yMax) * plotH
      }));

      const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
      const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

      const dots = points.map((p) => {
        const tip = `${p.full}: ${f.money(p.total)} (${p.count} ${p.count === 1 ? 'pedido' : 'pedidos'})`;
        return `
          <g class="admin-chart-bar-hit" tabindex="0" role="img" aria-label="${f.esc(tip)}" data-tip="${f.esc(tip)}">
            <rect x="${(p.x - step / 2).toFixed(1)}" y="${padT}" width="${step.toFixed(1)}" height="${plotH}" fill="transparent" />
            <circle class="admin-chart-bar" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.total > 0 ? 4.5 : 3}" fill="${p.total > 0 ? '#7a1f2b' : '#c59b3f'}" stroke="#ffffff" stroke-width="1.5" />
            ${p.total > 0 ? `<text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#181214">${Math.round(p.total)}€</text>` : ''}
            <text x="${p.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#52443e" translate="no">${p.short}</text>
          </g>
        `;
      }).join('');

      salesBox.innerHTML = `
        <div class="admin-chart-kpis">
          <span>Ingresos 12 meses: <strong>${f.money(total12)}</strong></span>
          <span>Pedidos cobrados: <strong>${totalOrders}</strong></span>
          <span>Ticket medio: <strong>${f.money(avgTicket)}</strong></span>
        </div>
        <div class="admin-chart-svg-wrap">
          <div class="admin-chart-tooltip" aria-live="polite"></div>
          <svg class="admin-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfica de ventas de la tienda por mes en los últimos 12 meses">
            <defs>
              <linearGradient id="tunaSalesGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#7a1f2b" stop-opacity="0.28" />
                <stop offset="100%" stop-color="#7a1f2b" stop-opacity="0.02" />
              </linearGradient>
            </defs>
            ${gridLines}
            <path d="${areaPath}" fill="url(#tunaSalesGrad)" />
            <path d="${linePath}" fill="none" stroke="#7a1f2b" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
            ${dots}
          </svg>
        </div>
        <div class="admin-chart-legend">
          <span class="admin-chart-legend-item"><span class="admin-chart-swatch" style="background:#7a1f2b"></span>Ingresos mensuales cobrados (€)</span>
        </div>
      `;
      this._bindChartTooltip(salesBox);
    }
  },

  _bindChartTooltip(container) {
    const tipEl = container.querySelector('.admin-chart-tooltip');
    if (!tipEl) return;
    const show = (text) => { tipEl.textContent = text; tipEl.classList.add('is-visible'); };
    const hide = () => { tipEl.classList.remove('is-visible'); };
    container.querySelectorAll('.admin-chart-bar-hit').forEach((g) => {
      const text = g.getAttribute('data-tip') || '';
      g.addEventListener('mouseenter', () => show(text));
      g.addEventListener('focus', () => show(text));
      g.addEventListener('mouseleave', hide);
      g.addEventListener('blur', hide);
    });
  },

  // =========================================================================
  // 2. CONTRATOS MULTICRITERIO Y DETALLE (Contratos.html, ContratoDetalle.html)
  // =========================================================================
  contractRows(list) {
    const f = TunaApp.format;
    return list.map((c) => `
      <tr>
        <td><strong>${f.esc(c.id)}</strong></td>
        <td>${f.esc(this.clientName(c.userId, c.clientName))}</td>
        <td>${f.esc(c.service)}</td>
        <td>${f.esc(f.date(c.date))}</td>
        <td>${f.contractBadge(c.status)}</td>
        <td class="d-flex gap-8 items-center flex-wrap">
          ${c.status === 'Pendiente' ? `
            <button type="button" class="btn btn-primary fs-12 p-4-10" data-contract-action="Confirmado" data-contract-id="${f.esc(c.id)}">Aceptar</button>
            <button type="button" class="btn btn-outline btn-peligro fs-12 p-4-10" data-contract-action="Rechazado" data-contract-id="${f.esc(c.id)}">Rechazar</button>
          ` : ''}
          <a href="ContratoDetalle.html?id=${encodeURIComponent(c.id)}">Gestionar</a>
        </td>
      </tr>
    `).join('');
  },

  initContractsPage(tbody) {
    const calBox = document.getElementById('admin-contracts-calendar');
    const adminCal = (calBox && window.TunaCalendar) ? TunaCalendar.mount(calBox, { mode: 'admin' }) : null;

    const searchInput = document.querySelector('main input[type="search"]');
    const filterBar = searchInput?.parentElement;
    const statusSel = filterBar?.querySelector('select') || document.querySelector('main select');
    const searchBtn = filterBar?.querySelector('button[type="button"]');

    if (searchInput) {
      searchInput.setAttribute('aria-label', 'Buscar contratos');
      searchInput.placeholder = 'Buscar por cliente, evento, lugar o nº...';
    }

    if (statusSel) {
      statusSel.setAttribute('aria-label', 'Filtrar por estado');
      statusSel.innerHTML = `
        <option value="all">Estado: Todos</option>
        <option value="Pendiente">Pendiente</option>
        <option value="Confirmado">Confirmado</option>
        <option value="Realizado">Realizado</option>
        <option value="Rechazado">Rechazado</option>
      `;
    }

    let sortSel = null;
    if (filterBar && !document.getElementById('contracts-sort')) {
      filterBar.style.flexWrap = 'wrap';
      if (searchBtn) searchBtn.remove();
      filterBar.insertAdjacentHTML('beforeend', `
        <select class="control w-auto" id="contracts-sort" aria-label="Ordenar contratos">
          <option value="recent">Orden: Últimas solicitudes</option>
          <option value="date_asc">Fecha del evento: más antigua a más reciente</option>
          <option value="date_desc">Fecha del evento: más reciente a más antigua</option>
        </select>
        <button type="button" id="contracts-export-json" class="btn btn-outline">Exportar JSON</button>
      `);
      sortSel = document.getElementById('contracts-sort');
      document.getElementById('contracts-export-json')?.addEventListener('click', () => {
        this.exportJsonFile('contratos_tuna.json', shownContracts);
      });
    }

    let shownContracts = TunaDB.contracts.getAll();
    let lastQuery = 0;
    const applyFilter = async () => {
      const query = ++lastQuery;
      const list = await TunaDB.contracts.filterAsync({
        search: searchInput?.value.trim() || '',
        status: statusSel?.value || 'all',
        sortBy: sortSel?.value || 'recent'
      });
      if (query !== lastQuery) return; // ha llegado tarde: ya hay otra búsqueda en marcha
      shownContracts = list;
      TunaApp.format.setCount('admin-contracts-count', list.length, 'contrato encontrado', 'contratos encontrados');
      tbody.innerHTML = this.contractRows(list) || TunaApp.format.emptyRow(6, 'No hay contratos que coincidan con los criterios.');
    };

    searchInput?.addEventListener('input', applyFilter);
    statusSel?.addEventListener('change', applyFilter);
    sortSel?.addEventListener('change', applyFilter);
    tbody.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-contract-action]');
      if (!btn) return;
      const id = btn.getAttribute('data-contract-id');
      const nextStatus = btn.getAttribute('data-contract-action');
      if (nextStatus === 'Rechazado' && !confirm(`¿Rechazar el contrato ${id} y liberar su fecha en el calendario?`)) return;
      btn.disabled = true;
      const res = await TunaDB.contracts.updateStatusAsync(id, nextStatus);
      if (res.success) {
        TunaApp.showToast(`Contrato ${id} actualizado a «${nextStatus}»`, 'success');
        await applyFilter();
        adminCal?.refresh?.();
      } else {
        btn.disabled = false;
        TunaApp.showToast(res.error || 'No se pudo actualizar el estado del contrato.', 'error');
      }
    });
    applyFilter();
  },

  /** Filas «etiqueta / valor» que se añaden a la ficha de un contrato o pedido. */
  detailRows(rows) {
    const esc = TunaApp.format.esc;
    return rows.filter(([, html]) => html).map(([label, html]) => `<div class="fila-dato"><span class="c-muted">${esc(label)}</span><span>${html}</span></div>`).join('');
  },
  contactLinks(email, phone) {
    const esc = TunaApp.format.esc;
    const digits = String(phone || '').replace(/[^\d+]/g, '');
    const wa = digits.replace(/^\+/, '').replace(/^(\d{9})$/, '34$1');
    return [
      ['Correo', email ? `<a class="td-underline" href="mailto:${esc(email)}">${esc(email)}</a>` : ''],
      ['Teléfono', digits ? `<a class="td-underline" href="tel:${esc(digits)}">${esc(phone)}</a> · <a class="td-underline" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : 'No indicado']
    ];
  },

  async initJoinPage() {
    const tbody = document.getElementById('admin-join-tbody');
    const count = document.getElementById('admin-join-count');
    const esc = TunaApp.format.esc;
    const STATES = ['Nueva', 'Contactada', 'Aceptada', 'Descartada'];
    const render = (list) => {
      tbody.innerHTML = list.map((a) => `
        <tr>
          <td class="tabla-celda">${esc(a.fecha)}</td>
          <td class="tabla-celda"><strong>${esc(a.nombre)}</strong></td>
          <td class="tabla-celda"><a class="td-underline" href="mailto:${esc(a.email)}">${esc(a.email)}</a>${a.telefono ? `<br><a class="td-underline" href="tel:${esc(a.telefono.replace(/\s/g, ''))}">${esc(a.telefono)}</a>` : ''}</td>
          <td class="tabla-celda">${esc(a.instrumento || '—')}</td>
          <td class="tabla-celda">${esc(a.experiencia || '—')}</td>
          <td class="tabla-celda"><select class="control" data-join-id="${a.id}" aria-label="Estado de la solicitud de ${esc(a.nombre)}">${STATES.map((s) => `<option${s === a.estado ? ' selected' : ''}>${s}</option>`).join('')}</select></td>
        </tr>`).join('');
      count.textContent = list.length ? `${list.length} ${list.length === 1 ? 'solicitud' : 'solicitudes'}` : 'Todavía no ha llegado ninguna solicitud.';
    };
    const res = await TunaDB.request('member', 'listJoinApplications', {}, 'GET');
    if (!res.success) { count.textContent = res.error || 'No se pudieron cargar las solicitudes.'; return; }
    render(res.applications);
    tbody.addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-join-id]');
      if (!sel) return;
      const upd = await TunaDB.request('member', 'updateJoinStatus', { id: sel.dataset.joinId, status: sel.value });
      if (upd.success) { render(upd.applications); TunaApp.showToast('Estado de la solicitud guardado', 'success'); }
      else TunaApp.showToast(upd.error || 'No se pudo guardar el estado.', 'error');
    });
  },

  renderContractDetail() {
    const f = TunaApp.format;
    const contract = TunaDB.contracts.getById(f.queryId());
    if (!contract) {
      f.notFound('Contrato no encontrado', 'Este contrato no existe.', 'Contratos.html', 'Volver al listado');
      return;
    }
    f.fill({
      title: `Contrato ${contract.id}`,
      service: contract.service,
      datetime: `${f.date(contract.date)} ${contract.time || ''}`.trim(),
      location: contract.location,
      guests: contract.guests ?? 'Sin especificar',
      notes: contract.notes || 'Sin observaciones',
      price: contract.price
    });
    this.fillClientLink(contract.userId, contract.clientName);
    const clientRow = document.querySelector('[data-field="client"]')?.closest('.fila-dato');
    clientRow?.insertAdjacentHTML('afterend', this.detailRows(this.contactLinks(contract.email, contract.phone)));
    const guestsRow = document.querySelector('[data-field="guests"]')?.closest('.fila-dato');
    guestsRow?.insertAdjacentHTML('afterend', this.detailRows([
      ['Duración', `${contract.hours} h`],
      ['Nº de tunos', `${contract.musicians}`],
      ['Desplazamiento', contract.desplazamiento ? 'Sí, fuera de Almería capital' : 'No'],
      ['Pago', contract.paidOrderCode
        ? `<strong>${contract.paidOrderStatus === 'Reembolsado' ? 'Reembolsado' : 'Pagado en la web'}</strong> · <a class="td-underline" href="PedidoDetalle.html?id=${encodeURIComponent(contract.paidOrderCode)}">${f.esc(contract.paidOrderCode)}</a>`
        : 'Sin pagar (solicitud directa)']
    ]));

    const select = document.getElementById('detail-status');
    const saveBtn = document.getElementById('detail-status-save');
    if (select && saveBtn) {
      select.value = contract.status;
      saveBtn.addEventListener('click', async () => {
        const res = await TunaDB.contracts.updateStatusAsync(contract.id, select.value);
        if (res.success) {
          TunaApp.showToast(`Contrato ${contract.id} actualizado a «${select.value}»`, 'success');
          if (select.value !== 'Pendiente') document.getElementById('detail-accept')?.remove();
        } else {
          TunaApp.showToast(res.error || 'No se pudo actualizar el estado del contrato.', 'error');
        }
      });

      // Botón rápido para aceptar contrato cuando está pendiente
      if (contract.status === 'Pendiente') {
        const acceptBtn = document.createElement('button');
        acceptBtn.type = 'button';
        acceptBtn.id = 'detail-accept';
        acceptBtn.className = 'btn btn-gold';
        acceptBtn.textContent = 'Aceptar contrato';
        acceptBtn.addEventListener('click', async () => {
          acceptBtn.disabled = true;
          const res = await TunaDB.contracts.updateStatusAsync(contract.id, 'Confirmado');
          if (res.success) {
            select.value = 'Confirmado';
            acceptBtn.remove();
            TunaApp.showToast(`Contrato ${contract.id} aceptado (Confirmado)`, 'success');
          } else {
            acceptBtn.disabled = false;
            TunaApp.showToast(res.error || 'No se pudo aceptar el contrato.', 'error');
          }
        });
        saveBtn.insertAdjacentElement('beforebegin', acceptBtn);
      }

      // Botón adicional para eliminar contrato
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-outline btn-peligro';
      delBtn.textContent = 'Cancelar contrato';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`¿Cancelar el contrato ${contract.id}? La fecha quedará libre en el calendario.`)) return;
        const res = await TunaDB.contracts.deleteAsync(contract.id);
        if (res.success) {
          TunaApp.showToast(`Contrato ${contract.id} cancelado`, 'info');
          setTimeout(() => { window.location.href = 'Contratos.html'; }, 450);
        } else {
          TunaApp.showToast(res.error || 'No se pudo eliminar el contrato.', 'error');
        }
      });
      saveBtn.insertAdjacentElement('afterend', delBtn);
    }
  },

  // =========================================================================
  // 3. PEDIDOS MULTICRITERIO Y DETALLE MULTI-TABLA (Pedidos.html, PedidoDetalle.html)
  // =========================================================================
  orderRows(list) {
    const f = TunaApp.format;
    return list.map((o) => `
      <tr>
        <td><strong>${f.esc(o.id)}</strong></td>
        <td>${f.esc(this.clientName(o.userId, o.clientName))}</td>
        <td>${f.esc(f.date(o.date))}</td>
        <td>${f.money(o.total)} <small class="c-muted">(${f.esc(o.paymentMethod || 'Tarjeta')})</small></td>
        <td>${f.orderBadge(o.status)}</td>
        <td><a href="PedidoDetalle.html?id=${encodeURIComponent(o.id)}">Gestionar</a></td>
      </tr>
    `).join('');
  },

  initOrdersPage(tbody) {
    const searchInput = document.querySelector('main input[type="search"]');
    const statusSel = document.querySelector('main select');
    const searchBtn = document.querySelector('main button[type="button"]');
    const filterBar = searchInput?.parentElement;

    if (statusSel) {
      statusSel.innerHTML = `
        <option value="all">Todos los estados</option>
        <option value="Pendiente">Pendiente</option>
        <option value="En preparación">En preparación</option>
        <option value="Enviado">Enviado</option>
        <option value="Entregado">Entregado</option>
        <option value="Devolución solicitada">Devolución solicitada</option>
        <option value="Devuelto">Devuelto</option>
      `;
    }

    let methodSel = null;
    let sortSel = null;
    if (filterBar && !document.getElementById('orders-method-filter')) {
      filterBar.style.flexWrap = 'wrap';
      filterBar.insertAdjacentHTML('beforeend', `
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="orders-method-filter" aria-label="Filtrar por método de pago">
          <option value="all">Todos los pagos</option>
          <option value="Tarjeta">Tarjeta</option>
          <option value="Bizum">Bizum</option>
          <option value="Transferencia">Transferencia</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="orders-sort-filter" aria-label="Ordenar pedidos">
          <option value="recent">Más recientes</option>
          <option value="total_desc">Mayor importe</option>
          <option value="total_asc">Menor importe</option>
          <option value="oldest">Más antiguos</option>
        </select>
        <a href="${TunaDB.apiUrl('order', 'exportXml')}" id="orders-export-xml" class="btn btn-outline h-38 p-0-12 fs-12 d-inline-flex items-center">Exportar XML</a>
      `);
      methodSel = document.getElementById('orders-method-filter');
      sortSel = document.getElementById('orders-sort-filter');
    }

    let lastQuery = 0;
    const applyFilter = async () => {
      const query = ++lastQuery;
      const filters = {
        search: searchInput?.value.trim() || '',
        status: statusSel?.value || 'all',
        method: methodSel?.value || 'all',
        sortBy: sortSel?.value || 'recent'
      };
      const xmlLink = document.getElementById('orders-export-xml');
      if (xmlLink) xmlLink.href = TunaDB.apiUrl('order', 'exportXml', filters);
      const list = await TunaDB.orders.filterAsync(filters);
      if (query !== lastQuery) return;
      TunaApp.format.setCount('admin-orders-count', list.length, 'pedido encontrado', 'pedidos encontrados');
      tbody.innerHTML = this.orderRows(list) || TunaApp.format.emptyRow(6, 'No hay pedidos con los criterios seleccionados.');
    };

    searchBtn?.addEventListener('click', applyFilter);
    searchInput?.addEventListener('input', applyFilter);
    statusSel?.addEventListener('change', applyFilter);
    methodSel?.addEventListener('change', applyFilter);
    sortSel?.addEventListener('change', applyFilter);
    applyFilter();
  },

  renderOrderDetail() {
    const f = TunaApp.format;
    const order = TunaDB.orders.getById(f.queryId());
    if (!order) {
      f.notFound('Pedido no encontrado', 'Este pedido no existe.', 'Pedidos.html', 'Volver al listado');
      return;
    }
    f.fill({ title: `Pedido ${order.id}`, date: f.date(order.date), address: order.address });
    this.fillClientLink(order.userId, order.clientName);
    document.querySelector('[data-field="address"]')?.closest('p')?.insertAdjacentHTML('afterend', `<div class="d-flex flex-column gap-0">${this.detailRows([
      ...this.contactLinks(order.clientEmail, order.clientPhone),
      ['Recibe el pedido', f.esc(order.envio_destinatario && order.envio_destinatario !== order.clientName ? order.envio_destinatario : '')],
      ['Notas de entrega', f.esc(order.notes || '')]
    ])}</div>`);
    document.getElementById('detail-items').innerHTML = f.orderItemRows(order);

    // Mostrar registros asociados de las tablas MySQL `pagos` y `facturas`
    if ((order.payment || order.invoice) && !document.getElementById('order-mysql-relations')) {
      const pay = order.payment || {};
      const inv = order.invoice || {};
      const box = document.createElement('section');
      box.id = 'order-mysql-relations';
      box.className = 'relaciones-mysql';
      box.innerHTML = `
        <div>
          <strong class="d-block c-accent mb-4">Pago</strong>
          Método: <strong>${f.esc(pay.method || order.paymentMethod || 'Tarjeta')}</strong> (${f.esc(pay.masked || '-')})<br>
          Referencia pasarela: <code>${f.esc(pay.reference || '-')}</code> · Estado: <strong>${f.esc(pay.status || 'Completado')}</strong>
        </div>
        <div>
          <strong class="d-block c-accent mb-4">Factura</strong>
          Nº Factura: <code>${f.esc(inv.invoiceNumber || '-')}</code> · Emitida: ${f.esc(inv.issuedAt || order.date || '-')}<br>
          DNI / NIF: <strong>${f.esc(inv.clientDni || 'No facilitado')}</strong><br>
          Dirección fiscal: ${f.esc(inv.fiscalAddress || order.address || '-')}<br>
          Base imponible: ${f.money(inv.taxBase || 0)} + IVA (${f.esc(String(inv.vatRate || 21))}%): ${f.money(inv.vatAmount || 0)}<br>
          <span class="d-flex gap-8 flex-wrap mt-8">
            <a class="btn btn-outline fs-12" style="display:inline-flex" href="${TunaDB.apiUrl('order', 'downloadInvoicePdf', { id: order.id })}">Descargar Factura (PDF)</a>
            <button class="btn btn-outline fs-12" type="button" data-email-invoice="${f.esc(order.id)}">Enviar factura por correo</button>
          </span>
        </div>
      `;
      document.getElementById('detail-items').closest('table')?.insertAdjacentElement('afterend', box);
      TunaDB.orders.bindEmailInvoiceButton(box.querySelector('[data-email-invoice]'));
    }

    const request = order.returnRequest;
    const returnInfo = document.getElementById('detail-return');
    if (request && returnInfo) {
      returnInfo.hidden = false;
      returnInfo.textContent = `Devolución solicitada: ${(request.items || []).join(', ')}. Motivo: ${request.reason}.${request.comments ? ` Comentarios: ${request.comments}` : ''}`;
    }

    const select = document.getElementById('detail-status');
    const saveBtn = document.getElementById('detail-status-save');
    if (select && saveBtn) {
      select.value = order.status;
      saveBtn.addEventListener('click', async () => {
        const res = await TunaDB.orders.updateStatusAsync(order.id, select.value);
        if (res.success) {
          TunaApp.showToast(`Pedido ${order.id} actualizado a «${select.value}»`, 'success');
        } else {
          TunaApp.showToast(res.error || 'No se pudo actualizar el estado del pedido.', 'error');
        }
      });

      // Borrado del pedido (con sus líneas, pago y factura por ON DELETE CASCADE)
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-outline btn-peligro';
      delBtn.textContent = 'Cancelar pedido';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`¿Cancelar el pedido ${order.id}? Se devolverá el importe y se repondrá el stock.`)) return;
        const res = await TunaDB.orders.deleteAsync(order.id);
        if (res.success) {
          TunaApp.showToast(`Pedido ${order.id} cancelado`, 'info');
          setTimeout(() => { window.location.href = 'Pedidos.html'; }, 450);
        } else {
          TunaApp.showToast(res.error || 'No se pudo eliminar el pedido.', 'error');
        }
      });
      saveBtn.insertAdjacentElement('afterend', delBtn);
    }
  },

  // =========================================================================
  // 4. CLIENTES MULTICRITERIO (Clientes.html, FichaCliente.html)
  // =========================================================================
  initClientsPage(tbody) {
    const f = TunaApp.format;
    const searchInput = document.querySelector('main input[type="search"]');
    const searchBtn = document.querySelector('main button[type="button"]');
    const filterBar = searchInput?.parentElement;

    let sortSel = null;
    if (filterBar && !document.getElementById('clients-sort')) {
      filterBar.style.flexWrap = 'wrap';
      filterBar.insertAdjacentHTML('beforeend', `
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="clients-sort" aria-label="Ordenar clientes">
          <option value="name">Ordenar por nombre (A-Z)</option>
          <option value="orders">Más pedidos realizados</option>
          <option value="contracts">Más actuaciones contratadas</option>
        </select>
      `);
      sortSel = document.getElementById('clients-sort');
    }

    const render = () => {
      const q = (searchInput?.value || '').toLowerCase().trim();
      const sort = sortSel?.value || 'name';
      let clients = TunaDB.users.getAll().filter(u => u.rol === 'cliente');

      if (q) {
        clients = clients.filter(u =>
          `${u.nombre} ${u.apellidos || ''}`.toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.telefono || '').toLowerCase().includes(q)
        );
      }

      clients = [...clients].sort((a, b) => {
        if (sort === 'orders') return TunaDB.orders.getByUser(b.id).length - TunaDB.orders.getByUser(a.id).length;
        if (sort === 'contracts') return TunaDB.contracts.getByUser(b.id).length - TunaDB.contracts.getByUser(a.id).length;
        return `${a.nombre} ${a.apellidos}`.localeCompare(`${b.nombre} ${b.apellidos}`);
      });

      f.setCount('admin-clients-count', clients.length, 'cliente', 'clientes');
      tbody.innerHTML = clients.map((u) => `
        <tr>
          <td>${f.esc(`${u.nombre} ${u.apellidos || ''}`.trim())}</td>
          <td>${f.esc(u.email)}</td>
          <td>${f.esc(u.telefono)}</td>
          <td>${TunaDB.contracts.getByUser(u.id).length}</td>
          <td>${TunaDB.orders.getByUser(u.id).length}</td>
          <td><a href="FichaCliente.html?id=${encodeURIComponent(u.id)}">Ver ficha</a></td>
        </tr>
      `).join('') || f.emptyRow(6, 'No hay clientes que coincidan.');
    };

    searchBtn?.addEventListener('click', render);
    searchInput?.addEventListener('input', render);
    sortSel?.addEventListener('change', render);
    render();
  },

  getClientFromUrl() {
    const client = TunaDB.users.getById(Number(TunaApp.format.queryId()));
    if (!client || client.rol !== 'cliente') {
      TunaApp.format.notFound('Cliente no encontrado', 'Este cliente no existe.', 'Clientes.html', 'Volver a la cartera');
      return null;
    }
    return client;
  },

  renderClientFile() {
    const f = TunaApp.format;
    const client = this.getClientFromUrl();
    if (!client) return;
    f.fill({
      name: `${client.nombre} ${client.apellidos || ''}`.trim(),
      email: client.email,
      phone: client.telefono,
      since: f.date(client.fechaRegistro),
      contracts: TunaDB.contracts.getByUser(client.id).length,
      orders: TunaDB.orders.getByUser(client.id).length
    });
    const query = `?id=${encodeURIComponent(client.id)}`;
    document.querySelector('main a[href="ContratosCliente.html"]').href = `ContratosCliente.html${query}`;
    document.querySelector('main a[href="PedidosCliente.html"]').href = `PedidosCliente.html${query}`;

    // Baja del cliente (borrado lógico): conserva pedidos y contratos, pero ya no puede entrar
    const back = document.querySelector('main a[href="Clientes.html"]');
    if (back && !document.getElementById('client-deactivate')) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.id = 'client-deactivate';
      delBtn.className = 'btn btn-outline btn-peligro';
      delBtn.textContent = 'Dar de baja al cliente';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`¿Dar de baja a ${client.nombre} ${client.apellidos || ''}? Ya no podrá iniciar sesión, pero se conservan sus pedidos y contratos.`)) return;
        const res = await TunaDB.users.deactivateAsync(client.id);
        if (res.success) {
          TunaApp.showToast(`Cliente ${client.email} dado de baja`, 'info');
          setTimeout(() => { window.location.href = 'Clientes.html'; }, 450);
        } else {
          TunaApp.showToast(res.error || 'No se pudo dar de baja al cliente.', 'error');
        }
      });
      back.insertAdjacentElement('beforebegin', delBtn);
    }
  },

  renderClientContracts(tbody) {
    const f = TunaApp.format;
    const client = this.getClientFromUrl();
    if (!client) return;
    f.fill({ name: `${client.nombre} ${client.apellidos || ''}`.trim() });
    document.querySelector('main a[href="FichaCliente.html"]').href = `FichaCliente.html?id=${encodeURIComponent(client.id)}`;
    tbody.innerHTML = TunaDB.contracts.getByUser(client.id).map((c) => `
      <tr>
        <td><strong>${f.esc(c.id)}</strong></td>
        <td>${f.esc(c.service)}</td>
        <td>${f.esc(f.date(c.date))}</td>
        <td>${f.contractBadge(c.status)}</td>
        <td><a href="ContratoDetalle.html?id=${encodeURIComponent(c.id)}">Ver contrato en detalle</a></td>
      </tr>
    `).join('') || f.emptyRow(5, 'Este cliente no tiene contratos.');
  },

  renderClientOrders(tbody) {
    const f = TunaApp.format;
    const client = this.getClientFromUrl();
    if (!client) return;
    f.fill({ name: `${client.nombre} ${client.apellidos || ''}`.trim() });
    document.querySelector('main a[href="FichaCliente.html"]').href = `FichaCliente.html?id=${encodeURIComponent(client.id)}`;
    tbody.innerHTML = TunaDB.orders.getByUser(client.id).map((o) => `
      <tr>
        <td><strong>${f.esc(o.id)}</strong></td>
        <td>${f.esc(f.date(o.date))}</td>
        <td>${f.money(o.total)}</td>
        <td>${f.orderBadge(o.status)}</td>
        <td><a href="PedidoDetalle.html?id=${encodeURIComponent(o.id)}">Ver pedido en detalle</a></td>
      </tr>
    `).join('') || f.emptyRow(5, 'Este cliente no tiene pedidos.');
  },

  fillClientLink(userId, fallback) {
    const link = document.querySelector('[data-field="client"]');
    if (!link) return;
    link.textContent = this.clientName(userId, fallback);
    if (userId && TunaDB.users.getById(userId)) {
      link.href = `FichaCliente.html?id=${encodeURIComponent(userId)}`;
    } else {
      link.removeAttribute('href');
    }
  },

  // =========================================================================
  // 5. CRUD COMPLETO DE PRODUCTOS (ProductoNuevo.html, ProductosGestion.html)
  // =========================================================================
  initProductCreatePage() {
    const formCard = document.querySelector('main > section');
    if (!formCard) return;

    const inputs = formCard.querySelectorAll('input');
    const [nombreEl, precioEl, stockEl, imagenEl] = inputs;
    const catSel = formCard.querySelector('select');
    const descEl = formCard.querySelector('textarea');
    const saveBtn = formCard.querySelector('button[type="button"]');

    if (precioEl) precioEl.step = '0.01';
    if (catSel) {
      catSel.innerHTML = `
        <option value="indumentaria">Indumentaria & Capas</option>
        <option value="musica">Música & Discos</option>
        <option value="instrumentos">Instrumentos & Cintas</option>
        <option value="recuerdos">Recuerdos & Souvenirs</option>
      `;
    }

    saveBtn?.addEventListener('click', async () => {
      if (window.TunaValidator) TunaValidator.clearAllErrors(formCard);
      let ok = true;
      if (!nombreEl.value || nombreEl.value.trim().length < 3) {
        if (window.TunaValidator) TunaValidator.setFieldError(nombreEl, 'El nombre del producto debe tener al menos 3 caracteres.');
        ok = false;
      }
      const pVal = parseFloat(precioEl.value);
      if (Number.isNaN(pVal) || pVal < 0.5 || pVal > 5000) {
        if (window.TunaValidator) TunaValidator.setFieldError(precioEl, 'Introduce un precio entre 0,50 € y 5.000 € (ej. 25.00).');
        ok = false;
      }
      const sVal = parseInt(stockEl.value, 10);
      if (Number.isNaN(sVal) || sVal < 0 || sVal > 10000) {
        if (window.TunaValidator) TunaValidator.setFieldError(stockEl, 'El stock debe ser un número entero entre 0 y 10.000 unidades.');
        ok = false;
      }
      if (!descEl.value || descEl.value.trim().length < 10) {
        if (window.TunaValidator) TunaValidator.setFieldError(descEl, 'Escribe una descripción de al menos 10 caracteres.');
        ok = false;
      }
      const imagen = this.readImageFile(imagenEl);
      if (imagen === null) ok = false;
      if (!ok) return;

      const res = await TunaDB.products.createAsync({
        imagen,
        nombre: nombreEl.value.trim(),
        categoria: catSel?.value || 'indumentaria',
        precio: pVal,
        stock: sVal,
        descripcion: descEl.value.trim(),
        opciones: catSel?.value === 'indumentaria' ? 'S|M|L|XL' : 'Estándar'
      });

      if (!res.success) {
        TunaApp.showToast(res.error || 'Error al crear producto.', 'error');
        return;
      }
      TunaApp.showToast(`Producto «${res.product.nombre}» dado de alta`, 'success');
      setTimeout(() => { window.location.href = 'ProductosGestion.html'; }, 550);
    });
  },

  initProductsManagePage() {
    const main = document.querySelector('main');
    if (!main) return;

    const searchInput = main.querySelector('input[type="search"]');
    const searchBtn = searchInput?.nextElementSibling;
    const filterBar = searchInput?.parentElement;
    const tbody = main.querySelector('table tbody');
    const countP = main.querySelector('.texto-ayuda');
    const detailSection = main.querySelectorAll('section')[0];

    if (!tbody || !detailSection) return;

    // Añadir selectores multicriterio y exportación XML
    if (filterBar && !document.getElementById('prod-cat-filter')) {
      filterBar.style.flexWrap = 'wrap';
      filterBar.insertAdjacentHTML('beforeend', `
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="prod-cat-filter" aria-label="Filtrar por categoría">
          <option value="all">Todas las categorías</option>
          <option value="indumentaria">Indumentaria</option>
          <option value="musica">Música</option>
          <option value="instrumentos">Instrumentos</option>
          <option value="recuerdos">Recuerdos</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="prod-stock-filter" aria-label="Filtrar por stock">
          <option value="">Cualquier stock</option>
          <option value="in_stock">Con stock (> 0)</option>
          <option value="low_stock">Stock bajo (1-5)</option>
          <option value="out_of_stock">Agotados (0)</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="prod-sort-filter" aria-label="Ordenar productos">
          <option value="orden">Orden catálogo</option>
          <option value="name_asc">Nombre (A-Z)</option>
          <option value="price_asc">Precio (menor a mayor)</option>
          <option value="price_desc">Precio (mayor a menor)</option>
          <option value="stock_asc">Stock (menor a mayor)</option>
        </select>
        <a href="${TunaDB.apiUrl('product', 'exportXml')}" id="prod-export-xml" class="btn btn-outline h-38 p-0-12 fs-12 d-inline-flex items-center">Exportar XML</a>
      `);
    }

    const detailInputs = detailSection.querySelectorAll('input');
    const [editName, editPrice, editStock, editImage] = detailInputs;
    if (filterBar && searchInput) { searchInput.style.minWidth = '220px'; searchInput.style.flex = '1 1 220px'; }
    const stockField = editStock.closest('label');
    stockField.insertAdjacentHTML('beforebegin', `
      <label class="campo"><span class="etiqueta">Precio anterior (€), si está en oferta</span><input class="control" type="number" step="0.01" min="0" id="edit-prev-price" placeholder="Vacío si no hay oferta"></label>
      <label class="campo"><span class="etiqueta">Categoría</span><select class="control" id="edit-category"><option value="indumentaria">Indumentaria</option><option value="musica">Música</option><option value="instrumentos">Instrumentos</option><option value="recuerdos">Recuerdos</option></select></label>`);
    stockField.insertAdjacentHTML('afterend', '<div id="edit-options" class="campo"></div>');
    const editPrev = document.getElementById('edit-prev-price');
    const editCat = document.getElementById('edit-category');
    const optionsBox = document.getElementById('edit-options');
    if (editPrice) editPrice.step = '0.01';
    const editDesc = detailSection.querySelector('textarea');
    const saveBtn = detailSection.querySelector('button[type="button"]');
    const deleteToggleLink = detailSection.querySelectorAll('a[data-noop="1"]')[0];
    const confirmBox = detailSection.querySelector('section');
    const [cancelDelBtn, confirmDelBtn] = confirmBox ? confirmBox.querySelectorAll('a') : [];

    if (confirmBox) confirmBox.style.display = 'none';

    let selectedProduct = null;

    const selectProduct = (prod) => {
      selectedProduct = prod;
      if (!prod) return;
      if (window.TunaValidator) TunaValidator.clearAllErrors(detailSection);
      editName.value = prod.nombre || '';
      editPrice.value = Number(prod.precio || 0).toFixed(2);
      editStock.value = prod.stock ?? 0;
      editPrev.value = prod.precio_anterior ? Number(prod.precio_anterior).toFixed(2) : '';
      editCat.value = prod.categoria || 'recuerdos';
      const opts = (prod.opciones_detalle || []).filter((o) => o.id);
      const perSize = opts.length > 1;
      stockField.hidden = perSize;
      stockField.style.display = perSize ? 'none' : '';
      optionsBox.style.display = perSize ? '' : 'none';
      optionsBox.innerHTML = perSize ? `<span class="etiqueta">Stock por talla u opción</span>${opts.map((o) => `
        <label class="d-flex items-center justify-between gap-10 fs-12_5"><span>${TunaApp.format.esc(o.nombre)}</span><input class="control" style="width:110px" type="number" min="0" max="10000" data-option-id="${o.id}" value="${o.stock ?? ''}" placeholder="Sin límite"></label>`).join('')}` : '';
      editDesc.value = prod.descripcion || '';
      if (editImage) editImage.value = '';
      if (confirmBox) confirmBox.style.display = 'none';
    };

    let lastQuery = 0;
    const loadTable = async () => {
      const query = ++lastQuery;
      const filters = {
        search: searchInput?.value.trim() || '',
        category: document.getElementById('prod-cat-filter')?.value || 'all',
        stockStatus: document.getElementById('prod-stock-filter')?.value || '',
        sortBy: document.getElementById('prod-sort-filter')?.value || 'orden'
      };
      const xmlLink = document.getElementById('prod-export-xml');
      if (xmlLink) xmlLink.href = TunaDB.apiUrl('product', 'exportXml', filters);
      const list = await TunaDB.products.filterAsync(filters);
      if (query !== lastQuery) return;

      const esc = TunaApp.format.esc;
      tbody.innerHTML = list.map(p => `
        <tr>
          <td class="p-9-10 border-b-line-soft fs-12_5">
            <strong>${esc(p.nombre)}</strong>
            <span class="d-block fs-11 c-muted">${esc(p.categoria_nombre || p.categoria)}</span>
          </td>
          <td class="p-9-10 border-b-line-soft fs-12_5">${TunaApp.format.money(p.precio)}</td>
          <td class="p-9-10 border-b-line-soft fs-12_5">${p.stock}</td>
          <td class="p-9-10 border-b-line-soft fs-12_5">
            <button class="bg-none border-none c-accent fw-700 cursor-pointer fs-12" type="button" data-edit-id="${p.id}">Editar</button>
          </td>
        </tr>
      `).join('') || TunaApp.format.emptyRow(4, 'No se encontraron productos con esos filtros.');

      if (countP) countP.textContent = `Mostrando ${list.length} ${list.length === 1 ? 'producto' : 'productos'}`;

      tbody.querySelectorAll('[data-edit-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          const found = list.find(x => Number(x.id) === Number(btn.getAttribute('data-edit-id')));
          if (found) selectProduct(found);
        });
      });

      if (list.length > 0 && (!selectedProduct || !list.some(x => x.id === selectedProduct.id))) {
        selectProduct(list[0]);
      }
    };

    saveBtn?.addEventListener('click', async () => {
      if (!selectedProduct) return;
      if (window.TunaValidator) TunaValidator.clearAllErrors(detailSection);
      let ok = true;
      if (editName.value.trim().length < 3) {
        if (window.TunaValidator) TunaValidator.setFieldError(editName, 'Mínimo 3 caracteres para el nombre.');
        ok = false;
      }
      const pVal = parseFloat(editPrice.value);
      if (Number.isNaN(pVal) || pVal < 0.5 || pVal > 5000) {
        if (window.TunaValidator) TunaValidator.setFieldError(editPrice, 'El precio debe estar entre 0,50 € y 5.000 €.');
        ok = false;
      }
      const sVal = parseInt(editStock.value, 10);
      if (Number.isNaN(sVal) || sVal < 0 || sVal > 10000) {
        if (window.TunaValidator) TunaValidator.setFieldError(editStock, 'El stock debe estar entre 0 y 10.000 unidades.');
        ok = false;
      }
      if (editDesc.value.trim().length < 10) {
        if (window.TunaValidator) TunaValidator.setFieldError(editDesc, 'La descripción debe tener al menos 10 caracteres.');
        ok = false;
      }
      const imagen = this.readImageFile(editImage);
      if (imagen === null) ok = false;
      if (!ok) return;

      const res = await TunaDB.products.updateAsync({
        imagen,
        id: selectedProduct.id,
        nombre: editName.value.trim(),
        precio: pVal,
        stock: sVal,
        descripcion: editDesc.value.trim(),
        categoria: editCat.value,
        precio_anterior: editPrev.value,
        ...(optionsBox.querySelector('[data-option-id]') ? {
          opciones_stock: JSON.stringify([...optionsBox.querySelectorAll('[data-option-id]')].map((i) => ({ id: Number(i.dataset.optionId), stock: i.value })))
        } : {})
      });
      if (res.success) {
        if (res.product) selectProduct(res.product);
        TunaApp.showToast(`Producto «${editName.value.trim()}» actualizado`, 'success');
        loadTable();
      } else {
        TunaApp.showToast(res.error || 'Error al guardar cambios.', 'error');
      }
    });

    deleteToggleLink?.removeAttribute('data-noop');
    deleteToggleLink?.addEventListener('click', (e) => {
      e.preventDefault();
      if (selectedProduct && confirmBox) confirmBox.style.display = 'flex';
    });
    cancelDelBtn?.removeAttribute('data-noop');
    cancelDelBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      if (confirmBox) confirmBox.style.display = 'none';
    });
    confirmDelBtn?.removeAttribute('data-noop');
    confirmDelBtn?.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!selectedProduct) return;
      const deletedName = selectedProduct.nombre;
      const res = await TunaDB.products.deleteAsync(selectedProduct.id);
      if (res.success) {
        selectedProduct = null;
        if (confirmBox) confirmBox.style.display = 'none';
        TunaApp.showToast(`Producto «${deletedName}» eliminado`, 'info');
        loadTable();
      } else {
        TunaApp.showToast(res.error || 'No se pudo eliminar el registro.', 'error');
      }
    });

    searchBtn?.addEventListener('click', loadTable);
    searchInput?.addEventListener('input', loadTable);
    ['prod-cat-filter', 'prod-stock-filter', 'prod-sort-filter'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', loadTable);
    });
    loadTable();
  },

  // =========================================================================
  // 6. CRUD COMPLETO DE MIEMBROS (MiembroNuevo.html, MiembrosGestion.html)
  // =========================================================================
  initMemberCreatePage() {
    const formCard = document.querySelector('main > section');
    if (!formCard) return;
    const inputs = formCard.querySelectorAll('input');
    const [nombreEl, instrEl, anioEl, fotoEl] = inputs;
    const bioEl = formCard.querySelector('textarea');
    const saveBtn = formCard.querySelector('button[type="button"]');

    saveBtn?.addEventListener('click', async () => {
      if (window.TunaValidator) TunaValidator.clearAllErrors(formCard);
      let ok = true;
      if (window.TunaValidator && !TunaValidator.validatePersonName(nombreEl, 'El nombre del miembro', 3)) ok = false;
      if (!instrEl.value || instrEl.value.trim().length < 2) {
        if (window.TunaValidator) TunaValidator.setFieldError(instrEl, 'Indica el instrumento principal (ej. Guitarra, Bandurria, Laúd).');
        ok = false;
      }
      const yr = parseInt(anioEl.value, 10);
      const maxYr = new Date().getFullYear() + 1;
      if (Number.isNaN(yr) || yr < 1993 || yr > maxYr) {
        if (window.TunaValidator) TunaValidator.setFieldError(anioEl, `El año de ingreso debe estar entre 1993 (fundación) y ${maxYr}.`);
        ok = false;
      }
      const foto = this.readImageFile(fotoEl);
      if (foto === null) ok = false;
      if (!ok) return;

      const res = await TunaDB.members.createAsync({
        foto,
        nombre: nombreEl.value.trim(),
        instrumento: instrEl.value.trim(),
        anio_ingreso: yr,
        biografia: bioEl?.value.trim() || ''
      });
      if (!res.success) {
        TunaApp.showToast(res.error || 'Error al registrar miembro.', 'error');
        return;
      }
      TunaApp.showToast(`Miembro «${res.member.nombre}» registrado`, 'success');
      setTimeout(() => { window.location.href = 'MiembrosGestion.html'; }, 550);
    });
  },

  initMembersManagePage() {
    const main = document.querySelector('main');
    if (!main) return;

    const searchInput = main.querySelector('input[type="search"]');
    const searchBtn = searchInput?.nextElementSibling;
    const filterBar = searchInput?.parentElement;
    const tbody = main.querySelector('table tbody');
    const countP = main.querySelector('.texto-ayuda');
    const detailSection = main.querySelectorAll('section')[0];
    if (!tbody || !detailSection) return;

    if (filterBar && !document.getElementById('mem-instr-filter')) {
      filterBar.style.flexWrap = 'wrap';
      filterBar.insertAdjacentHTML('beforeend', `
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="mem-instr-filter" aria-label="Filtrar por instrumento">
          <option value="all">Todos los instrumentos</option>
          <option value="Guitarra">Guitarra</option>
          <option value="Bandurria">Bandurria</option>
          <option value="Laúd">Laúd</option>
          <option value="Pandero">Pandero</option>
          <option value="Acordeón">Acordeón</option>
          <option value="Voz">Voz</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="mem-sort-filter" aria-label="Ordenar miembros">
          <option value="orden">Orden habitual</option>
          <option value="name_asc">Nombre (A-Z)</option>
          <option value="year_asc">Mayor antigüedad</option>
          <option value="year_desc">Incorporación reciente</option>
        </select>
      `);
    }

    const [editName, editInstr, editYear, editPhoto] = detailSection.querySelectorAll('input');
    const editBio = detailSection.querySelector('textarea');
    const saveBtn = detailSection.querySelector('button[type="button"]');
    const deleteToggleLink = detailSection.querySelectorAll('a[data-noop="1"]')[0];
    const confirmBox = detailSection.querySelector('section');
    const [cancelDelBtn, confirmDelBtn] = confirmBox ? confirmBox.querySelectorAll('a') : [];
    if (confirmBox) confirmBox.style.display = 'none';

    let selectedMember = null;
    const selectMember = (m) => {
      selectedMember = m;
      if (!m) return;
      if (window.TunaValidator) TunaValidator.clearAllErrors(detailSection);
      editName.value = m.nombre || '';
      editInstr.value = m.instrumento || '';
      editYear.value = m.anio_ingreso || 2020;
      if (editPhoto) editPhoto.value = '';
      if (editBio) editBio.value = m.biografia || '';
      if (confirmBox) confirmBox.style.display = 'none';
    };

    const loadTable = async () => {
      const list = await TunaDB.members.filterAsync({
        search: searchInput?.value.trim() || '',
        instrument: document.getElementById('mem-instr-filter')?.value || 'all',
        sortBy: document.getElementById('mem-sort-filter')?.value || 'orden'
      });

      const esc = TunaApp.format.esc;
      tbody.innerHTML = list.map(m => `
        <tr>
          <td class="p-9-10 border-b-line-soft fs-12_5"><strong>${esc(m.nombre)}</strong></td>
          <td class="p-9-10 border-b-line-soft fs-12_5">${esc(m.instrumento)}</td>
          <td class="p-9-10 border-b-line-soft fs-12_5">${esc(m.anio_ingreso)}</td>
          <td class="p-9-10 border-b-line-soft fs-12_5">
            <button class="bg-none border-none c-accent fw-700 cursor-pointer fs-12" type="button" data-edit-id="${m.id}">Editar</button>
          </td>
        </tr>
      `).join('') || TunaApp.format.emptyRow(4, 'No hay miembros con esos criterios.');

      if (countP) countP.textContent = `Mostrando ${list.length} ${list.length === 1 ? 'miembro' : 'miembros'} activos`;

      tbody.querySelectorAll('[data-edit-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          const found = list.find(x => Number(x.id) === Number(btn.getAttribute('data-edit-id')));
          if (found) selectMember(found);
        });
      });

      if (list.length > 0 && (!selectedMember || !list.some(x => x.id === selectedMember.id))) {
        selectMember(list[0]);
      }
    };

    saveBtn?.addEventListener('click', async () => {
      if (!selectedMember) return;
      if (window.TunaValidator) TunaValidator.clearAllErrors(detailSection);
      let ok = true;
      if (window.TunaValidator && !TunaValidator.validatePersonName(editName, 'El nombre', 3)) ok = false;
      if (editInstr.value.trim().length < 2) {
        if (window.TunaValidator) TunaValidator.setFieldError(editInstr, 'Indica un instrumento válido.');
        ok = false;
      }
      const yr = parseInt(editYear.value, 10);
      if (Number.isNaN(yr) || yr < 1993 || yr > new Date().getFullYear() + 1) {
        if (window.TunaValidator) TunaValidator.setFieldError(editYear, 'Año fuera de rango (1993 - actual).');
        ok = false;
      }
      const foto = this.readImageFile(editPhoto);
      if (foto === null) ok = false;
      if (!ok) return;

      const res = await TunaDB.members.updateAsync({
        foto,
        id: selectedMember.id,
        nombre: editName.value.trim(),
        instrumento: editInstr.value.trim(),
        anio_ingreso: yr,
        biografia: editBio ? editBio.value.trim() : (selectedMember.biografia || '')
      });
      if (!res.success) {
        TunaApp.showToast(res.error || 'Error al actualizar el miembro.', 'error');
        return;
      }
      if (res.member) selectMember(res.member);
      TunaApp.showToast(`Miembro «${editName.value.trim()}» actualizado`, 'success');
      loadTable();
    });

    deleteToggleLink?.removeAttribute('data-noop');
    deleteToggleLink?.addEventListener('click', (e) => {
      e.preventDefault();
      if (selectedMember && confirmBox) confirmBox.style.display = 'flex';
    });
    cancelDelBtn?.removeAttribute('data-noop');
    cancelDelBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      if (confirmBox) confirmBox.style.display = 'none';
    });
    confirmDelBtn?.removeAttribute('data-noop');
    confirmDelBtn?.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!selectedMember) return;
      const name = selectedMember.nombre;
      const res = await TunaDB.members.deleteAsync(selectedMember.id);
      if (res.success) {
        selectedMember = null;
        if (confirmBox) confirmBox.style.display = 'none';
        TunaApp.showToast(`Miembro «${name}» dado de baja`, 'info');
        loadTable();
      } else {
        TunaApp.showToast(res.error || 'No se pudo eliminar el registro.', 'error');
      }
    });

    searchBtn?.addEventListener('click', loadTable);
    searchInput?.addEventListener('input', loadTable);
    ['mem-instr-filter', 'mem-sort-filter'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', loadTable);
    });
    loadTable();
  },

  // =========================================================================
  // 7. CRUD COMPLETO DE CERTÁMENES (CertamenNuevo.html, CertamenesGestion.html)
  // =========================================================================
  initContestCreatePage() {
    const formCard = document.querySelector('main > section');
    if (!formCard) return;

    // CertamenNuevo.html no traía botones de Guardar/Cancelar: los inyectamos limpiamente
    if (!formCard.querySelector('button')) {
      formCard.insertAdjacentHTML('beforeend', `
        <div class="d-flex gap-12 items-center mt-6">
          <button class="btn btn-primary" type="button" id="contest-create-save">Guardar certamen</button>
          <a class="td-none fs-14 d-inline-flex items-center justify-center c-ink p-11-20 border-line" href="Certamenes.html">Cancelar</a>
        </div>
      `);
    }

    const inputs = formCard.querySelectorAll('input');
    const [nombreEl, fechaEl, lugarEl, cartelEl] = inputs;
    const premiosEl = formCard.querySelector('textarea');
    const saveBtn = formCard.querySelector('button[type="button"]');

    saveBtn?.addEventListener('click', async () => {
      if (window.TunaValidator) TunaValidator.clearAllErrors(formCard);
      let ok = true;
      if (!nombreEl.value || nombreEl.value.trim().length < 3) {
        if (window.TunaValidator) TunaValidator.setFieldError(nombreEl, 'Introduce el nombre del certamen (mín. 3 caracteres).');
        ok = false;
      }
      if (!fechaEl.value) {
        if (window.TunaValidator) TunaValidator.setFieldError(fechaEl, 'Selecciona la fecha de celebración del certamen.');
        ok = false;
      }
      if (!lugarEl.value || lugarEl.value.trim().length < 2) {
        if (window.TunaValidator) TunaValidator.setFieldError(lugarEl, 'Indica la ciudad o sede del certamen (ej. Granada).');
        ok = false;
      }
      const cartel = this.readImageFile(cartelEl);
      if (cartel === null) ok = false;
      if (!ok) return;

      const res = await TunaDB.contests.createAsync({
        cartel,
        nombre: nombreEl.value.trim(),
        fecha: fechaEl.value,
        lugar: lugarEl.value.trim(),
        premios: premiosEl?.value.trim() || ''
      });
      if (!res.success) {
        TunaApp.showToast(res.error || 'Error al crear el certamen.', 'error');
        return;
      }
      TunaApp.showToast(`Certamen «${res.contest.nombre}» guardado`, 'success');
      setTimeout(() => { window.location.href = 'CertamenesGestion.html'; }, 550);
    });
  },

  initContestsManagePage() {
    const main = document.querySelector('main');
    if (!main) return;

    const searchInput = main.querySelector('input[type="search"]');
    const searchBtn = searchInput?.nextElementSibling;
    const filterBar = searchInput?.parentElement;
    const tbody = main.querySelector('table tbody');
    const countP = main.querySelector('.texto-ayuda');
    const detailSection = main.querySelectorAll('section')[0];
    if (!tbody || !detailSection) return;

    if (filterBar && !document.getElementById('cert-sort-filter')) {
      filterBar.style.flexWrap = 'wrap';
      filterBar.insertAdjacentHTML('beforeend', `
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="cert-city-filter" aria-label="Filtrar por sede">
          <option value="all">Todas las sedes</option>
          <option value="Almería">Almería</option>
          <option value="Granada">Granada</option>
          <option value="Murcia">Murcia</option>
          <option value="Madrid">Madrid</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="cert-sort-filter" aria-label="Ordenar certámenes">
          <option value="fecha_desc">Más recientes primero</option>
          <option value="fecha_asc">Más antiguos primero</option>
          <option value="name_asc">Nombre (A-Z)</option>
        </select>
        <button type="button" id="cert-export-json" class="btn btn-outline h-38 p-0-12 fs-12">Exportar JSON</button>
      `);
      document.getElementById('cert-export-json')?.addEventListener('click', () => {
        this.exportJsonFile('certamenes_tuna.json', TunaDB.contests.getAll());
      });
    }

    const [editName, editDate, editLugar, editCartel] = detailSection.querySelectorAll('input');
    const editPremios = detailSection.querySelector('textarea');
    const saveBtn = detailSection.querySelector('button[type="button"]');
    const deleteToggleLink = detailSection.querySelectorAll('a[data-noop="1"]')[0];
    const confirmBox = detailSection.querySelector('section');
    const [cancelDelBtn, confirmDelBtn] = confirmBox ? confirmBox.querySelectorAll('a') : [];
    if (confirmBox) confirmBox.style.display = 'none';

    let selectedContest = null;
    const selectContest = (c) => {
      selectedContest = c;
      if (!c) return;
      if (window.TunaValidator) TunaValidator.clearAllErrors(detailSection);
      editName.value = c.nombre || '';
      editDate.value = c.fecha || '';
      editLugar.value = c.lugar || '';
      editPremios.value = c.premios || '';
      if (editCartel) editCartel.value = '';
      if (confirmBox) confirmBox.style.display = 'none';
    };

    const loadTable = async () => {
      const list = await TunaDB.contests.filterAsync({
        search: searchInput?.value.trim() || '',
        lugar: document.getElementById('cert-city-filter')?.value || 'all',
        sortBy: document.getElementById('cert-sort-filter')?.value || 'fecha_desc'
      });

      const f = TunaApp.format;
      tbody.innerHTML = list.map(c => `
        <tr>
          <td class="p-9-10 border-b-line-soft fs-12_5">
            <strong>${f.esc(c.nombre)}</strong>
            ${c.premios ? `<span class="d-block fs-11 c-gold-dark">🏆 ${f.esc(c.premios)}</span>` : ''}
          </td>
          <td class="p-9-10 border-b-line-soft fs-12_5">${f.esc(f.date(c.fecha))}</td>
          <td class="p-9-10 border-b-line-soft fs-12_5">${f.esc(c.lugar)}</td>
          <td class="p-9-10 border-b-line-soft fs-12_5">
            <button class="bg-none border-none c-accent fw-700 cursor-pointer fs-12" type="button" data-edit-id="${c.id}">Editar</button>
          </td>
        </tr>
      `).join('') || f.emptyRow(4, 'No hay certámenes con los criterios seleccionados.');

      if (countP) countP.textContent = `Mostrando ${list.length} ${list.length === 1 ? 'certamen' : 'certámenes'}`;

      tbody.querySelectorAll('[data-edit-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          const found = list.find(x => Number(x.id) === Number(btn.getAttribute('data-edit-id')));
          if (found) selectContest(found);
        });
      });

      if (list.length > 0 && (!selectedContest || !list.some(x => x.id === selectedContest.id))) {
        selectContest(list[0]);
      }
    };

    saveBtn?.addEventListener('click', async () => {
      if (!selectedContest) return;
      if (window.TunaValidator) TunaValidator.clearAllErrors(detailSection);
      let ok = true;
      if (editName.value.trim().length < 3) {
        if (window.TunaValidator) TunaValidator.setFieldError(editName, 'Nombre mínimo de 3 caracteres.');
        ok = false;
      }
      if (!editDate.value) {
        if (window.TunaValidator) TunaValidator.setFieldError(editDate, 'Selecciona una fecha válida.');
        ok = false;
      }
      if (editLugar.value.trim().length < 2) {
        if (window.TunaValidator) TunaValidator.setFieldError(editLugar, 'Indica la ciudad.');
        ok = false;
      }
      const cartel = this.readImageFile(editCartel);
      if (cartel === null) ok = false;
      if (!ok) return;

      const res = await TunaDB.contests.updateAsync({
        cartel,
        id: selectedContest.id,
        nombre: editName.value.trim(),
        fecha: editDate.value,
        lugar: editLugar.value.trim(),
        premios: editPremios.value.trim()
      });
      if (!res.success) {
        TunaApp.showToast(res.error || 'Error al guardar cambios.', 'error');
        return;
      }
      if (res.contest) selectContest(res.contest);
      TunaApp.showToast(`Certamen «${editName.value.trim()}» actualizado`, 'success');
      loadTable();
    });

    deleteToggleLink?.removeAttribute('data-noop');
    deleteToggleLink?.addEventListener('click', (e) => {
      e.preventDefault();
      if (selectedContest && confirmBox) confirmBox.style.display = 'flex';
    });
    cancelDelBtn?.removeAttribute('data-noop');
    cancelDelBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      if (confirmBox) confirmBox.style.display = 'none';
    });
    confirmDelBtn?.removeAttribute('data-noop');
    confirmDelBtn?.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!selectedContest) return;
      const name = selectedContest.nombre;
      const res = await TunaDB.contests.deleteAsync(selectedContest.id);
      if (res.success) {
        selectedContest = null;
        if (confirmBox) confirmBox.style.display = 'none';
        TunaApp.showToast(`Certamen «${name}» eliminado`, 'info');
        loadTable();
      } else {
        TunaApp.showToast(res.error || 'No se pudo eliminar el registro.', 'error');
      }
    });

    searchBtn?.addEventListener('click', loadTable);
    searchInput?.addEventListener('input', loadTable);
    ['cert-city-filter', 'cert-sort-filter'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', loadTable);
    });
    loadTable();
  }
};

document.addEventListener('DOMContentLoaded', () => {
  const el = (id) => document.getElementById(id);
  const page = window.location.pathname.split('/').pop();

  if (el('admin-contracts-tbody')) TunaAdmin.initContractsPage(el('admin-contracts-tbody'));
  if (el('admin-orders-tbody')) TunaAdmin.initOrdersPage(el('admin-orders-tbody'));
  if (el('admin-last-contracts')) {
    TunaAdmin.renderDashboard();
    // Repintar las gráficas con los meses del idioma nuevo
    document.addEventListener('tuna:langchange', () => {
      TunaAdmin.renderStats(TunaDB.contracts.getAll(), TunaDB.orders.getAll());
    });
  }
  if (el('admin-clients-tbody')) TunaAdmin.initClientsPage(el('admin-clients-tbody'));
  if (el('admin-client-contracts-tbody')) TunaAdmin.renderClientContracts(el('admin-client-contracts-tbody'));
  if (el('admin-client-orders-tbody')) TunaAdmin.renderClientOrders(el('admin-client-orders-tbody'));

  if (page === 'FichaCliente.html') TunaAdmin.renderClientFile();
  if (page === 'Solicitudes.html') TunaAdmin.initJoinPage();
  if (page === 'ContratoDetalle.html') TunaAdmin.renderContractDetail();
  if (page === 'PedidoDetalle.html') TunaAdmin.renderOrderDetail();

  if (page === 'ProductoNuevo.html') TunaAdmin.initProductCreatePage();
  if (page === 'ProductosGestion.html') TunaAdmin.initProductsManagePage();
  if (page === 'MiembroNuevo.html') TunaAdmin.initMemberCreatePage();
  if (page === 'MiembrosGestion.html') TunaAdmin.initMembersManagePage();
  if (page === 'CertamenNuevo.html') TunaAdmin.initContestCreatePage();
  if (page === 'CertamenesGestion.html') TunaAdmin.initContestsManagePage();
  if (page === 'Portada.html') TunaAdmin.renderHomeEditor();
});
