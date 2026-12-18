/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Módulo Cesta de la Compra y Checkout Multi-Tabla en MySQL (cart.js)
 * Registra la venta atómicamente en `pedidos`, `pedido_lineas`, `producto_opciones` (stock), `pagos` y `facturas`.
 */

// Versiones anteriores guardaban aquí el número completo y el CVV de la tarjeta
localStorage.removeItem('tuna_checkout_payment_details');

if (!localStorage.getItem('tuna_cart_initialized_empty_v1')) {
  localStorage.setItem('tuna_cart', JSON.stringify([]));
  localStorage.setItem('tuna_cart_initialized_empty_v1', 'true');
}

const TunaCart = {
  getCart() {
    const raw = localStorage.getItem('tuna_cart');
    if (!raw) return [];
    let cart;
    try { cart = JSON.parse(raw) || []; } catch (_) { return []; }
    // El precio que vale es el de la base de datos, que es el que cobra el servidor
    return cart.map((item) => {
      if (item.type === 'contract') return { ...item, qty: 1, price: Number(item.price) };
      const product = TunaDB.state.connectedMysql ? TunaDB.products.getById(item.id) : null;
      return product ? { ...item, name: product.nombre, price: Number(product.precio), img: product.imagen_url || item.img } : item;
    });
  },

  hasPhysicalProducts(cart) {
    return (cart || this.getCart()).some((item) => item.type !== 'contract');
  },

  saveCart(cart) {
    localStorage.setItem('tuna_cart', JSON.stringify(cart));
    this.updateHeaderBadge();
    this.renderMiniCheckoutSummary();
  },

  // Igual que OrderModel::MAX_QTY_PER_LINE en el servidor
  MAX_QTY: 10,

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

    const existing = cart.find(item => item.type !== 'contract' && item.id === product.id && item.size === product.size);
    const wanted = Math.max(1, parseInt(product.qty, 10) || 1);
    if (existing) {
      const total = (existing.qty || 1) + wanted;
      if (total > this.MAX_QTY) {
        existing.qty = this.MAX_QTY;
        this.saveCart(cart);
        TunaApp.showToast(`Máximo ${this.MAX_QTY} unidades por artículo y talla.`, 'error');
        return;
      }
      existing.qty = total;
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        price: parseFloat(product.price),
        qty: Math.min(this.MAX_QTY, wanted),
        size: product.size || 'Estándar',
        img: product.img || '../assets/img/prod_capa.jpg'
      });
    }
    this.saveCart(cart);
    TunaApp.showToast(`«${product.name}» añadido a la cesta`, 'success');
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
      const next = (cart[index].qty || 1) + delta;
      if (next > this.MAX_QTY) TunaApp.showToast(`Máximo ${this.MAX_QTY} unidades por artículo y talla.`, 'error');
      cart[index].qty = Math.min(this.MAX_QTY, Math.max(1, next));
      this.saveCart(cart);
      this.renderCartPage();
      this.renderMiniCheckoutSummary();
    }
  },

  updateHeaderBadge() {
    const cart = this.getCart();
    const count = cart.reduce((acc, it) => acc + (it.qty || 1), 0);
    document.querySelectorAll('.cart-counter-val').forEach(el => {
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
    let subtotal = 0;

    cart.forEach((item, idx) => {
      const isContract = item.type === 'contract';
      const lineTotal = item.price * item.qty;
      subtotal += lineTotal;
      const qtyHtml = isContract
        ? `<span class="badge badge-info">1 actuación</span>`
        : `<div class="d-inline-flex items-center border-line rounded-5 bg-card">
            <button class="border-none bg-none p-4-10 cursor-pointer fw-bold" type="button" onclick="TunaCart.updateQty(${idx}, -1)">−</button>
            <span class="p-4-8 fw-700 min-w-24 text-center">${item.qty}</span>
            <button class="border-none bg-none p-4-10 cursor-pointer fw-bold" type="button" onclick="TunaCart.updateQty(${idx}, 1)">+</button>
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
        <td class="fw-600 p-12">${item.price.toFixed(2)} €</td>
        <td class="p-12">${qtyHtml}</td>
        <td class="fw-700 c-accent p-12">${lineTotal.toFixed(2)} €</td>
        <td class="p-12">
          <button class="border-none bg-none c-c92a2a cursor-pointer fs-16" type="button" onclick="TunaCart.removeItem(${idx})" title="Eliminar artículo">✕</button>
        </td>
      `;
      tableBody.appendChild(tr);
    });

    const hasPhys = this.hasPhysicalProducts(cart);
    const shipping = (!hasPhys || subtotal > 40) ? 0.00 : 4.50;
    const total = subtotal + shipping;
    if (subtotalEl) subtotalEl.textContent = subtotal.toFixed(2) + ' €';
    if (shippingEl) shippingEl.textContent = !hasPhys ? '0.00 € (Servicio)' : (shipping === 0 ? 'Gratis (Promoción)' : shipping.toFixed(2) + ' €');
    if (totalEl) totalEl.textContent = total.toFixed(2) + ' €';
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
      if (subtotalEl) subtotalEl.textContent = '0.00 €';
      if (totalEl) totalEl.textContent = '0.00 €';
      return;
    }

    const esc = TunaApp.format.esc;
    let subtotal = 0;
    container.innerHTML = cart.map(item => {
      const lineTotal = item.price * item.qty;
      subtotal += lineTotal;
      return `
        <div class="d-flex justify-between items-center gap-10 fs-12_5 pb-6 border-b-line-soft">
          <div class="d-flex items-center gap-8 min-w-0">
            <span class="fw-700 c-accent">${item.qty}x</span>
            <span class="ws-nowrap overflow-hidden ellipsis-ellipsis max-w-170 c-ink">${esc(item.name)}</span>
          </div>
          <strong class="c-ink flex-none">${lineTotal.toFixed(2)} €</strong>
        </div>
      `;
    }).join('');

    const addr = this.getShippingAddress();
    const isPickup = addr.shippingType === 'pickup';
    const hasPhys = this.hasPhysicalProducts(cart);
    const shipping = (!hasPhys || isPickup || subtotal > 40) ? 0.00 : 4.50;
    const total = subtotal + shipping;
    if (subtotalEl) subtotalEl.textContent = subtotal.toFixed(2) + ' €';
    if (shippingEl) shippingEl.textContent = !hasPhys ? '0.00 € (Servicio)' : (shipping === 0 ? 'Gratis' : shipping.toFixed(2) + ' €');
    if (totalEl) totalEl.textContent = total.toFixed(2) + ' €';
  },

  saveShippingAddress(addr) {
    localStorage.setItem('tuna_checkout_address', typeof addr === 'string' ? addr : JSON.stringify(addr));
  },

  getShippingAddress() {
    const user = TunaDB.auth.getCurrentUser();
    const raw = localStorage.getItem('tuna_checkout_address');
    if (raw) {
      try { return JSON.parse(raw); } catch (_) {}
    }
    return {
      name: user ? `${user.nombre} ${user.apellidos || ''}`.trim() : '',
      email: user?.email || '',
      street: user?.direccion || '',
      city: user?.direccion ? (user.ciudad || '') : '',
      postalCode: user?.direccion ? (user.cp || '') : '',
      province: user?.provincia || 'Almería',
      phone: user?.telefono || '',
      shippingType: 'standard',
      notes: ''
    };
  },

  savePaymentMethod(method, details = {}) {
    localStorage.setItem('tuna_checkout_payment', method);
    // Solo datos enmascarados y solo durante esta sesión: nunca el número completo ni el CVV
    sessionStorage.setItem('tuna_checkout_payment_details', JSON.stringify(details));
  },

  getPaymentMethod() {
    return localStorage.getItem('tuna_checkout_payment') || 'Tarjeta de crédito / débito (Visa / Mastercard)';
  },

  getPaymentDetails() {
    try {
      return JSON.parse(sessionStorage.getItem('tuna_checkout_payment_details') || '{}');
    } catch (_) {
      return {};
    }
  },

  normalizePaymentEnum(label) {
    const s = String(label || '').toLowerCase();
    if (s.includes('bizum')) return 'Bizum';
    if (s.includes('transferencia')) return 'Transferencia';
    return 'Tarjeta';
  },

  /**
   * Envía la venta al servidor PHP MVC para anotación transaccional en:
   * `pedidos`, `pedido_lineas`, `producto_opciones`, `pagos`, `facturas` y `auditoria_seguridad`.
   */
  async submitCheckoutOrderAsync() {
    const cart = this.getCart();
    if (cart.length === 0) {
      const last = localStorage.getItem('tuna_last_confirmed_order');
      if (last) {
        try { return { success: true, order: JSON.parse(last) }; } catch (_) {}
      }
      return { success: false, error: 'Tu cesta está vacía. Añade algún artículo de la tienda primero.' };
    }

    const addr = this.getShippingAddress();
    const user = TunaDB.auth.getCurrentUser();
    const metodoPago = this.normalizePaymentEnum(this.getPaymentMethod());
    const paymentDetails = this.getPaymentDetails();

    const res = await TunaDB.orders.checkoutAsync({
      destinatario: addr.name,
      email: user?.email || addr.email || '',
      telefono: addr.phone,
      direccion: addr.street,
      cp: addr.postalCode,
      ciudad: addr.city,
      provincia: addr.province || 'Almería',
      modalidad: addr.shippingType === 'pickup' ? 'recogida' : 'domicilio',
      notas: addr.notes || '',
      metodo_pago: metodoPago,
      paymentDetails,
      items: cart,
      privacidad: true
    });

    if (res.success && res.order) {
      if (Array.isArray(res.bookedDates)) TunaDB.state.bookedDates = res.bookedDates;
      if (Array.isArray(res.contracts)) TunaDB.state.contracts = res.contracts;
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
    const addr = this.getShippingAddress();
    const payment = this.getPaymentMethod();
    const esc = TunaApp.format.esc;

    if (addrEl) {
      addrEl.innerHTML = `
        <strong>${esc(addr.name || 'Cliente')}</strong><br>
        ${esc(addr.shippingType === 'pickup' ? 'Recogida en Edificio CAE · Universidad de Almería' : (addr.street || ''))}<br>
        ${esc(addr.postalCode || '04001')} ${esc(addr.city || 'Almería')}, ${esc(addr.province || 'Almería')}<br>
        <span class="c-muted fs-12">${esc(addr.phone || '')}</span>
      `;
    }
    if (paymentEl) paymentEl.textContent = payment;

    if (container) {
      if (cart.length === 0) {
        container.innerHTML = `<tr><td class="text-center p-20 c-muted" colspan="4">No hay artículos en la cesta</td></tr>`;
      } else {
        let subtotal = 0;
        container.innerHTML = cart.map(item => {
          const lineTotal = item.price * item.qty;
          subtotal += lineTotal;
          return `
            <tr class="border-b-line">
              <td class="p-12 d-flex items-center gap-12">
                <img class="w-48 h-48 fit-cover rounded-4 border-line" src="${esc(item.img)}" alt="${esc(item.name)}">
                <div>
                  <strong class="c-ink fs-13_5 d-block">${esc(item.name)}</strong>
                  <span class="fs-11_5 c-muted">Talla/Opción: ${esc(item.size)}</span>
                </div>
              </td>
              <td class="p-12 fs-13">${item.price.toFixed(2)} €</td>
              <td class="p-12 fw-700 text-center">${item.qty}</td>
              <td class="p-12 fw-700 c-accent text-right">${lineTotal.toFixed(2)} €</td>
            </tr>
          `;
        }).join('');

        const hasPhys = this.hasPhysicalProducts(cart);
        const shipping = (!hasPhys || addr.shippingType === 'pickup' || subtotal > 40) ? 0.00 : 4.50;
        const total = subtotal + shipping;
        if (subtotalEl) subtotalEl.textContent = subtotal.toFixed(2) + ' €';
        if (shippingEl) shippingEl.textContent = !hasPhys ? '0.00 € (Servicio)' : (shipping === 0 ? 'Gratis' : shipping.toFixed(2) + ' €');
        if (totalEl) totalEl.textContent = total.toFixed(2) + ' €';
        if (btnSubmit) btnSubmit.textContent = `Formalizar y Pagar Pedido (${total.toFixed(2)} €)`;
      }
    }
  },

  renderReceiptPage() {
    let order = null;
    const raw = localStorage.getItem('tuna_last_confirmed_order');
    if (raw) {
      try { order = JSON.parse(raw); } catch (_) {}
    }
    if (!order) {
      order = TunaDB.orders.getAll()[0];
    }
    // Sin pedido no hay recibo que enseñar (el del HTML es solo la plantilla)
    if (!order) {
      window.location.replace('Tienda.html');
      return;
    }

    const esc = TunaApp.format.esc;
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };

    const inv = order.invoice || {};
    const pay = order.payment || {};
    const invNumber = inv.invoiceNumber || `FAC-${order.id}`;
    const refText = pay.reference ? ` (Ref. ${pay.reference})` : '';
    const maskText = pay.masked ? ` · ${pay.masked}` : '';
    const vatRate = Number(inv.vatRate || 21);
    const subtotalVal = Number(order.subtotal || order.total || 0);
    const taxBaseVal = inv.taxBase !== undefined ? Number(inv.taxBase) : +(subtotalVal / (1 + vatRate / 100)).toFixed(2);
    const vatVal = inv.vatAmount !== undefined ? Number(inv.vatAmount) : +(subtotalVal - taxBaseVal).toFixed(2);
    const shippingVal = Number(inv.shipping ?? order.shipping ?? 0);
    const totalVal = Number(inv.total ?? order.total ?? 0);

    set('receipt-invoice-number', invNumber);
    set('receipt-order-id', order.id);
    set('receipt-order-date', inv.issuedAt || order.date || '');
    set('receipt-order-status', order.status || 'En preparación');
    set('receipt-order-taxbase', taxBaseVal.toFixed(2) + ' €');
    set('receipt-order-vatrate', String(vatRate));
    set('receipt-order-vat', vatVal.toFixed(2) + ' €');
    set('receipt-order-subtotal', subtotalVal.toFixed(2) + ' €');
    set('receipt-order-shipping', shippingVal === 0 ? '0.00 € (Gratis)' : shippingVal.toFixed(2) + ' €');
    set('receipt-order-total', totalVal.toFixed(2) + ' €');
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
      itemsTbody.innerHTML = order.items.map(item => {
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
          <td class="p-10-12 fs-13 text-right">${unit.toFixed(2)} €</td>
          <td class="p-10-12 fs-13 text-right c-muted">${lineBase.toFixed(2)} €</td>
          <td class="p-10-12 fs-13 fw-700 c-accent text-right">
            ${lineTotal.toFixed(2)} €
          </td>
        </tr>
      `;
      }).join('');
    }
  }
};

// Sobrescribir de forma global los manejadores inline de los pasos 2, 3 y 4 del Checkout para añadir validación estricta y transacción MySQL
window.addEventListener('DOMContentLoaded', () => {
  TunaCart.updateHeaderBadge();
  TunaCart.renderCartPage();
  TunaCart.renderMiniCheckoutSummary();
  if (document.getElementById('review-items-body')) TunaCart.renderReviewPage();
  if (document.getElementById('receipt-order-id')) TunaCart.renderReceiptPage();

  // Paso 2: DireccionEnvio.html
  if (document.getElementById('ship-name')) {
    const saved = TunaCart.getShippingAddress();
    // Sin cuenta ni correo no habría forma de avisar al comprador: se vuelve al paso 1
    if (!TunaDB.auth.getCurrentUser() && !saved.email) {
      window.location.replace('AccesoPedido.html');
      return;
    }
    const fill = (id, v) => { const el = document.getElementById(id); if (el && !el.value) el.value = v || ''; };
    fill('ship-name', saved.name);
    fill('ship-phone', saved.phone);
    fill('ship-street', saved.street);
    fill('ship-postal', saved.postalCode);
    fill('ship-city', saved.city);
    fill('ship-province', saved.province);

    window.handleShippingSubmit = function (event) {
      if (event) event.preventDefault();
      if (window.TunaValidator) TunaValidator.clearAllErrors(document);

      const nameEl   = document.getElementById('ship-name');
      const phoneEl  = document.getElementById('ship-phone');
      const streetEl = document.getElementById('ship-street');
      const postalEl = document.getElementById('ship-postal');
      const cityEl   = document.getElementById('ship-city');
      const provEl   = document.getElementById('ship-province');
      const shipType = document.querySelector('input[name="shipping-method"]:checked')?.value || 'standard';

      let ok = true;
      if (window.TunaValidator) {
        if (!TunaValidator.validatePersonName(nameEl, 'El nombre del destinatario', 3)) ok = false;
        if (!TunaValidator.validatePhone(phoneEl, true)) ok = false;
        if (shipType !== 'pickup') {
          if (streetEl.value.trim().length < 5) {
            TunaValidator.setFieldError(streetEl, 'Indica calle, número y piso para garantizar la entrega (mínimo 5 caracteres).');
            ok = false;
          }
          if (!TunaValidator.validatePostalCode(postalEl)) ok = false;
          if (cityEl.value.trim().length < 2) {
            TunaValidator.setFieldError(cityEl, 'Indica el municipio o ciudad de entrega.');
            ok = false;
          }
        }
      }
      if (!ok) return;

      TunaCart.saveShippingAddress({
        email: saved.email,
        name: nameEl.value.trim(),
        phone: phoneEl.value.trim(),
        street: streetEl.value.trim(),
        postalCode: postalEl.value.trim(),
        city: cityEl.value.trim(),
        province: provEl?.value.trim() || 'Almería',
        shippingType: shipType,
        notes: document.getElementById('ship-notes')?.value.trim() || ''
      });
      window.location.href = 'MetodoPago.html';
    };
  }

  // Paso 3: MetodoPago.html (Pasarela de pago interactiva con formateo y validación estricta)
  const cardNumEl = document.getElementById('card-num');
  if (cardNumEl) {
    const expEl = document.getElementById('card-exp');
    const brandBadge = document.getElementById('card-brand-badge');

    // Formateo en vivo del número de tarjeta y detección de marca
    cardNumEl.addEventListener('input', () => {
      const digits = cardNumEl.value.replace(/\D/g, '').slice(0, 19);
      cardNumEl.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
      if (brandBadge) {
        if (/^4/.test(digits)) brandBadge.textContent = 'Visa · Redsys';
        else if (/^(5[1-5]|2[2-7])/.test(digits)) brandBadge.textContent = 'Mastercard · Redsys';
        else if (/^3[47]/.test(digits)) brandBadge.textContent = 'American Express';
        else brandBadge.textContent = 'Visa · Mastercard · Redsys';
      }
    });

    if (expEl) {
      expEl.addEventListener('input', () => {
        const digits = expEl.value.replace(/\D/g, '').slice(0, 4);
        expEl.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
      });
    }

    window.togglePaymentFields = function () {
      const selected = document.querySelector('input[name="payment_choice"]:checked')?.value || '';
      const cardPanel = document.getElementById('card-inputs-panel');
      const bizumPanel = document.getElementById('bizum-inputs-panel');
      const isCard = selected.includes('Tarjeta');
      const isBizum = selected.includes('Bizum');

      if (cardPanel) {
        cardPanel.classList.toggle('d-none', !isCard);
        cardPanel.style.display = isCard ? 'flex' : 'none';
      }
      if (bizumPanel) {
        bizumPanel.classList.toggle('d-none', !isBizum);
        bizumPanel.style.display = isBizum ? 'block' : 'none';
      }
      document.querySelectorAll('input[name="payment_choice"]').forEach((radio) => {
        const box = radio.closest('label');
        if (!box) return;
        box.classList.toggle('border-2-gold', radio.checked);
        box.classList.toggle('bg-gold-5', radio.checked);
        box.classList.toggle('border-line', !radio.checked);
        box.classList.toggle('bg-card', !radio.checked);
      });
    };
    window.togglePaymentFields();

    window.handlePaymentSubmit = function (event) {
      if (event) event.preventDefault();
      if (window.TunaValidator) TunaValidator.clearAllErrors(document);

      const chosen = document.querySelector('input[name="payment_choice"]:checked')?.value || 'Tarjeta';
      const norm = TunaCart.normalizePaymentEnum(chosen);
      const details = {};
      let ok = true;

      if (norm === 'Tarjeta') {
        const cvvEl = document.getElementById('card-cvv');
        const holderEl = document.getElementById('card-holder');
        const cleanDigits = cardNumEl.value.replace(/\D/g, '');
        if (window.TunaValidator && (cleanDigits.length < 13 || !TunaValidator.passesLuhn(cleanDigits))) {
          TunaValidator.setFieldError(cardNumEl, 'Número de tarjeta inválido (algoritmo de Luhn). Prueba con 4111 1111 1111 1111.');
          ok = false;
        }
        if (expEl) {
          const m = expEl.value.trim().match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
          if (!m) {
            if (window.TunaValidator) TunaValidator.setFieldError(expEl, 'Usa el formato MM/AA para la fecha de caducidad (ej. 12/28).');
            ok = false;
          } else {
            const expMonth = parseInt(m[1], 10);
            const expYear = 2000 + parseInt(m[2], 10);
            const now = new Date();
            if (expYear < now.getFullYear() || (expYear === now.getFullYear() && expMonth < (now.getMonth() + 1))) {
              if (window.TunaValidator) TunaValidator.setFieldError(expEl, 'La tarjeta indicada está caducada. Introduce una fecha futura.');
              ok = false;
            }
          }
        }
        if (cvvEl && !/^\d{3,4}$/.test(cvvEl.value.trim())) {
          if (window.TunaValidator) TunaValidator.setFieldError(cvvEl, 'El código de seguridad CVV debe tener 3 o 4 dígitos.');
          ok = false;
        }
        if (holderEl && window.TunaValidator && !TunaValidator.validatePersonName(holderEl, 'El titular de la tarjeta', 3)) {
          ok = false;
        }
        details.cardLast4 = cleanDigits.slice(-4);
        details.cardBrand = /^4/.test(cleanDigits) ? 'Visa' : (/^(5[1-5]|2[2-7])/.test(cleanDigits) ? 'Mastercard' : 'Tarjeta');
      } else if (norm === 'Bizum') {
        const bizEl = document.getElementById('bizum-phone');
        if (bizEl && window.TunaValidator && !TunaValidator.validatePhone(bizEl, true)) ok = false;
        details.bizumPhone = window.TunaValidator ? TunaValidator.getPhoneValue(bizEl) : (bizEl?.value || '');
      }

      if (!ok) return;
      TunaCart.savePaymentMethod(chosen, details);
      window.location.href = 'ConfirmacionPedido.html';
    };
  }

  // Paso 4: ConfirmacionPedido.html -> Pasarela 3D Secure / Bizum + Transacción MySQL real
  if (document.getElementById('btn-confirm-order')) {
    const executeCheckout = async () => {
      const btn = document.getElementById('btn-confirm-order');
      const prevLabel = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Procesando pago y registrando en MySQL...';

      const res = await TunaCart.submitCheckoutOrderAsync();
      if (!res.success) {
        btn.disabled = false;
        btn.textContent = prevLabel;
        TunaApp.showToast(res.error || 'Error al registrar la venta en MySQL.', 'error');
        return;
      }

      const hasContracts = Array.isArray(res.order?.createdContracts) && res.order.createdContracts.length > 0;
      TunaApp.showToast(
        hasContracts
          ? `Pago completado. Pedido ${res.order.id} y contratación registrados en MySQL`
          : `Pago completado. Pedido ${res.order.id} registrado en MySQL`,
        'success'
      );
      setTimeout(() => { window.location.href = 'ReciboPedido.html'; }, 550);
    };

    const openPaymentGatewayModal = (methodNorm, details, totalText) => {
      document.getElementById('tuna-gateway-modal')?.remove();
      const esc = TunaApp.format.esc;
      const isCard = methodNorm === 'Tarjeta';
      const masked = isCard
        ? `${details.cardBrand || 'Tarjeta'} terminada en •••• ${details.cardLast4 || '1111'}`
        : `Bizum móvil ${details.bizumPhone || 'asociado'}`;

      const modal = document.createElement('div');
      modal.id = 'tuna-gateway-modal';
      modal.className = 'cookie-modal-backdrop';
      modal.innerHTML = `
        <div class="cookie-modal-card" role="dialog" aria-modal="true" aria-labelledby="gw-modal-title">
          <div class="d-flex justify-between items-center mb-10 border-b-line pb-8">
            <h3 class="m-0 fs-18" id="gw-modal-title">${isCard ? 'Pasarela Segura 3D Secure (Redsys)' : 'Autorización Bizum Inmediato'}</h3>
            <span class="badge badge-ok">SSL 256-bit</span>
          </div>
          <p class="m-0-0-12 fs-13 c-ink">
            Comercio: <strong>Tuna de la Facultad de Derecho de Almería</strong><br>
            Medio: <strong>${esc(masked)}</strong><br>
            Importe a autorizar: <strong class="c-accent fs-15">${esc(totalText)}</strong>
          </p>
          ${isCard ? `
            <label class="campo mb-12">
              <span class="etiqueta">Código de verificación bancaria (SMS / App)</span>
              <input type="text" id="gw-otp-input" class="control rounded-6" value="123456" maxlength="6" inputmode="numeric" autocomplete="one-time-code">
              <span class="fs-11_5 c-muted">Entorno de pruebas: introduce 6 dígitos (por defecto <code>123456</code>) para autorizar el cobro.</span>
            </label>
          ` : `
            <p class="m-0-0-14 fs-12_5 c-muted bg-soft p-10 rounded-6 border-line">
              Se ha enviado una solicitud de pago Bizum a tu banco. Pulsa «Autorizar pago» para confirmar la operación en tiempo real.
            </p>
          `}
          <div class="d-flex justify-end gap-10 mt-14 flex-wrap">
            <button type="button" id="gw-cancel-btn" class="btn btn-outline fs-13 p-8-14">Cancelar</button>
            <button type="button" id="gw-authorize-btn" class="btn btn-gold fs-13 p-8-18 fw-700">Autorizar y Pagar (${esc(totalText)})</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      const closeModal = () => modal.remove();
      document.getElementById('gw-cancel-btn')?.addEventListener('click', closeModal);
      document.getElementById('gw-authorize-btn')?.addEventListener('click', async () => {
        if (isCard) {
          const otp = document.getElementById('gw-otp-input');
          if (!otp || !/^\d{6}$/.test(otp.value.trim())) {
            if (window.TunaValidator) TunaValidator.setFieldError(otp, 'Introduce un código de verificación de 6 dígitos (ej. 123456).');
            return;
          }
        }
        closeModal();
        await executeCheckout();
      });
    };

    window.processOrderCheckout = async function () {
      const terms = document.getElementById('terms-agree');
      if (terms && !terms.checked) {
        if (window.TunaValidator) {
          TunaValidator.setFieldError(terms.parentElement, 'Debes aceptar las Condiciones Generales y la Política de Privacidad antes de pagar.');
        }
        TunaApp.showToast('Marca la aceptación de condiciones y Política de Privacidad.', 'error');
        return;
      }

      const methodNorm = TunaCart.normalizePaymentEnum(TunaCart.getPaymentMethod());
      const totalText = document.getElementById('review-total-val')?.textContent || '';
      if (methodNorm === 'Tarjeta' || methodNorm === 'Bizum') {
        openPaymentGatewayModal(methodNorm, TunaCart.getPaymentDetails(), totalText);
      } else {
        await executeCheckout();
      }
    };
  }
});
