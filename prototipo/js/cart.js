/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Módulo Cesta de la Compra y Checkout Multi-Tabla en MySQL (cart.js)
 * Registra la venta atómicamente en `pedidos`, `pedido_lineas`, `producto_opciones` (stock), `pagos` y `facturas`.
 */

if (!localStorage.getItem('tuna_cart_initialized_empty_v1')) {
  localStorage.setItem('tuna_cart', JSON.stringify([]));
  localStorage.setItem('tuna_cart_initialized_empty_v1', 'true');
}

const TunaCart = {
  getCart() {
    const raw = localStorage.getItem('tuna_cart');
    if (!raw) return [];
    try { return JSON.parse(raw) || []; } catch (_) { return []; }
  },

  saveCart(cart) {
    localStorage.setItem('tuna_cart', JSON.stringify(cart));
    this.updateHeaderBadge();
    this.renderMiniCheckoutSummary();
  },

  addItem(product) {
    const cart = this.getCart();
    const existing = cart.find(item => item.id === product.id && item.size === product.size);
    if (existing) {
      existing.qty = (existing.qty || 1) + (product.qty || 1);
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        price: parseFloat(product.price),
        qty: parseInt(product.qty, 10) || 1,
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
      cart[index].qty = Math.max(1, (cart[index].qty || 1) + delta);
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
      const lineTotal = item.price * item.qty;
      subtotal += lineTotal;
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="display:flex; align-items:center; gap:14px; padding:12px;">
          <div class="tuna-photo-frame" style="width:58px; height:58px; flex:none; border-radius:6px; border:1px solid var(--line);">
            <img src="${esc(item.img)}" alt="${esc(item.name)}">
          </div>
          <div>
            <strong style="color:var(--ink); font-size:14px; display:block;">${esc(item.name)}</strong>
            <span style="font-size:11.5px; color:var(--muted);">Opción/Talla: ${esc(item.size)}</span>
          </div>
        </td>
        <td style="font-weight:600; padding:12px;">${item.price.toFixed(2)} €</td>
        <td style="padding:12px;">
          <div style="display:inline-flex; align-items:center; border:1px solid var(--line); border-radius:5px; background:var(--card);">
            <button type="button" onclick="TunaCart.updateQty(${idx}, -1)" style="border:none; background:none; padding:4px 10px; cursor:pointer; font-weight:bold;">−</button>
            <span style="padding:4px 8px; font-weight:700; min-width:24px; text-align:center;">${item.qty}</span>
            <button type="button" onclick="TunaCart.updateQty(${idx}, 1)" style="border:none; background:none; padding:4px 10px; cursor:pointer; font-weight:bold;">+</button>
          </div>
        </td>
        <td style="font-weight:700; color:var(--accent); padding:12px;">${lineTotal.toFixed(2)} €</td>
        <td style="padding:12px;">
          <button type="button" onclick="TunaCart.removeItem(${idx})" title="Eliminar producto" style="border:none; background:none; color:#c92a2a; cursor:pointer; font-size:16px;">✕</button>
        </td>
      `;
      tableBody.appendChild(tr);
    });

    const shipping = subtotal > 40 ? 0.00 : 4.50;
    const total = subtotal + shipping;
    if (subtotalEl) subtotalEl.textContent = subtotal.toFixed(2) + ' €';
    if (shippingEl) shippingEl.textContent = shipping === 0 ? 'Gratis (Promoción)' : shipping.toFixed(2) + ' €';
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
      container.innerHTML = '<p style="color:var(--muted); font-size:12px; margin:0;">Cesta vacía</p>';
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
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; font-size:12.5px; padding-bottom:6px; border-bottom:1px solid var(--line-soft);">
          <div style="display:flex; align-items:center; gap:8px; min-width:0;">
            <span style="font-weight:700; color:var(--accent);">${item.qty}x</span>
            <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:170px; color:var(--ink);">${esc(item.name)}</span>
          </div>
          <strong style="color:var(--ink); flex:none;">${lineTotal.toFixed(2)} €</strong>
        </div>
      `;
    }).join('');

    const addr = this.getShippingAddress();
    const isPickup = addr.shippingType === 'pickup';
    const shipping = (isPickup || subtotal > 40) ? 0.00 : 4.50;
    const total = subtotal + shipping;
    if (subtotalEl) subtotalEl.textContent = subtotal.toFixed(2) + ' €';
    if (shippingEl) shippingEl.textContent = shipping === 0 ? 'Gratis' : shipping.toFixed(2) + ' €';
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
      name: user ? `${user.nombre} ${user.apellidos || ''}`.trim() : 'Marta Gil Navarro',
      email: user?.email || 'marta.gil@ual.es',
      street: user?.direccion || 'Calle de la Reina, 14, 2ºA',
      city: user?.ciudad || 'Almería',
      postalCode: user?.cp || '04001',
      province: 'Almería',
      phone: user?.telefono || '600 123 456',
      shippingType: 'standard',
      notes: ''
    };
  },

  savePaymentMethod(method, details = {}) {
    localStorage.setItem('tuna_checkout_payment', method);
    localStorage.setItem('tuna_checkout_payment_details', JSON.stringify(details));
  },

  getPaymentMethod() {
    return localStorage.getItem('tuna_checkout_payment') || 'Tarjeta de crédito / débito (Visa / Mastercard)';
  },

  getPaymentDetails() {
    try {
      return JSON.parse(localStorage.getItem('tuna_checkout_payment_details') || '{}');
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
      email: user?.email || addr.email || 'cliente.tienda@ual.es',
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
      localStorage.setItem('tuna_last_confirmed_order', JSON.stringify(res.order));
      localStorage.removeItem('tuna_cart');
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
        <span style="color:var(--muted); font-size:12px;">${esc(addr.phone || '')}</span>
      `;
    }
    if (paymentEl) paymentEl.textContent = payment;

    if (container) {
      if (cart.length === 0) {
        container.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:20px; color:var(--muted);">No hay artículos en la cesta</td></tr>`;
      } else {
        let subtotal = 0;
        container.innerHTML = cart.map(item => {
          const lineTotal = item.price * item.qty;
          subtotal += lineTotal;
          return `
            <tr style="border-bottom:1px solid var(--line);">
              <td style="padding:12px; display:flex; align-items:center; gap:12px;">
                <img src="${esc(item.img)}" alt="${esc(item.name)}" style="width:48px; height:48px; object-fit:cover; border-radius:4px; border:1px solid var(--line);">
                <div>
                  <strong style="color:var(--ink); font-size:13.5px; display:block;">${esc(item.name)}</strong>
                  <span style="font-size:11.5px; color:var(--muted);">Talla/Opción: ${esc(item.size)}</span>
                </div>
              </td>
              <td style="padding:12px; font-size:13px;">${item.price.toFixed(2)} €</td>
              <td style="padding:12px; font-weight:700; text-align:center;">${item.qty}</td>
              <td style="padding:12px; font-weight:700; color:var(--accent); text-align:right;">${lineTotal.toFixed(2)} €</td>
            </tr>
          `;
        }).join('');

        const shipping = (addr.shippingType === 'pickup' || subtotal > 40) ? 0.00 : 4.50;
        const total = subtotal + shipping;
        if (subtotalEl) subtotalEl.textContent = subtotal.toFixed(2) + ' €';
        if (shippingEl) shippingEl.textContent = shipping === 0 ? 'Gratis' : shipping.toFixed(2) + ' €';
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
    if (!order) return;

    const esc = TunaApp.format.esc;
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };

    const invText = order.invoice?.invoiceNumber ? ` · Factura ${order.invoice.invoiceNumber}` : '';
    const refText = order.payment?.reference ? ` (Ref. ${order.payment.reference})` : '';

    set('receipt-order-id', `${order.id}${invText}`);
    set('receipt-order-date', order.date);
    set('receipt-order-total', Number(order.total || 0).toFixed(2) + ' €');
    set('receipt-order-subtotal', Number(order.subtotal || order.total || 0).toFixed(2) + ' €');
    set('receipt-order-shipping', (!order.shipping || Number(order.shipping) === 0) ? '0.00 € (Gratis)' : Number(order.shipping).toFixed(2) + ' €');
    set('receipt-order-address', order.address || '');
    set('receipt-order-payment', `${order.paymentMethod || 'Tarjeta'}${refText}`);

    const itemsTbody = document.getElementById('receipt-items-tbody');
    if (itemsTbody && Array.isArray(order.items)) {
      itemsTbody.innerHTML = order.items.map(item => `
        <tr style="border-bottom:1px solid var(--line);">
          <td style="padding:10px 12px; font-size:13px; font-weight:600; color:var(--ink);">
            ${esc(item.name)}
            <span style="display:block; font-size:11px; color:var(--muted); font-weight:normal;">Opción/Talla: ${esc(item.size || 'Estándar')}</span>
          </td>
          <td style="padding:10px 12px; font-size:13px; text-align:center;">${item.qty || 1}</td>
          <td style="padding:10px 12px; font-size:13px; text-align:right;">${Number(item.price || 0).toFixed(2)} €</td>
          <td style="padding:10px 12px; font-size:13px; font-weight:700; color:var(--accent); text-align:right;">
            ${(Number(item.price || 0) * (item.qty || 1)).toFixed(2)} €
          </td>
        </tr>
      `).join('');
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

  // Paso 3: MetodoPago.html (cambiar tarjeta de prueba por PAN Luhn válido y validar entradas)
  const cardNumEl = document.getElementById('card-num');
  if (cardNumEl) {
    if (cardNumEl.value === '4532 8900 1234 5678') {
      cardNumEl.value = '4111 1111 1111 1111';
    }
    window.handlePaymentSubmit = function (event) {
      if (event) event.preventDefault();
      if (window.TunaValidator) TunaValidator.clearAllErrors(document);

      const chosen = document.querySelector('input[name="payment_choice"]:checked')?.value || 'Tarjeta';
      const norm = TunaCart.normalizePaymentEnum(chosen);
      const details = {};
      let ok = true;

      if (norm === 'Tarjeta') {
        const expEl = document.getElementById('card-exp');
        const cvvEl = document.getElementById('card-cvv');
        const holderEl = document.getElementById('card-holder');
        if (window.TunaValidator && !TunaValidator.passesLuhn(cardNumEl.value)) {
          TunaValidator.setFieldError(cardNumEl, 'Número de tarjeta inválido (algoritmo de Luhn). Prueba con 4111 1111 1111 1111.');
          ok = false;
        }
        if (expEl && !/^(0[1-9]|1[0-2])\/\d{2}$/.test(expEl.value.trim())) {
          if (window.TunaValidator) TunaValidator.setFieldError(expEl, 'Usa el formato MM/AA para la fecha de caducidad (ej. 12/28).');
          ok = false;
        }
        if (cvvEl && !/^\d{3,4}$/.test(cvvEl.value.trim())) {
          if (window.TunaValidator) TunaValidator.setFieldError(cvvEl, 'El código de seguridad CVV debe tener 3 o 4 dígitos.');
          ok = false;
        }
        if (holderEl && window.TunaValidator && !TunaValidator.validatePersonName(holderEl, 'El titular de la tarjeta', 3)) {
          ok = false;
        }
        details.cardNumber = cardNumEl.value;
        details.cardExpiry = expEl?.value || '';
        details.cardCvv = cvvEl?.value || '';
      } else if (norm === 'Bizum') {
        const bizEl = document.getElementById('bizum-phone');
        if (bizEl && window.TunaValidator && !TunaValidator.validatePhone(bizEl, true)) ok = false;
        details.bizumPhone = bizEl?.value || '';
      }

      if (!ok) return;
      TunaCart.savePaymentMethod(chosen, details);
      window.location.href = 'ConfirmacionPedido.html';
    };
  }

  // Paso 4: ConfirmacionPedido.html -> Transacción MySQL real
  if (document.getElementById('btn-confirm-order')) {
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
      btn.textContent = 'Procesando pago y registrando en MySQL...';

      const res = await TunaCart.submitCheckoutOrderAsync();
      if (!res.success) {
        btn.disabled = false;
        btn.textContent = prevLabel;
        TunaApp.showToast(res.error || 'Error al registrar la venta en MySQL.', 'error');
        return;
      }

      TunaApp.showToast(`¡Pago completado! Pedido ${res.order.id} registrado en MySQL.`, 'success');
      setTimeout(() => { window.location.href = 'ReciboPedido.html'; }, 500);
    };
  }
});
