/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Módulo Área de Cliente (cliente.js) — Conectado a PHP MVC y MySQL
 */

const TunaCliente = {
  EDITABLE_ORDER_STATUSES: ['Pendiente', 'En preparación'],
  ORDER_STEPS: ['Recibido', 'En preparación', 'Enviado', 'Entregado'],
  ORDER_STEP_BY_STATUS: { Pendiente: 0, 'En preparación': 1, Enviado: 2, Entregado: 3 },

  getOwnContract(user) {
    const contract = TunaDB.contracts.getById(TunaApp.format.queryId());
    return contract && Number(contract.userId) === Number(user.id) ? contract : null;
  },

  getOwnOrder(user) {
    const order = TunaDB.orders.getById(TunaApp.format.queryId());
    return order && Number(order.userId) === Number(user.id) ? order : null;
  },

  renderEmptyCard(card, title, text, href, cta) {
    card.innerHTML = `
      <h2 class="client-card-title">${title}</h2>
      <p class="client-card-text">${text}</p>
      <a href="${href}" class="btn btn-outline client-card-link">${cta}</a>
    `;
  },

  renderNextEvent(card, user) {
    const f = TunaApp.format;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const contracts = TunaDB.contracts.getByUser(user.id)
      .filter((c) => c.status !== 'Rechazado' && !Number.isNaN(f.parseDay(c.date).getTime()))
      .sort((a, b) => a.date.localeCompare(b.date));
    const upcoming = contracts.filter((c) => c.status !== 'Realizado' && f.parseDay(c.date) >= today);
    const contract = upcoming[0] || contracts[contracts.length - 1];

    if (!contract) {
      this.renderEmptyCard(card, 'Próxima actuación', 'Todavía no tienes ninguna actuación contratada.', '../visitante/Contratacion.html', 'Contratar a la tuna');
      return;
    }

    const isUpcoming = contract === upcoming[0];
    const days = Math.round((f.parseDay(contract.date) - today) / 86400000);
    const countdown = days === 0 ? '<strong>¡Es hoy!</strong>'
      : days === 1 ? '<strong>Mañana</strong>'
      : `<span>Faltan</span><strong>${days}</strong><span>días</span>`;

    card.innerHTML = `
      <div class="client-card-head">
        <h2 class="client-card-title">${isUpcoming ? 'Próxima actuación' : 'Última actuación'}</h2>
        ${f.contractBadge(contract.status)}
      </div>
      <div class="client-event">
        ${isUpcoming ? `<div class="client-countdown">${countdown}</div>` : ''}
        <div class="client-event-info">
          <h3>${f.esc(contract.service)}</h3>
          <p>${f.esc(f.longDate(contract.date))}${contract.time ? ` · ${f.esc(contract.time)} h` : ''}</p>
          <p>${f.esc(contract.location)}</p>
        </div>
      </div>
      <a href="ContratoDetalle.html?id=${encodeURIComponent(contract.id)}" class="btn btn-outline client-card-link">Ver contrato</a>
    `;
  },

  renderLastOrder(card, user) {
    const f = TunaApp.format;
    const order = TunaDB.orders.getByUser(user.id)[0];

    if (!order) {
      this.renderEmptyCard(card, 'Tu último pedido', 'Todavía no has hecho ningún pedido.', '../visitante/Tienda.html', 'Ir a la tienda');
      return;
    }

    const step = this.ORDER_STEP_BY_STATUS[order.status];
    const tracking = step === undefined
      ? `<p class="client-card-text">Estado actual: ${f.orderBadge(order.status)}</p>`
      : `<ol class="order-tracker">${this.ORDER_STEPS.map((label, i) => `
          <li class="${i < step ? 'is-done' : ''}${i === step ? 'is-current' : ''}"${i === step ? ' aria-current="step"' : ''}>${label}</li>
        `).join('')}</ol>`;
    const items = (order.items || []).map((item) => f.esc(item.name)).join(', ');

    card.innerHTML = `
      <div class="client-card-head">
        <h2 class="client-card-title">Tu último pedido</h2>
        <strong class="client-order-total">${f.money(order.total)}</strong>
      </div>
      <p class="client-card-text">${f.esc(order.id)} · ${f.esc(f.longDate(order.date))}</p>
      ${tracking}
      ${items ? `<p class="client-card-text">${items}</p>` : ''}
      <a href="PedidoDetalle.html?id=${encodeURIComponent(order.id)}" class="btn btn-outline client-card-link">Ver pedido</a>
    `;
  },

  renderContractsList(tbody, user) {
    const f = TunaApp.format;
    const contracts = TunaDB.contracts.getByUser(user.id);
    f.setCount('client-contracts-count', contracts.length, 'contrato', 'contratos');
    tbody.innerHTML = contracts.map((c) => `
      <tr>
        <td><strong>${f.esc(c.id)}</strong></td>
        <td>${f.esc(c.service)}</td>
        <td>${f.esc(f.date(c.date))}</td>
        <td>${f.contractBadge(c.status)}</td>
        <td><a href="ContratoDetalle.html?id=${encodeURIComponent(c.id)}">Ver detalle</a></td>
      </tr>
    `).join('') || f.emptyRow(5, 'Todavía no has solicitado ninguna actuación.');
  },

  renderOrdersList(tbody, user) {
    const f = TunaApp.format;
    const orders = TunaDB.orders.getByUser(user.id);
    f.setCount('client-orders-count', orders.length, 'pedido', 'pedidos');
    tbody.innerHTML = orders.map((o) => `
      <tr>
        <td><strong>${f.esc(o.id)}</strong></td>
        <td>${f.esc(f.date(o.date))}</td>
        <td>${f.money(o.total)}</td>
        <td>${f.orderBadge(o.status)}</td>
        <td><a href="PedidoDetalle.html?id=${encodeURIComponent(o.id)}">Ver detalle</a></td>
      </tr>
    `).join('') || f.emptyRow(5, 'Todavía no has hecho ningún pedido.');
  },

  renderContractDetail(user) {
    const f = TunaApp.format;
    const contract = this.getOwnContract(user);
    if (!contract) {
      f.notFound('Contrato no encontrado', 'Este contrato no existe o no pertenece a tu cuenta.', 'Contratos.html', 'Volver al historial');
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
    const st = document.querySelector('[data-field="status"]');
    if (st) st.innerHTML = f.contractBadge(contract.status);
    document.getElementById('contract-download').href = TunaDB.apiUrl('contract', 'downloadPdf', { id: contract.id });
  },

  renderOrderDetail(user) {
    const f = TunaApp.format;
    const order = this.getOwnOrder(user);
    if (!order) {
      f.notFound('Pedido no encontrado', 'Este pedido no existe o no pertenece a tu cuenta.', 'Pedidos.html', 'Volver al historial');
      return;
    }
    f.fill({ title: `Pedido ${order.id}`, date: f.date(order.date), address: order.address });
    const st = document.querySelector('[data-field="status"]');
    if (st) st.innerHTML = f.orderBadge(order.status);
    document.getElementById('detail-items').innerHTML = f.orderItemRows(order);

    if (order.payment || order.invoice) {
      const inv = order.invoice || {};
      const pdfUrl = TunaDB.apiUrl('order', 'downloadInvoicePdf', { id: order.id });
      const extraBox = document.createElement('div');
      extraBox.className = 'client-card-text';
      extraBox.style.marginTop = '12px';
      extraBox.innerHTML = `
        <strong>Pago:</strong> ${f.esc(order.payment?.method || order.paymentMethod || 'Tarjeta')} (${f.esc(order.payment?.reference || '-')})<br>
        <strong>Factura:</strong> ${f.esc(inv.invoiceNumber || '-')} · <strong>DNI/NIF:</strong> ${f.esc(inv.clientDni || 'No facilitado')}<br>
        <strong>Dirección fiscal:</strong> ${f.esc(inv.fiscalAddress || order.address || '-')}<br>
        <strong>Base imponible:</strong> ${f.money(inv.taxBase || 0)} + <strong>IVA (${f.esc(String(inv.vatRate || 21))}%):</strong> ${f.money(inv.vatAmount || 0)}<br>
        <span style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn btn-outline" style="display:inline-flex" href="${pdfUrl}">Descargar Factura (PDF)</a>
          <button class="btn btn-outline" type="button" data-email-invoice="${f.esc(order.id)}">Enviar factura por correo</button>
        </span>
      `;
      document.getElementById('detail-items').closest('table')?.insertAdjacentElement('afterend', extraBox);
      TunaDB.orders.bindEmailInvoiceButton(extraBox.querySelector('[data-email-invoice]'));
    }

    const query = `?id=${encodeURIComponent(order.id)}`;
    const setAction = (page, allowed) => {
      const link = document.querySelector(`main a[href="${page}"]`);
      if (!link) return;
      link.href = page + query;
      link.parentElement.style.display = allowed ? '' : 'none';
    };
    setAction('PedidoEditar.html', this.EDITABLE_ORDER_STATUSES.includes(order.status));
    setAction('PedidoDevolucion.html', order.status === 'Entregado');
  },

  linkOrderDetail(order) {
    const detailUrl = `PedidoDetalle.html?id=${encodeURIComponent(order.id)}`;
    document.querySelectorAll('a[href="PedidoDetalle.html"]').forEach((link) => {
      link.href = detailUrl;
      if (link.hasAttribute('onclick')) {
        link.setAttribute('onclick', `TunaApp.goBack('${detailUrl}')`);
      }
    });
  },

  blockOrderForm(title, order, message) {
    TunaApp.format.notFound(title, message, `PedidoDetalle.html?id=${encodeURIComponent(order.id)}`, 'Volver al pedido');
  },

  renderOrderEdit(user) {
    const f = TunaApp.format;
    const order = this.getOwnOrder(user);
    if (!order) {
      f.notFound('Pedido no encontrado', 'Este pedido no existe o no pertenece a tu cuenta.', 'Pedidos.html', 'Volver al historial');
      return;
    }
    this.linkOrderDetail(order);
    if (!this.EDITABLE_ORDER_STATUSES.includes(order.status)) {
      this.blockOrderForm('Editar datos del pedido', order, `El pedido está «${order.status}» y ya no se puede editar.`);
      return;
    }

    const detailUrl = `PedidoDetalle.html?id=${encodeURIComponent(order.id)}`;
    f.fill({ title: `Pedido ${order.id}` });

    const parts = /^(.*),\s*(\d{5})\s+(.+)$/.exec(order.address || '');
    const field = (id) => document.getElementById(id);
    field('edit-name').value = order.envio_destinatario || `${user.nombre} ${user.apellidos || ''}`.trim();
    field('edit-address').value = order.envio_direccion || (parts ? parts[1] : order.address || '');
    field('edit-postcode').value = order.envio_cp || (parts ? parts[2] : '');
    field('edit-city').value = order.envio_ciudad || (parts ? parts[3] : '');
    field('edit-phone').value = order.envio_telefono || user.telefono || '';

    field('edit-save').addEventListener('click', async () => {
      if (window.TunaValidator) TunaValidator.clearAllErrors(document);
      let ok = true;
      if (field('edit-address').value.trim().length < 5) {
        if (window.TunaValidator) TunaValidator.setFieldError(field('edit-address'), 'Indica calle, número y piso (mínimo 5 caracteres).');
        ok = false;
      }
      if (window.TunaValidator && !TunaValidator.validatePostalCode(field('edit-postcode'))) ok = false;
      if (field('edit-city').value.trim().length < 2) {
        if (window.TunaValidator) TunaValidator.setFieldError(field('edit-city'), 'Indica el municipio o ciudad.');
        ok = false;
      }
      if (!ok) return;

      const res = await TunaDB.orders.updateAddressAsync({
        id: order.id,
        destinatario: field('edit-name').value.trim(),
        direccion: field('edit-address').value.trim(),
        cp: field('edit-postcode').value.trim(),
        ciudad: field('edit-city').value.trim()
      });
      if (!res.success) {
        TunaApp.showToast(res.error || 'No se pudo actualizar la dirección.', 'error');
        return;
      }
      TunaApp.showToast('Dirección actualizada en MySQL', 'success');
      setTimeout(() => { window.location.href = detailUrl; }, 550);
    });
  },

  renderOrderReturn(user) {
    const f = TunaApp.format;
    const order = this.getOwnOrder(user);
    if (!order) {
      f.notFound('Pedido no encontrado', 'Este pedido no existe o no pertenece a tu cuenta.', 'Pedidos.html', 'Volver al historial');
      return;
    }
    this.linkOrderDetail(order);
    if (order.status !== 'Entregado') {
      this.blockOrderForm('Tramitar devolución', order, `El pedido está «${order.status}»: solo se pueden devolver pedidos entregados.`);
      return;
    }

    const detailUrl = `PedidoDetalle.html?id=${encodeURIComponent(order.id)}`;
    f.fill({ title: `Pedido ${order.id}` });
    document.getElementById('return-items').innerHTML = (order.items || []).map((item, i) => `
      <label class="return-item"><input type="checkbox" value="${i}"> ${f.esc(item.name)} × ${f.esc(item.qty)}</label>
    `).join('');

    document.getElementById('return-submit').addEventListener('click', async () => {
      const selected = [...document.querySelectorAll('#return-items input:checked')].map((box) => order.items[Number(box.value)].name);
      const reason = document.getElementById('return-reason').value;
      if (selected.length === 0 || !reason) {
        TunaApp.showToast('Selecciona al menos un producto y el motivo de la devolución.', 'error');
        return;
      }
      const res = await TunaDB.orders.requestReturnAsync({
        id: order.id,
        reason,
        comments: document.getElementById('return-comments').value.trim(),
        items: selected
      });
      if (!res.success) {
        TunaApp.showToast(res.error || 'Error al registrar la devolución.', 'error');
        return;
      }
      TunaApp.showToast('Devolución registrada en MySQL', 'success');
      setTimeout(() => { window.location.href = detailUrl; }, 550);
    });
  }
};

document.addEventListener('DOMContentLoaded', () => {
  const user = TunaDB.auth.getCurrentUser();
  if (!user) return;

  const el = (id) => document.getElementById(id);
  const page = window.location.pathname.split('/').pop();

  if (el('client-next-event')) {
    el('client-greeting').textContent = `Hola, ${user.nombre}`;
    TunaCliente.renderNextEvent(el('client-next-event'), user);
    TunaCliente.renderLastOrder(el('client-last-order'), user);
  }
  if (el('client-contracts-tbody')) TunaCliente.renderContractsList(el('client-contracts-tbody'), user);
  if (el('client-orders-tbody')) TunaCliente.renderOrdersList(el('client-orders-tbody'), user);
  if (page === 'ContratoDetalle.html') TunaCliente.renderContractDetail(user);
  if (page === 'PedidoDetalle.html') TunaCliente.renderOrderDetail(user);
  if (page === 'PedidoEditar.html') TunaCliente.renderOrderEdit(user);
  if (page === 'PedidoDevolucion.html') TunaCliente.renderOrderReturn(user);
});
