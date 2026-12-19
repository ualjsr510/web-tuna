/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Módulo Cesta de la Compra y Checkout Multi-Tabla (cart.js)
 */

localStorage.removeItem('tuna_checkout_payment_details');

if (!localStorage.getItem('tuna_cart_initialized_empty_v1')) {
  localStorage.setItem('tuna_cart', JSON.stringify([]));
  localStorage.setItem('tuna_cart_initialized_empty_v1', 'true');
}

const TunaCart = {
  MAX_QTY: 10,

  _fmtMoney(val) {
    const n = Number(val || 0);
    return window.TunaApp?.format?.money ? TunaApp.format.money(n) : (n.toFixed(2).replace('.', ',') + ' €');
  },

  _fmtDate(raw) {
    const str = String(raw || '').trim();
    if (!str) return '';
    const parts = str.split(' ');
    const dPart = window.TunaApp?.format?.date ? TunaApp.format.date(parts[0]) : parts[0];
    return parts[1] ? `${dPart} · ${parts[1]} h` : dPart;
  },

  _isPhysicalItem(item) {
    if (!item || item.type === 'contract') return false;
    const sz = String(item.size || '').toLowerCase();
    return !sz.includes('digital') && !sz.includes('flac');
  },

  _optionMaxStock(productCode, sizeName, fallbackMax) {
    const prod = TunaDB.state.connectedMysql ? TunaDB.products.getById(productCode) : null;
    if (prod && Array.isArray(prod.opciones_detalle) && prod.opciones_detalle.length > 0) {
      const opt = prod.opciones_detalle.find((o) => o.nombre === sizeName) || prod.opciones_detalle[0];
      if (opt && opt.stock !== null) {
        return Math.max(0, Math.min(this.MAX_QTY, Number(opt.stock) || 0));
      }
    }
    return Math.min(this.MAX_QTY, Number(fallbackMax || this.MAX_QTY));
  },

  getCart() {
    const raw = localStorage.getItem('tuna_cart');
    if (!raw) return [];
    let cart;
    try { cart = JSON.parse(raw) || []; } catch (_) { return []; }
    if (!Array.isArray(cart)) return [];
    return cart.map((item) => {
      if (item.type === 'contract') return { ...item, qty: 1, price: Number(item.price) };
      const product = TunaDB.state.connectedMysql ? TunaDB.products.getById(item.id) : null;
      return product
        ? { ...item, name: product.nombre, price: Number(product.precio), img: product.imagen_url || item.img }
        : { ...item, price: Number(item.price || 0), qty: Number(item.qty || 1) };
    });
  },

  hasPhysicalProducts(cart) {
    return (cart || this.getCart()).some((item) => this._isPhysicalItem(item));
  },

  computeTotals(cart, shippingType = 'standard') {
    const items = cart || this.getCart();
    let subtotal = 0;
    let physicalSubtotal = 0;
    let hasPhys = false;
    items.forEach((it) => {
      const line = Number(it.price || 0) * Number(it.qty || 1);
      subtotal += line;
      if (this._isPhysicalItem(it)) {
        hasPhys = true;
        physicalSubtotal += line;
      }
    });
    const isPickup = shippingType === 'pickup';
    const shipping = (!hasPhys || isPickup || physicalSubtotal > 40) ? 0.00 : 4.50;
    return {
      subtotal: +subtotal.toFixed(2),
      physicalSubtotal: +physicalSubtotal.toFixed(2),
      hasPhysical: hasPhys,
      shipping,
      total: +(subtotal + shipping).toFixed(2)
    };
  },

  saveCart(cart) {
    localStorage.setItem('tuna_cart', JSON.stringify(cart));
    this.updateHeaderBadge();
    this.renderMiniCheckoutSummary();
  },

  addItem(product) {
    const cart = this.getCart();
    if (product.type === 'contract') {
      const idx = cart.findIndex((item) => item.type === 'contract' && item.id === product.id);
      const entry = {
        type: 'contract',
        id: product.id,
        name: product.name,
        price: parseFloat(product.price),
        qty: 1,
        size: product.size || 'Actuación en directo',
        img: product.img || '../assets/img/galeria_ronda_nocturna.jpg',
        contractData: product.contractData || {}
      };
      if (idx >= 0) {
        cart[idx] = entry;
        this.saveCart(cart);
        TunaApp.showToast(`Contratación actualizada en la cesta: «${product.name}»`, 'info');
      } else {
        cart.push(entry);
        this.saveCart(cart);
        TunaApp.showToast(`«${product.name}» añadida a la cesta`, 'success');
      }
      return;
    }

    const size = product.size || 'Estándar';
    const maxCap = this._optionMaxStock(product.id, size, product.maxStock);
    if (maxCap <= 0) {
      TunaApp.showToast(`«${product.name}» (${size}) está agotado en este momento.`, 'error');
      return;
    }

    const existing = cart.find((item) => item.type !== 'contract' && item.id === product.id && item.size === size);
    const wanted = Math.max(1, parseInt(product.qty, 10) || 1);
    if (existing) {
      const total = (existing.qty || 1) + wanted;
      if (total > maxCap) {
        existing.qty = maxCap;
        this.saveCart(cart);
        TunaApp.showToast(`Stock máximo disponible para «${product.name}» (${size}): ${maxCap} uds.`, 'error');
        return;
      }
      existing.qty = total;
    } else {
      if (wanted > maxCap) {
        TunaApp.showToast(`Solo quedan ${maxCap} unidades de «${product.name}» (${size}).`, 'error');
      }
      cart.push({
        id: product.id,
        name: product.name,
        price: parseFloat(product.price),
        qty: Math.min(maxCap, wanted),
        size,
        img: product.img || '../assets/img/logo_corporativo.svg'
      });
    }
    this.saveCart(cart);
    TunaApp.showToast(`«${product.name}» (${size}) añadido a la cesta`, 'success');
  },

  removeItem(index) {
    const cart = this.getCart();
    const removed = cart.splice(index, 1);
    this.saveCart(cart);
    if (removed.length > 0) {
      TunaApp.showToast(`«${removed[0].name}» eliminado de la cesta`, 'info');
    }
    this.renderCartPage();
    this.renderMiniCheckoutSummary();
  },

  updateQty(index, delta) {
    const cart = this.getCart();
    if (cart[index]) {
      if (cart[index].type === 'contract') {
        TunaApp.showToast('Cada contratación corresponde a 1 actuación en la fecha elegida.', 'info');
        return;
      }
      const maxCap = Math.max(1, this._optionMaxStock(cart[index].id, cart[index].size, this.MAX_QTY));
      const next = (cart[index].qty || 1) + delta;
      if (next > maxCap) {
        TunaApp.showToast(`Máximo disponible para esta opción: ${maxCap} unidades.`, 'error');
      }
      cart[index].qty = Math.min(maxCap, Math.max(1, next));
      this.saveCart(cart);
      this.renderCartPage();
      this.renderMiniCheckoutSummary();
    }
  },

  updateHeaderBadge() {
    const cart = this.getCart();
    const count = cart.reduce((acc, it) => acc + (it.qty || 1), 0);
    document.querySelectorAll('.cart-counter-val').forEach((el) => {
      el.textContent = count;
      el.classList.toggle('is-empty', count === 0);
    });
  },

  renderCartPage() {
    const tableBody = document.getElementById('cart-items-body');
    const emptyMsg = document.getElementById('cart-empty-state');
    const cartContent = document.getElementById('cart-content-wrapper');
    const subtotalEl = document.getElementById('cart-subtotal-val');
    const shippingEl = document.getElementById('cart-shipping-val');
    const totalEl = document.getElementById('cart-total-val');
    if (!tableBody) return;

    const cart = this.getCart();
    if (cart.length === 0) {
      if (emptyMsg) emptyMsg.style.display = 'block';
      if (cartContent) cartContent.style.display = 'none';
      return;
    }

    if (emptyMsg) emptyMsg.style.display = 'none';
    if (cartContent) cartContent.style.display = 'flex';

    const esc = TunaApp.format.esc;
    tableBody.innerHTML = '';

    cart.forEach((item, idx) => {
      const isContract = item.type === 'contract';
      const lineTotal = item.price * item.qty;
      const qtyHtml = isContract
        ? `<span class="badge badge-info">1 actuación</span>`
        : `<div class="d-inline-flex items-center border-line rounded-5 bg-card">
            <button class="border-none bg-none p-6-12 cursor-pointer fw-bold" type="button" onclick="TunaCart.updateQty(${idx}, -1)" aria-label="Reducir cantidad de ${esc(item.name)}">−</button>
            <span class="p-4-8 fw-700 min-w-24 text-center">${item.qty}</span>
            <button class="border-none bg-none p-6-12 cursor-pointer fw-bold" type="button" onclick="TunaCart.updateQty(${idx}, 1)" aria-label="Aumentar cantidad de ${esc(item.name)}">+</button>
          </div>`;
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="d-flex items-center gap-14 p-12">
          <div class="tuna-photo-frame w-58 h-58 flex-none rounded-6 border-line">
            <img src="${esc(item.img)}" alt="${esc(item.name)}">
          </div>
          <div>
            <strong class="c-ink fs-14 d-block">${esc(item.name)}</strong>
            <span class="fs-11_5 c-muted">${isContract ? 'Detalle: ' : 'Opción/Talla: '}${esc(item.size)}</span>
          </div>
        </td>
        <td class="fw-600 p-12 ws-nowrap">${this._fmtMoney(item.price)}</td>
        <td class="p-12">${qtyHtml}</td>
        <td class="fw-700 c-accent p-12 ws-nowrap">${this._fmtMoney(lineTotal)}</td>
        <td class="p-12">
          <button class="border-none bg-none c-c92a2a cursor-pointer fs-16 p-6-10" type="button" onclick="TunaCart.removeItem(${idx})" title="Eliminar ${esc(item.name)}" aria-label="Eliminar ${esc(item.name)} de la cesta">✕</button>
        </td>
      `;
      tableBody.appendChild(tr);
    });

    const totals = this.computeTotals(cart, 'standard');
    if (subtotalEl) subtotalEl.textContent = this._fmtMoney(totals.subtotal);
    if (shippingEl) {
      shippingEl.textContent = !totals.hasPhysical
        ? '0,00 € (Sin envío postal)'
        : (totals.shipping === 0 ? 'Gratis (Promoción > 40 €)' : this._fmtMoney(totals.shipping));
    }
    if (totalEl) totalEl.textContent = this._fmtMoney(totals.total);
  },

  renderMiniCheckoutSummary() {
    const container = document.getElementById('checkout-mini-items');
    const subtotalEl = document.getElementById('checkout-subtotal-val');
    const shippingEl = document.getElementById('checkout-shipping-val');
    const totalEl = document.getElementById('checkout-total-val');
    if (!container) return;

    const cart = this.getCart();
    if (cart.length === 0) {
      container.innerHTML = '<p class="texto-pequeno">Cesta vacía</p>';
      if (subtotalEl) subtotalEl.textContent = '0,00 €';
      if (shippingEl) shippingEl.textContent = '0,00 €';
      if (totalEl) totalEl.textContent = '0,00 €';
      return;
    }

    const esc = TunaApp.format.esc;
    container.innerHTML = cart.map((item) => {
      const lineTotal = item.price * item.qty;
      return `
        <div class="d-flex justify-between items-center gap-10 fs-12_5 pb-6 border-b-line-soft">
          <div class="d-flex items-center gap-8 min-w-0">
            <span class="fw-700 c-accent">${item.qty}x</span>
            <span class="ws-nowrap overflow-hidden ellipsis-ellipsis max-w-170 c-ink">${esc(item.name)}</span>
          </div>
          <strong class="c-ink flex-none">${this._fmtMoney(lineTotal)}</strong>
        </div>
      `;
    }).join('');

    const checkedRadio = document.querySelector('input[name="shipping-method"]:checked')?.value;
    const addr = this.getShippingAddress();
    const activeShipType = checkedRadio || addr.shippingType || 'standard';
    const totals = this.computeTotals(cart, activeShipType);
    if (subtotalEl) subtotalEl.textContent = this._fmtMoney(totals.subtotal);
    if (shippingEl) {
      shippingEl.textContent = !totals.hasPhysical
        ? '0,00 € (Sin envío)'
        : (totals.shipping === 0 ? 'Gratis' : this._fmtMoney(totals.shipping));
    }
    if (totalEl) totalEl.textContent = this._fmtMoney(totals.total);
  },

  saveShippingAddress(addr) {
    localStorage.setItem('tuna_checkout_address', typeof addr === 'string' ? addr : JSON.stringify(addr));
  },

  getShippingAddress() {
    const user = TunaDB.auth.getCurrentUser();
    const raw = localStorage.getItem('tuna_checkout_address');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch (_) {}
    }
    return {
      name: user ? `${user.nombre} ${user.apellidos || ''}`.trim() : '',
      email: user?.email || '',
      street: user?.direccion || '',
      city: user?.ciudad || '',
      postalCode: user?.cp || '',
      province: user?.provincia || 'Almería',
      phone: user?.telefono || '',
      shippingType: 'standard',
      notes: ''
    };
  },

  hasCompletedShippingStep(cart) {
    const user = TunaDB.auth.getCurrentUser();
    const addr = this.getShippingAddress();
    const hasIdentity = Boolean((user?.email || addr.email) && addr.name && addr.phone);
    if (!hasIdentity) return false;
    if (!this.hasPhysicalProducts(cart) || addr.shippingType === 'pickup') return true;
    return Boolean(addr.street && addr.postalCode && addr.city);
  },

  savePaymentMethod(method, details = {}) {
    localStorage.setItem('tuna_checkout_payment', method);
    sessionStorage.setItem('tuna_checkout_payment_details', JSON.stringify(details));
  },

  getPaymentMethod() {
    return localStorage.getItem('tuna_checkout_payment') || 'Stripe Checkout (Tarjeta / Apple Pay / Google Pay)';
  },

  getPaymentDetails() {
    try {
      return JSON.parse(sessionStorage.getItem('tuna_checkout_payment_details') || '{}');
    } catch (_) {
      return {};
    }
  },

  normalizePaymentEnum() {
    return 'Tarjeta';
  },

  async startStripeCheckoutAsync() {
    const cart = this.getCart();
    if (cart.length === 0) {
      return { success: false, error: 'Tu cesta está vacía. Añade algún artículo de la tienda primero.' };
    }

    const addr = this.getShippingAddress();
    const user = TunaDB.auth.getCurrentUser();
    const hasPhys = this.hasPhysicalProducts(cart);

    return await TunaDB.orders.createStripeSessionAsync({
      destinatario: addr.name,
      email: user?.email || addr.email || '',
      telefono: addr.phone,
      direccion: addr.street,
      cp: addr.postalCode,
      ciudad: addr.city,
      provincia: addr.province || 'Almería',
      modalidad: (!hasPhys || addr.shippingType === 'pickup') ? 'recogida' : 'domicilio',
      notas: addr.notes || '',
      items: cart,
      privacidad: true
    });
  },

  async confirmStripeReturnAsync(sessionId) {
    const res = await TunaDB.orders.confirmStripeSessionAsync(sessionId);
    if (res.success && res.order) {
      localStorage.setItem('tuna_last_confirmed_order', JSON.stringify(res.order));
      ['tuna_cart', 'tuna_checkout_address', 'tuna_checkout_payment'].forEach((k) => localStorage.removeItem(k));
      sessionStorage.removeItem('tuna_checkout_payment_details');
      this.updateHeaderBadge();
    }
    return res;
  },

  renderReviewPage() {
    const container = document.getElementById('review-items-body');
    const addrEl = document.getElementById('review-address-text');
    const paymentEl = document.getElementById('review-payment-text');
    const subtotalEl = document.getElementById('review-subtotal-val');
    const shippingEl = document.getElementById('review-shipping-val');
    const totalEl = document.getElementById('review-total-val');
    const btnSubmit = document.getElementById('btn-confirm-order');

    const cart = this.getCart();
    if (cart.length === 0) {
      window.location.replace('Cesta.html');
      return;
    }
    if (!this.hasCompletedShippingStep(cart)) {
      window.location.replace('DireccionEnvio.html');
      return;
    }

    const addr = this.getShippingAddress();
    const payment = this.getPaymentMethod();
    const esc = TunaApp.format.esc;
    const hasPhys = this.hasPhysicalProducts(cart);

    if (addrEl) {
      if (!hasPhys) {
        addrEl.innerHTML = `
          <strong>${esc(addr.name || 'Cliente')}</strong><br>
          Servicio / Entrega digital sin envío postal<br>
          <span class="c-muted fs-12">${esc(addr.phone || '')}</span>
        `;
      } else if (addr.shippingType === 'pickup') {
        addrEl.innerHTML = `
          <strong>${esc(addr.name || 'Cliente')}</strong><br>
          Recogida gratuita en Edificio CAE · Universidad de Almería<br>
          04120 La Cañada de San Urbano, Almería<br>
          <span class="c-muted fs-12">${esc(addr.phone || '')}</span>
        `;
      } else {
        addrEl.innerHTML = `
          <strong>${esc(addr.name || 'Cliente')}</strong><br>
          ${esc(addr.street || '')}<br>
          ${esc(addr.postalCode || '')} ${esc(addr.city || '')}, ${esc(addr.province || 'Almería')}<br>
          <span class="c-muted fs-12">${esc(addr.phone || '')}</span>
        `;
      }
    }
    if (paymentEl) paymentEl.textContent = payment;

    if (container) {
      container.innerHTML = cart.map((item) => {
        const lineTotal = item.price * item.qty;
        return `
          <tr class="border-b-line">
            <td class="p-12 d-flex items-center gap-12">
              <img class="w-48 h-48 fit-cover rounded-4 border-line" src="${esc(item.img)}" alt="${esc(item.name)}">
              <div>
                <strong class="c-ink fs-13_5 d-block">${esc(item.name)}</strong>
                <span class="fs-11_5 c-muted">Talla/Opción: ${esc(item.size)}</span>
              </div>
            </td>
            <td class="p-12 fs-13 ws-nowrap">${this._fmtMoney(item.price)}</td>
            <td class="p-12 fw-700 text-center">${item.qty}</td>
            <td class="p-12 fw-700 c-accent text-right ws-nowrap">${this._fmtMoney(lineTotal)}</td>
          </tr>
        `;
      }).join('');

      const totals = this.computeTotals(cart, addr.shippingType);
      if (subtotalEl) subtotalEl.textContent = this._fmtMoney(totals.subtotal);
      if (shippingEl) {
        shippingEl.textContent = !totals.hasPhysical
          ? '0,00 € (Sin envío)'
          : (totals.shipping === 0 ? 'Gratis' : this._fmtMoney(totals.shipping));
      }
      if (totalEl) totalEl.textContent = this._fmtMoney(totals.total);
      if (btnSubmit) btnSubmit.textContent = `Pagar (${this._fmtMoney(totals.total)})`;
    }
  },

  async renderReceiptPage() {
    const params = new URLSearchParams(window.location.search);
    const stripeSessionId = params.get('stripe_session_id');
    const bannerEl = document.getElementById('receipt-status-banner');
    const bannerTitle = document.getElementById('receipt-banner-title');
    const bannerDesc = document.getElementById('receipt-banner-desc');
    const cardSection = document.getElementById('receipt-invoice-card');
    const panelOrdersBtn = document.getElementById('receipt-panel-orders-btn');

    if (panelOrdersBtn) {
      panelOrdersBtn.style.display = TunaDB.auth.getCurrentUser() ? '' : 'none';
    }

    let order = null;
    if (stripeSessionId) {
      if (bannerTitle) bannerTitle.textContent = 'Comprobando tu pago con Stripe…';
      if (bannerDesc) bannerDesc.textContent = 'Estamos verificando la confirmación bancaria y generando tu factura oficial.';
      if (cardSection) cardSection.style.opacity = '0.5';

      let res;
      try {
        res = await this.confirmStripeReturnAsync(stripeSessionId);
      } catch (_) {
        res = { success: false, error: 'Error de conexión al verificar el pago con el servidor.' };
      }

      if (cardSection) cardSection.style.opacity = '1';

      if (res.success && res.order) {
        order = res.order;
        if (bannerTitle) bannerTitle.textContent = 'Tu pedido está confirmado';
        if (bannerDesc) bannerDesc.textContent = 'Hemos verificado tu pago y generado tu factura oficial. También te hemos enviado una copia por correo electrónico.';
        if (!res.alreadyConfirmed) {
          const hasContracts = Array.isArray(order.createdContracts) && order.createdContracts.length > 0;
          TunaApp.showToast(
            hasContracts
              ? `Pago confirmado. Pedido ${order.id} y contratación registrados.`
              : `Pago confirmado. Pedido ${order.id} registrado.`,
            'success'
          );
        }
        if (window.history?.replaceState) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } else {
        // NUNCA mostrar otro pedido antiguo si falla la verificación de stripe_session_id
        const errMsg = res.error || 'No se pudo completar el registro del pedido tras el pago.';
        TunaApp.showToast(errMsg, 'error');
        if (bannerEl) {
          bannerEl.className = 'bg-soft border-line rounded-8 p-22-24 d-flex flex-column gap-10';
          bannerEl.style.borderColor = '#a61e22';
        }
        if (bannerTitle) {
          bannerTitle.className = 'm-0 fs-22 c-c92a2a font-serif';
          bannerTitle.textContent = 'No se ha podido confirmar el pedido automáticamente';
        }
        if (bannerDesc) {
          bannerDesc.innerHTML = `${TunaApp.format.esc(errMsg)}<br><br>Referencia de sesión Stripe: <code>${TunaApp.format.esc(stripeSessionId)}</code> · Teléfono de asistencia inmediata de la Tuna: <a class="fw-600 td-underline" href="tel:685995510">685 99 55 10</a>.`;
        }
        if (cardSection) cardSection.hidden = true;
        return;
      }
    } else {
      const raw = localStorage.getItem('tuna_last_confirmed_order');
      if (raw) {
        try { order = JSON.parse(raw); } catch (_) {}
      }
      if (!order && TunaDB.auth.getCurrentUser()) {
        order = TunaDB.orders.getAll()[0] || null;
      }
      if (!order) {
        window.location.replace('Tienda.html');
        return;
      }
      if (bannerTitle) bannerTitle.textContent = 'Tu pedido está confirmado';
      if (bannerDesc) bannerDesc.textContent = 'Aquí tienes tu recibo y factura oficial listos para descargar o imprimir.';
    }

    if (cardSection) cardSection.hidden = false;
    const esc = TunaApp.format.esc;
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };

    const inv = order.invoice || {};
    const pay = order.payment || {};
    const invNumber = inv.invoiceNumber || `FAC-${order.id}`;
    const refText = pay.reference ? ` (Ref. ${pay.reference})` : '';
    const maskText = pay.masked ? ` · ${pay.masked}` : '';
    const vatRate = Number(inv.vatRate || 21);
    const subtotalVal = Number(order.subtotal || order.total || 0);
    const shippingVal = Number(inv.shipping ?? order.shipping ?? 0);
    const totalVal = Number(inv.total ?? order.total ?? (subtotalVal + shippingVal));
    const taxBaseVal = inv.taxBase !== undefined ? Number(inv.taxBase) : +(totalVal / (1 + vatRate / 100)).toFixed(2);
    const vatVal = inv.vatAmount !== undefined ? Number(inv.vatAmount) : +(totalVal - taxBaseVal).toFixed(2);

    set('receipt-invoice-number', invNumber);
    set('receipt-order-id', order.id);
    set('receipt-order-date', this._fmtDate(inv.issuedAt || order.date || ''));
    set('receipt-order-status', order.status || 'En preparación');
    set('receipt-order-taxbase', this._fmtMoney(taxBaseVal));
    set('receipt-order-vatrate', String(vatRate));
    set('receipt-order-vat', this._fmtMoney(vatVal));
    set('receipt-order-subtotal', this._fmtMoney(subtotalVal));
    set('receipt-order-shipping', shippingVal === 0 ? '0,00 € (Gratis)' : this._fmtMoney(shippingVal));
    set('receipt-order-total', this._fmtMoney(totalVal));
    set('receipt-order-address', order.address || '');
    set('receipt-order-payment', `${pay.method || order.paymentMethod || 'Tarjeta'}${maskText}${refText}`);

    const fiscalEl = document.getElementById('receipt-fiscal-info');
    if (fiscalEl) {
      const fiscalAddress = inv.fiscalAddress || order.address || 'No indicada';
      const clientDni = inv.clientDni || 'No facilitado';
      const contactLine = [order.clientEmail, order.clientPhone].filter(Boolean).join(' · ');
      fiscalEl.innerHTML = `
        <strong>Titular:</strong> ${esc(order.clientName || 'Cliente')}<br>
        <strong>DNI / NIF:</strong> ${esc(clientDni)}<br>
        <strong>Dirección fiscal:</strong> ${esc(fiscalAddress)}${contactLine ? `<br><strong>Contacto:</strong> ${esc(contactLine)}` : ''}
      `;
    }

    const pdfLink = document.getElementById('receipt-download-pdf');
    if (pdfLink && window.TunaDB?.apiUrl) {
      pdfLink.href = TunaDB.apiUrl('order', 'downloadInvoicePdf', { id: order.id });
    }
    const mailBtn = document.getElementById('receipt-email-invoice');
    if (mailBtn && window.TunaDB?.orders?.bindEmailInvoiceButton) {
      mailBtn.dataset.emailInvoice = order.id;
      TunaDB.orders.bindEmailInvoiceButton(mailBtn);
    }

    const itemsTbody = document.getElementById('receipt-items-tbody');
    if (itemsTbody && Array.isArray(order.items)) {
      itemsTbody.innerHTML = order.items.map((item) => {
        const qty = Number(item.qty || 1);
        const unit = Number(item.price || 0);
        const lineTotal = unit * qty;
        const lineBase = lineTotal / (1 + vatRate / 100);
        return `
        <tr class="border-b-line">
          <td class="p-10-12 fs-13 fw-600 c-ink">
            ${esc(item.name)}
            <span class="d-block fs-11 c-muted fw-normal">Opción/Talla: ${esc(item.size || 'Estándar')}</span>
          </td>
          <td class="p-10-12 fs-13 text-center">${qty}</td>
          <td class="p-10-12 fs-13 text-right ws-nowrap">${this._fmtMoney(unit)}</td>
          <td class="p-10-12 fs-13 text-right c-muted ws-nowrap">${this._fmtMoney(lineBase)}</td>
          <td class="p-10-12 fs-13 fw-700 c-accent text-right ws-nowrap">
            ${this._fmtMoney(lineTotal)}
          </td>
        </tr>
      `;
      }).join('');
    }
  }
};

window.TunaCart = TunaCart;

window.addEventListener('DOMContentLoaded', () => {
  TunaCart.updateHeaderBadge();
  TunaCart.renderCartPage();
  TunaCart.renderMiniCheckoutSummary();
  if (document.getElementById('review-items-body')) TunaCart.renderReviewPage();
  if (document.getElementById('receipt-order-id')) TunaCart.renderReceiptPage();

  // Paso 2: DireccionEnvio.html
  if (document.getElementById('ship-name')) {
    const cart = TunaCart.getCart();
    if (cart.length === 0) {
      window.location.replace('Cesta.html');
      return;
    }
    const user = TunaDB.auth.getCurrentUser();
    const saved = TunaCart.getShippingAddress();
    if (!user && !saved.email) {
      window.location.replace('AccesoPedido.html');
      return;
    }

    const nameEl   = document.getElementById('ship-name');
    const phoneEl  = document.getElementById('ship-phone');
    const streetEl = document.getElementById('ship-street');
    const postalEl = document.getElementById('ship-postal');
    const cityEl   = document.getElementById('ship-city');
    const provEl   = document.getElementById('ship-province');
    const notesEl  = document.getElementById('ship-notes');

    if (nameEl) nameEl.value = saved.name || (user ? `${user.nombre} ${user.apellidos || ''}`.trim() : '');
    const rawPhone = saved.phone || user?.telefono || '';
    if (phoneEl && rawPhone) {
      const grpSel = phoneEl.closest('.phone-input-group')?.querySelector('.phone-prefix-select');
      if (grpSel) {
        const matchOpt = [...grpSel.options].find((o) => rawPhone.startsWith(o.value));
        if (matchOpt) {
          grpSel.value = matchOpt.value;
          phoneEl.value = rawPhone.slice(matchOpt.value.length).trim();
        } else {
          phoneEl.value = rawPhone;
        }
      } else {
        phoneEl.value = rawPhone;
      }
    }
    if (streetEl) streetEl.value = saved.street || user?.direccion || '';
    if (postalEl) postalEl.value = saved.postalCode || user?.cp || '';
    if (cityEl) cityEl.value = saved.city || user?.ciudad || '';
    if (provEl) provEl.value = saved.province || user?.provincia || 'Almería';
    if (notesEl) notesEl.value = saved.notes || '';

    const hasPhys = TunaCart.hasPhysicalProducts(cart);
    const physFields = document.getElementById('shipping-physical-fields');
    const methodBlock = document.getElementById('shipping-method-block');
    const noPhysNotice = document.getElementById('shipping-no-physical-notice');
    const radios = document.querySelectorAll('input[name="shipping-method"]');

    const syncShippingModeUI = () => {
      if (!hasPhys) {
        if (physFields) physFields.hidden = true;
        if (methodBlock) methodBlock.hidden = true;
        if (noPhysNotice) noPhysNotice.hidden = false;
        [streetEl, postalEl, cityEl, provEl].forEach((el) => { if (el) el.required = false; });
        TunaCart.renderMiniCheckoutSummary();
        return;
      }
      if (noPhysNotice) noPhysNotice.hidden = true;
      if (methodBlock) methodBlock.hidden = false;
      const selected = document.querySelector('input[name="shipping-method"]:checked')?.value || 'standard';
      const isPickup = selected === 'pickup';
      if (physFields) physFields.hidden = isPickup;
      [streetEl, postalEl, cityEl, provEl].forEach((el) => {
        if (el) {
          el.required = !isPickup;
          if (isPickup && window.TunaValidator) TunaValidator.clearFieldError(el);
        }
      });
      radios.forEach((r) => {
        const card = r.closest('label');
        if (!card) return;
        const active = r.checked;
        card.classList.toggle('border-gold', active);
        card.classList.toggle('bg-gold-8', active);
        card.classList.toggle('border-line', !active);
        card.classList.toggle('bg-card', !active);
      });
      TunaCart.renderMiniCheckoutSummary();
    };

    const initialType = !hasPhys ? 'pickup' : (saved.shippingType === 'pickup' ? 'pickup' : 'standard');
    radios.forEach((r) => {
      r.checked = (r.value === initialType);
      r.addEventListener('change', syncShippingModeUI);
    });
    syncShippingModeUI();

    window.handleShippingSubmit = function (event) {
      if (event) event.preventDefault();
      if (window.TunaValidator) TunaValidator.clearAllErrors(document);

      const shipType = !hasPhys ? 'pickup' : (document.querySelector('input[name="shipping-method"]:checked')?.value || 'standard');

      let ok = true;
      if (window.TunaValidator) {
        if (!TunaValidator.validatePersonName(nameEl, 'El nombre del destinatario', 3, 120)) ok = false;
        if (!TunaValidator.validatePhone(phoneEl, true)) ok = false;
        if (hasPhys && shipType !== 'pickup') {
          const stTrim = streetEl.value.trim();
          if (stTrim.length < 5) {
            TunaValidator.setFieldError(streetEl, 'Indica calle, número y piso para garantizar la entrega (mínimo 5 caracteres).');
            ok = false;
          } else if (stTrim.length > 200) {
            TunaValidator.setFieldError(streetEl, 'La dirección de envío no puede superar los 200 caracteres.');
            ok = false;
          }
          if (!TunaValidator.validatePostalCode(postalEl, provEl)) ok = false;
          if (cityEl.value.trim().length < 2 || cityEl.value.trim().length > 100) {
            TunaValidator.setFieldError(cityEl, 'Indica el municipio o ciudad de entrega.');
            ok = false;
          }
        }
        if (notesEl && notesEl.value.trim().length > 500) {
          TunaValidator.setFieldError(notesEl, 'Las notas de entrega no pueden superar los 500 caracteres.');
          ok = false;
        }
      }
      if (!ok) {
        document.querySelector('.input-invalid')?.focus();
        return;
      }

      const fullPhone = window.TunaValidator ? TunaValidator.getPhoneValue(phoneEl) : phoneEl.value.trim();
      TunaCart.saveShippingAddress({
        email: user?.email || saved.email || '',
        name: nameEl.value.trim(),
        phone: fullPhone,
        street: (hasPhys && shipType !== 'pickup') ? streetEl.value.trim() : '',
        postalCode: (hasPhys && shipType !== 'pickup') ? postalEl.value.trim() : '',
        city: (hasPhys && shipType !== 'pickup') ? cityEl.value.trim() : '',
        province: (hasPhys && shipType !== 'pickup') ? (provEl?.value.trim() || 'Almería') : 'Almería',
        shippingType: shipType,
        notes: notesEl?.value.trim() || ''
      });
      window.location.href = 'MetodoPago.html';
    };
  }

  // Paso 3: MetodoPago.html (Stripe Checkout)
  const stripeForm = document.getElementById('stripe-checkout-form');
  if (stripeForm) {
    const cart = TunaCart.getCart();
    if (cart.length === 0) {
      window.location.replace('Cesta.html');
      return;
    }
    if (!TunaCart.hasCompletedShippingStep(cart)) {
      window.location.replace('DireccionEnvio.html');
      return;
    }

    const addr = TunaCart.getShippingAddress();
    const hasPhys = TunaCart.hasPhysicalProducts(cart);
    const nameEl = document.getElementById('payment-dest-name');
    const addrEl = document.getElementById('payment-dest-address');
    if (nameEl) nameEl.textContent = addr.name || '';
    if (addrEl) {
      addrEl.textContent = !hasPhys
        ? 'Servicio / Entrega sin envío postal'
        : (addr.shippingType === 'pickup'
          ? 'Recogida gratuita en Edificio CAE · Universidad de Almería'
          : `${addr.street}, ${addr.postalCode} ${addr.city}`);
    }

    const notice = document.getElementById('stripe-config-notice');
    if (notice) {
      notice.hidden = Boolean(TunaDB.state.stripeConfigured);
    }

    window.handlePaymentSubmit = function (event) {
      if (event) event.preventDefault();
      const chosen = document.querySelector('input[name="payment_choice"]:checked')?.value || 'Stripe Checkout (Tarjeta / Apple Pay / Google Pay)';
      TunaCart.savePaymentMethod(chosen, { provider: 'stripe' });
      window.location.href = 'ConfirmacionPedido.html';
    };
  }

  // Paso 4: ConfirmacionPedido.html -> Redirección a Stripe Checkout real
  if (document.getElementById('btn-confirm-order')) {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('stripe_cancelled') === '1') {
      TunaApp.showToast('Pago cancelado en Stripe. Tu cesta sigue guardada por si quieres reintentarlo.', 'warning');
      if (window.history?.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    window.processOrderCheckout = async function () {
      const terms = document.getElementById('terms-agree');
      if (terms && !terms.checked) {
        if (window.TunaValidator) {
          TunaValidator.setFieldError(terms.parentElement, 'Debes aceptar las Condiciones Generales y la Política de Privacidad antes de pagar.');
        }
        TunaApp.showToast('Marca la aceptación de condiciones y Política de Privacidad.', 'error');
        return;
      }

      const btn = document.getElementById('btn-confirm-order');
      const prevLabel = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Redirigiendo a la pasarela de pago...';

      try {
        const res = await TunaCart.startStripeCheckoutAsync();
        if (!res || !res.success || !res.checkoutUrl) {
          btn.disabled = false;
          btn.textContent = prevLabel;
          TunaApp.showToast(res?.error || 'No se pudo iniciar la pasarela de pago Stripe.', 'error');
          return;
        }
        window.location.href = res.checkoutUrl;
      } catch (_) {
        btn.disabled = false;
        btn.textContent = prevLabel;
        TunaApp.showToast('Error de red al conectar con la pasarela de pago. Comprueba tu conexión e inténtalo de nuevo.', 'error');
      }
    };
  }
});
