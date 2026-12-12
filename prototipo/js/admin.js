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
            <h2 class="titulo-bloque">Registro de Auditoría de Seguridad (MySQL · tabla <code>auditoria_seguridad</code>)</h2>
            <span class="badge badge-ok">${TunaDB.state.connectedMysql ? 'MySQL Activo' : 'Modo Local'}</span>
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

  // Totales y gráficas de los últimos 12 meses, calculados con los datos de MySQL
  renderStats(contracts, orders) {
    const f = TunaApp.format;
    const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const now = new Date();
    const thisMonth = monthKey(now);
    const months = Array.from({ length: 12 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)));
    // «created» llega como dd/mm/aaaa
    const contractMonth = (c) => String(c.created || '').split('/').reverse().slice(0, 2).join('-');
    const orderMonth = (o) => String(o.date || '').slice(0, 7);
    // Las transferencias pendientes aún no se han cobrado y los pedidos devueltos se han reembolsado
    const paid = orders.filter((o) => !['Pendiente', 'Devuelto'].includes(o.status));
    const sum = (list) => list.reduce((acc, o) => acc + Number(o.total || 0), 0);

    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    set('stat-contracts', contracts.filter((c) => c.status === 'Pendiente').length);
    set('stat-orders', orders.filter((o) => ['Pendiente', 'En preparación'].includes(o.status)).length);
    set('stat-income', f.money(sum(paid.filter((o) => orderMonth(o) === thisMonth))));
    set('stat-clients', TunaDB.users.getAll().filter((u) => u.rol === 'cliente' && String(u.fechaRegistro || '').startsWith(thisMonth)).length);

    const chart = (id, values, label) => {
      const box = document.getElementById(id);
      if (!box) return;
      const max = Math.max(...values, 1);
      box.innerHTML = values.map((v, i) => {
        const [year, month] = months[i].split('-');
        const text = `${month}/${year}: ${label(v)}`;
        return `<div class="grafica-mes" title="${f.esc(text)}" role="img" aria-label="${f.esc(text)}"><div class="grafica-barra"></div><span class="texto-mini">${month}</span></div>`;
      }).join('');
      box.querySelectorAll('.grafica-barra').forEach((bar, i) => { bar.style.setProperty('--valor', values[i] / max); });
    };
    chart('chart-contracts', months.map((m) => contracts.filter((c) => contractMonth(c) === m).length), String);
    chart('chart-sales', months.map((m) => sum(paid.filter((o) => orderMonth(o) === m))), (v) => f.money(v));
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
        <td class="d-flex gap-10 items-center">
          <a href="ContratoDetalle.html?id=${encodeURIComponent(c.id)}">Gestionar</a>
        </td>
      </tr>
    `).join('');
  },

  initContractsPage(tbody) {
    const searchInput = document.querySelector('main input[type="search"]');
    const statusSel = document.querySelector('main select');
    const searchBtn = document.querySelector('main button[type="button"]');
    const filterBar = searchInput?.parentElement;

    if (statusSel) {
      statusSel.innerHTML = `
        <option value="all">Todos los estados</option>
        <option value="Pendiente">Pendiente</option>
        <option value="Confirmado">Confirmado</option>
        <option value="Realizado">Realizado</option>
        <option value="Rechazado">Rechazado</option>
      `;
    }

    let sortSel = null;
    if (filterBar && !document.getElementById('contracts-sort')) {
      filterBar.style.flexWrap = 'wrap';
      filterBar.insertAdjacentHTML('beforeend', `
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="contracts-sort">
          <option value="recent">Más recientes primero</option>
          <option value="date_asc">Fecha evento (próximos)</option>
          <option value="date_desc">Fecha evento (lejanos)</option>
        </select>
        <button type="button" id="contracts-export-json" class="btn btn-outline h-38 p-0-12 fs-12">Exportar JSON</button>
      `);
      sortSel = document.getElementById('contracts-sort');
      document.getElementById('contracts-export-json')?.addEventListener('click', () => {
        this.exportJsonFile('contratos_tuna.json', TunaDB.contracts.getAll());
      });
    }

    const applyFilter = async () => {
      const list = await TunaDB.contracts.filterAsync({
        search: searchInput?.value.trim() || '',
        status: statusSel?.value || 'all',
        sortBy: sortSel?.value || 'recent'
      });
      TunaApp.format.setCount('admin-contracts-count', list.length, 'contrato encontrado', 'contratos encontrados');
      tbody.innerHTML = this.contractRows(list) || TunaApp.format.emptyRow(6, 'No hay contratos que coincidan con los criterios.');
    };

    searchBtn?.addEventListener('click', applyFilter);
    searchInput?.addEventListener('input', applyFilter);
    statusSel?.addEventListener('change', applyFilter);
    sortSel?.addEventListener('change', applyFilter);
    applyFilter();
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
      guests: contract.guests,
      notes: contract.notes || 'Sin observaciones',
      price: contract.price
    });
    this.fillClientLink(contract.userId, contract.clientName);

    const select = document.getElementById('detail-status');
    const saveBtn = document.getElementById('detail-status-save');
    if (select && saveBtn) {
      select.value = contract.status;
      saveBtn.addEventListener('click', async () => {
        const res = await TunaDB.contracts.updateStatusAsync(contract.id, select.value);
        if (res.success) {
          TunaApp.showToast(`Contrato ${contract.id} actualizado a «${select.value}» en MySQL`, 'success');
        }
      });

      // Botón adicional para eliminar contrato
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-outline btn-peligro';
      delBtn.textContent = 'Eliminar contrato';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`¿Seguro que deseas eliminar permanentemente el contrato ${contract.id} de MySQL?`)) return;
        const res = await TunaDB.contracts.deleteAsync(contract.id);
        if (res.success) {
          TunaApp.showToast(`Contrato ${contract.id} eliminado`, 'info');
          setTimeout(() => { window.location.href = 'Contratos.html'; }, 450);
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
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="orders-method-filter">
          <option value="all">Todos los pagos</option>
          <option value="Tarjeta">Tarjeta</option>
          <option value="Bizum">Bizum</option>
          <option value="Transferencia">Transferencia</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="orders-sort-filter">
          <option value="recent">Más recientes</option>
          <option value="total_desc">Mayor importe</option>
          <option value="total_asc">Menor importe</option>
          <option value="oldest">Más antiguos</option>
        </select>
        <a href="${TunaDB.apiUrl('order', 'exportXml')}" class="btn btn-outline h-38 p-0-12 fs-12 d-inline-flex items-center">Exportar XML</a>
      `);
      methodSel = document.getElementById('orders-method-filter');
      sortSel = document.getElementById('orders-sort-filter');
    }

    const applyFilter = async () => {
      const list = await TunaDB.orders.filterAsync({
        search: searchInput?.value.trim() || '',
        status: statusSel?.value || 'all',
        method: methodSel?.value || 'all',
        sortBy: sortSel?.value || 'recent'
      });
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
          <strong class="d-block c-accent mb-4">Tabla MySQL <code>pagos</code></strong>
          Método: <strong>${f.esc(pay.method || order.paymentMethod || 'Tarjeta')}</strong> (${f.esc(pay.masked || '-')})<br>
          Referencia pasarela: <code>${f.esc(pay.reference || '-')}</code> · Estado: <strong>${f.esc(pay.status || 'Completado')}</strong>
        </div>
        <div>
          <strong class="d-block c-accent mb-4">Tabla MySQL <code>facturas</code></strong>
          Nº Factura: <code>${f.esc(inv.invoiceNumber || '-')}</code><br>
          Base imponible: ${f.money(inv.taxBase || 0)} + IVA (21%): ${f.money(inv.vatAmount || 0)}
        </div>
      `;
      document.getElementById('detail-items').closest('table')?.insertAdjacentElement('afterend', box);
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
          TunaApp.showToast(`Pedido ${order.id} actualizado a «${select.value}» en MySQL`, 'success');
        }
      });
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
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="clients-sort">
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
      if (Number.isNaN(pVal) || pVal <= 0) {
        if (window.TunaValidator) TunaValidator.setFieldError(precioEl, 'Introduce un precio superior a 0,00 € (ej. 25.00).');
        ok = false;
      }
      const sVal = parseInt(stockEl.value, 10);
      if (Number.isNaN(sVal) || sVal < 0) {
        if (window.TunaValidator) TunaValidator.setFieldError(stockEl, 'El stock debe ser un número entero mayor o igual a 0.');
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
      TunaApp.showToast(`Producto «${res.product.nombre}» dado de alta en MySQL`, 'success');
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
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="prod-cat-filter">
          <option value="all">Todas las categorías</option>
          <option value="indumentaria">Indumentaria</option>
          <option value="musica">Música</option>
          <option value="instrumentos">Instrumentos</option>
          <option value="recuerdos">Recuerdos</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="prod-stock-filter">
          <option value="">Cualquier stock</option>
          <option value="in_stock">Con stock (> 0)</option>
          <option value="low_stock">Stock bajo (1-5)</option>
          <option value="out_of_stock">Agotados (0)</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="prod-sort-filter">
          <option value="orden">Orden catálogo</option>
          <option value="name_asc">Nombre (A-Z)</option>
          <option value="price_asc">Precio (menor a mayor)</option>
          <option value="price_desc">Precio (mayor a menor)</option>
          <option value="stock_asc">Stock (menor a mayor)</option>
        </select>
        <a href="${TunaDB.apiUrl('product', 'exportXml')}" class="btn btn-outline h-38 p-0-12 fs-12 d-inline-flex items-center">Exportar XML</a>
      `);
    }

    const detailInputs = detailSection.querySelectorAll('input');
    const [editName, editPrice, editStock, editImage] = detailInputs;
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
      editDesc.value = prod.descripcion || '';
      if (editImage) editImage.value = '';
      if (confirmBox) confirmBox.style.display = 'none';
    };

    const loadTable = async () => {
      const list = await TunaDB.products.filterAsync({
        search: searchInput?.value.trim() || '',
        category: document.getElementById('prod-cat-filter')?.value || 'all',
        stockStatus: document.getElementById('prod-stock-filter')?.value || '',
        sortBy: document.getElementById('prod-sort-filter')?.value || 'orden'
      });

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

      if (countP) countP.textContent = `Mostrando ${list.length} ${list.length === 1 ? 'producto' : 'productos'} en MySQL`;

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
      if (Number.isNaN(pVal) || pVal <= 0) {
        if (window.TunaValidator) TunaValidator.setFieldError(editPrice, 'El precio debe ser mayor que 0,00 €.');
        ok = false;
      }
      const sVal = parseInt(editStock.value, 10);
      if (Number.isNaN(sVal) || sVal < 0) {
        if (window.TunaValidator) TunaValidator.setFieldError(editStock, 'El stock no puede ser negativo.');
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
        categoria: selectedProduct.categoria
      });
      if (res.success) {
        if (res.product) selectProduct(res.product);
        TunaApp.showToast(`Producto «${editName.value.trim()}» actualizado en MySQL`, 'success');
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
        TunaApp.showToast(`Producto «${deletedName}» eliminado de MySQL`, 'info');
        loadTable();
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
      TunaApp.showToast(`Miembro «${res.member.nombre}» registrado en MySQL`, 'success');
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
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="mem-instr-filter">
          <option value="all">Todos los instrumentos</option>
          <option value="Guitarra">Guitarra</option>
          <option value="Bandurria">Bandurria</option>
          <option value="Laúd">Laúd</option>
          <option value="Pandero">Pandero</option>
          <option value="Acordeón">Acordeón</option>
          <option value="Voz">Voz</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="mem-sort-filter">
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

      if (countP) countP.textContent = `Mostrando ${list.length} ${list.length === 1 ? 'miembro' : 'miembros'} activos en MySQL`;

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
      TunaApp.showToast(`Miembro «${editName.value.trim()}» actualizado en MySQL`, 'success');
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
        TunaApp.showToast(`Miembro «${name}» dado de baja en MySQL`, 'info');
        loadTable();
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
      TunaApp.showToast(`Certamen «${res.contest.nombre}» guardado en MySQL`, 'success');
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
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="cert-city-filter">
          <option value="all">Todas las sedes</option>
          <option value="Almería">Almería</option>
          <option value="Granada">Granada</option>
          <option value="Murcia">Murcia</option>
          <option value="Madrid">Madrid</option>
        </select>
        <select class="h-38 border-line p-0-10 fs-13 bg-card" id="cert-sort-filter">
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

      if (countP) countP.textContent = `Mostrando ${list.length} ${list.length === 1 ? 'certamen' : 'certámenes'} en MySQL`;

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
      TunaApp.showToast(`Certamen «${editName.value.trim()}» actualizado en MySQL`, 'success');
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
        TunaApp.showToast(`Certamen «${name}» eliminado de MySQL`, 'info');
        loadTable();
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
  if (el('admin-last-contracts')) TunaAdmin.renderDashboard();
  if (el('admin-clients-tbody')) TunaAdmin.initClientsPage(el('admin-clients-tbody'));
  if (el('admin-client-contracts-tbody')) TunaAdmin.renderClientContracts(el('admin-client-contracts-tbody'));
  if (el('admin-client-orders-tbody')) TunaAdmin.renderClientOrders(el('admin-client-orders-tbody'));

  if (page === 'FichaCliente.html') TunaAdmin.renderClientFile();
  if (page === 'ContratoDetalle.html') TunaAdmin.renderContractDetail();
  if (page === 'PedidoDetalle.html') TunaAdmin.renderOrderDetail();

  if (page === 'ProductoNuevo.html') TunaAdmin.initProductCreatePage();
  if (page === 'ProductosGestion.html') TunaAdmin.initProductsManagePage();
  if (page === 'MiembroNuevo.html') TunaAdmin.initMemberCreatePage();
  if (page === 'MiembrosGestion.html') TunaAdmin.initMembersManagePage();
  if (page === 'CertamenNuevo.html') TunaAdmin.initContestCreatePage();
  if (page === 'CertamenesGestion.html') TunaAdmin.initContestsManagePage();
});
