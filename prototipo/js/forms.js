/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Validación y Filtrado de Formularios con Mensajes Orientativos + Conexión MySQL (forms.js)
 */

const TunaValidator = {
  _hintAnchor(inputEl) {
    return inputEl?.closest?.('.phone-input-group') || inputEl;
  },

  getPhoneValue(inputEl) {
    const raw = (inputEl?.value || '').trim();
    if (!raw) return '';
    if (raw.startsWith('+')) return raw;
    const prefix = inputEl?.closest?.('.phone-input-group')?.querySelector('.phone-prefix-select')?.value || '';
    return prefix ? `${prefix} ${raw}` : raw;
  },

  setFieldError(inputEl, message) {
    if (!inputEl) return;
    this.clearFieldError(inputEl);
    inputEl.classList.add('input-invalid');
    inputEl.setAttribute('aria-invalid', 'true');
    const hint = document.createElement('span');
    hint.className = 'field-error-hint';
    hint.setAttribute('role', 'alert');
    hint.id = `err-${inputEl.id || Math.random().toString(36).slice(2, 9)}`;
    hint.textContent = '⚠ ' + message;
    this._hintAnchor(inputEl).insertAdjacentElement('afterend', hint);
    // WCAG 3.3.1 / 1.3.1: el lector de pantalla lee el error al volver al campo
    inputEl.setAttribute('aria-describedby', hint.id);
  },

  clearFieldError(inputEl) {
    if (!inputEl) return;
    inputEl.classList.remove('input-invalid', 'input-valid');
    inputEl.removeAttribute('aria-invalid');
    if ((inputEl.getAttribute('aria-describedby') || '').startsWith('err-')) inputEl.removeAttribute('aria-describedby');
    const next = this._hintAnchor(inputEl).nextElementSibling;
    if (next && (next.classList.contains('field-error-hint') || next.classList.contains('field-valid-hint') || next.classList.contains('field-validating-hint'))) {
      next.remove();
    }
  },

  setFieldValid(inputEl, message = 'Correcto') {
    if (!inputEl) return;
    this.clearFieldError(inputEl);
    inputEl.classList.add('input-valid');
    inputEl.setAttribute('aria-invalid', 'false');
    if (message) {
      const hint = document.createElement('span');
      hint.className = 'field-valid-hint';
      hint.textContent = '✓ ' + message;
      this._hintAnchor(inputEl).insertAdjacentElement('afterend', hint);
    }
  },

  setFieldValidating(inputEl) {
    if (!inputEl) return;
    this.clearFieldError(inputEl);
    const hint = document.createElement('span');
    hint.className = 'field-validating-hint';
    hint.textContent = 'Comprobando...';
    this._hintAnchor(inputEl).insertAdjacentElement('afterend', hint);
  },

  clearAllErrors(scope = document) {
    scope.querySelectorAll('.input-invalid, .input-valid').forEach(el => {
      el.classList.remove('input-invalid', 'input-valid');
      el.removeAttribute('aria-invalid');
    });
    scope.querySelectorAll('.field-error-hint, .field-valid-hint, .field-validating-hint').forEach(el => el.remove());
  },

  validateDni(inputEl, required = true) {
    const raw = (inputEl?.value || '').trim().toUpperCase().replace(/[\s\-]/g, '');
    if (!raw) {
      if (required) {
        this.setFieldError(inputEl, 'El DNI/NIE es obligatorio para la facturación (ej. 12345678Z).');
        return false;
      }
      this.clearFieldError(inputEl);
      return true;
    }
    if (!/^([0-9]{8}|[XYZ][0-9]{7})[A-Z]$/.test(raw)) {
      this.setFieldError(inputEl, 'Formato de DNI/NIE no válido (ej. 12345678Z o X1234567L).');
      return false;
    }
    const numPart = raw.slice(0, 8).replace('X', '0').replace('Y', '1').replace('Z', '2');
    const expected = 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(numPart) % 23];
    if (raw[8] !== expected) {
      this.setFieldError(inputEl, `La letra del DNI/NIE no coincide (corresponde ${expected}).`);
      return false;
    }
    this.clearFieldError(inputEl);
    return true;
  },

  validateBirthDate(inputEl, required = true) {
    const val = (inputEl?.value || '').trim();
    if (!val) {
      if (required) {
        this.setFieldError(inputEl, 'La fecha de nacimiento es obligatoria.');
        return false;
      }
      this.clearFieldError(inputEl);
      return true;
    }
    const dt = new Date(`${val}T00:00:00`);
    const today = new Date();
    const age = (today - dt) / (365.25 * 24 * 3600 * 1000);
    if (Number.isNaN(dt.getTime())) {
      this.setFieldError(inputEl, 'Introduce una fecha de nacimiento válida (DD/MM/AAAA).');
      return false;
    }
    if (dt >= today) {
      this.setFieldError(inputEl, 'La fecha de nacimiento no puede ser hoy ni una fecha futura.');
      return false;
    }
    if (age > 120) {
      this.setFieldError(inputEl, `Esa fecha supone una edad de ${Math.floor(age)} años, que no es realista: revisa el año de nacimiento.`);
      return false;
    }
    if (age < 14) {
      this.setFieldError(inputEl, 'Debes tener al menos 14 años para crear una cuenta.');
      return false;
    }
    this.clearFieldError(inputEl);
    return true;
  },

  validateEmail(inputEl) {
    const val = (inputEl?.value || '').trim();
    if (!val) {
      this.setFieldError(inputEl, 'El correo electrónico es obligatorio. Ejemplo: marta.gil@ual.es');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) {
      this.setFieldError(inputEl, 'Formato de correo no válido: incluye usuario, @ y dominio (ej. nombre@ual.es).');
      return false;
    }
    this.clearFieldError(inputEl);
    return true;
  },

  validatePersonName(inputEl, label = 'Este campo', min = 2) {
    const val = (inputEl?.value || '').trim();
    if (val.length < min) {
      this.setFieldError(inputEl, `${label} debe tener al menos ${min} letras (ej. Marta Gil).`);
      return false;
    }
    if (!/^[\p{L}\s'\-.]+$/u.test(val)) {
      this.setFieldError(inputEl, `${label} solo admite letras y espacios, sin números ni símbolos.`);
      return false;
    }
    this.clearFieldError(inputEl);
    return true;
  },

  validatePhone(inputEl, required = true) {
    const val = this.getPhoneValue(inputEl);
    if (!val) {
      if (required) {
        this.setFieldError(inputEl, 'Introduce un teléfono de contacto válido (ej. +34 685 99 55 10).');
        return false;
      }
      this.clearFieldError(inputEl);
      return true;
    }
    const digits = val.replace(/[\s\-.()]/g, '');
    if (digits.startsWith('+34') || !digits.startsWith('+')) {
      if (!/^(\+34)?[6789]\d{8}$/.test(digits)) {
        this.setFieldError(inputEl, 'Teléfono español no válido: escribe 9 dígitos empezando por 6, 7, 8 o 9 (ej. 600 123 456).');
        return false;
      }
    } else if (!/^\+\d{1,3}\d{7,14}$/.test(digits)) {
      this.setFieldError(inputEl, 'Teléfono internacional no válido: escribe entre 7 y 14 dígitos tras el prefijo.');
      return false;
    }
    this.clearFieldError(inputEl);
    return true;
  },

  validatePostalCode(inputEl) {
    const val = (inputEl?.value || '').trim();
    if (!/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(val)) {
      this.setFieldError(inputEl, 'El código postal debe tener exactamente 5 cifras españolas (ej. 04001 para Almería).');
      return false;
    }
    this.clearFieldError(inputEl);
    return true;
  },

  validateStrongPassword(inputEl, min = 6) {
    const val = inputEl?.value || '';
    if (val.length < min) {
      this.setFieldError(inputEl, `Contraseña demasiado corta: escribe al menos ${min} caracteres.`);
      return false;
    }
    if (!/[A-Za-z]/.test(val) || !/\d/.test(val)) {
      this.setFieldError(inputEl, 'Añade al menos una letra y un número para proteger tu cuenta (ej. Tuna2026).');
      return false;
    }
    this.clearFieldError(inputEl);
    return true;
  },

  passesLuhn(numStr) {
    const digits = String(numStr || '').replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return false;
    let sum = 0;
    let alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = parseInt(digits[i], 10);
      if (alt) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }
};

window.TunaValidator = TunaValidator;

const TunaForms = {
  calculateQuote() {
    const serviceType = document.getElementById('contract-service-type')?.value || 'boda';
    const durationHours = parseInt(document.getElementById('contract-duration')?.value || '1', 10);
    const tunoCount = parseInt(document.getElementById('contract-tunos')?.value || '6', 10);
    const displacement = document.getElementById('contract-displacement')?.checked ? 50 : 0;

    let baseRate = 180;
    if (serviceType === 'boda') baseRate = 220;
    if (serviceType === 'academico') baseRate = 200;

    const hourlyExtra = Math.max(0, durationHours - 1) * 70;
    const tunoExtra = Math.max(0, tunoCount - 4) * 25;
    const total = baseRate + hourlyExtra + tunoExtra + displacement;

    const totalEl = document.getElementById('quote-total-price');
    const breakdownEl = document.getElementById('quote-breakdown');
    if (totalEl) totalEl.textContent = total.toFixed(2) + ' €';
    if (breakdownEl) {
      breakdownEl.innerHTML = `Tarifa base: ${baseRate} € · Horas adicionales: ${hourlyExtra} € · Músicos adicionales: ${tunoExtra} € ${displacement > 0 ? '· Desplazamiento provincia: 50 €' : ''}`;
    }
    return total;
  },

  collectAndValidateContract(containerScope) {
    const root = containerScope || document;
    TunaValidator.clearAllErrors(root);

    const serviceEl = root.querySelector('#contract-service-type') || root.querySelector('select');
    const dateEl    = root.querySelector('#contract-date') || root.querySelector('input[type="date"]');
    const timeEl    = root.querySelector('#contract-time') || root.querySelector('input[type="time"]');
    const guestsEl  = root.querySelector('#contract-guests') || root.querySelector('input[type="number"]');
    const locEl     = root.querySelector('#contract-location') || root.querySelector('input[placeholder*="Dirección"], input[placeholder*="localidad"], input[placeholder*="Lugar"]');
    const notesEl   = root.querySelector('#contract-notes') || root.querySelector('textarea');
    const privCheck = root.querySelector('#ctr-privacidad') || root.querySelector('input[type="checkbox"]:not(#contract-displacement)');

    let valid = true;
    const todayIso = new Date().toISOString().split('T')[0];

    if (dateEl) {
      if (!dateEl.value || dateEl.value < todayIso) {
        TunaValidator.setFieldError(dateEl, `Selecciona una fecha futura válida a partir de hoy (${todayIso}).`);
        valid = false;
      } else if (dateEl.max && dateEl.value > dateEl.max) {
        TunaValidator.setFieldError(dateEl, `Solo aceptamos solicitudes con un máximo de 2 años de antelación (hasta ${dateEl.max}).`);
        valid = false;
      } else if (window.TunaCalendar && this._bookingCalendar?.isDateBooked?.(dateEl.value)) {
        TunaValidator.setFieldError(dateEl, 'Esa fecha ya está reservada. Selecciona otro día libre en el calendario.');
        valid = false;
      }
    }
    if (locEl && locEl.value.trim().length < 3) {
      TunaValidator.setFieldError(locEl, 'Indica el lugar o dirección del evento (mínimo 3 caracteres, ej. Hotel Catedral Almería).');
      valid = false;
    }
    if (guestsEl && guestsEl.value !== '') {
      const g = parseInt(guestsEl.value, 10);
      if (Number.isNaN(g) || g < 1 || g > 5000) {
        TunaValidator.setFieldError(guestsEl, 'El número aproximado de asistentes debe estar entre 1 y 5000 personas.');
        valid = false;
      }
    }
    const user = TunaDB.auth.getCurrentUser();
    const contact = ['name', 'email', 'phone'].map((k) => document.getElementById(`contract-${k}`));
    if (!user) {
      if (!TunaValidator.validatePersonName(contact[0], 'Tu nombre y apellidos', 3)) valid = false;
      if (!TunaValidator.validateEmail(contact[1])) valid = false;
      if (!TunaValidator.validatePhone(contact[2], true)) valid = false;
    }
    if (privCheck && !privCheck.checked) {
      TunaValidator.setFieldError(privCheck.parentElement, 'Debes aceptar las condiciones de contratación y la Política de Privacidad.');
      valid = false;
    }

    if (!valid) {
      root.querySelector('.input-invalid')?.focus();
      return null;
    }

    const totalPrice = this.calculateQuote();
    const serviceLabel = serviceEl?.options?.[serviceEl.selectedIndex]?.textContent?.trim() || 'Actuación';
    const payload = {
      service: serviceEl?.value || 'boda',
      serviceLabel,
      date: dateEl?.value || todayIso,
      time: timeEl?.value || '20:00',
      guests: guestsEl?.value ? parseInt(guestsEl.value, 10) : 50,
      hours: parseInt(document.getElementById('contract-duration')?.value || '1', 10),
      musicians: parseInt(document.getElementById('contract-tunos')?.value || '6', 10),
      displacement: Boolean(document.getElementById('contract-displacement')?.checked),
      location: locEl?.value.trim() || 'Almería Capital',
      price: totalPrice.toFixed(2) + ' €',
      numericPrice: totalPrice,
      notes: notesEl?.value.trim() || '',
      clientName: user ? `${user.nombre} ${user.apellidos || ''}`.trim() : contact[0].value.trim(),
      email: user ? user.email : contact[1].value.trim(),
      phone: user ? (user.telefono || '') : TunaValidator.getPhoneValue(contact[2]),
      privacidad: true
    };
    return { payload, dateEl };
  },

  addContractToCart(event, containerScope) {
    if (event) event.preventDefault();
    const collected = this.collectAndValidateContract(containerScope);
    if (!collected) return;
    if (!window.TunaCart) {
      TunaApp.showToast('El módulo de cesta no está disponible en esta página.', 'error');
      return;
    }

    const { payload } = collected;
    const fechaEs = TunaApp.format.date(payload.date);
    TunaCart.addItem({
      type: 'contract',
      id: `contract-${payload.date}`,
      name: `Contratación: ${payload.serviceLabel} (${fechaEs})`,
      price: payload.numericPrice,
      qty: 1,
      size: `${payload.time} · ${payload.location}`,
      img: '../assets/img/galeria_ronda_nocturna.jpg',
      contractData: {
        service: payload.service,
        date: payload.date,
        time: payload.time,
        guests: payload.guests,
        hours: payload.hours,
        musicians: payload.musicians,
        displacement: payload.displacement,
        location: payload.location,
        notes: payload.notes,
        clientName: payload.clientName,
        email: payload.email,
        phone: payload.phone
      }
    });

    setTimeout(() => {
      window.location.href = 'Cesta.html';
    }, 550);
  },

  async submitContractForm(event, containerScope) {
    if (event) event.preventDefault();
    const collected = this.collectAndValidateContract(containerScope);
    if (!collected) return;
    const { payload, dateEl } = collected;

    const res = await TunaDB.contracts.createAsync(payload);
    if (!res.success) {
      if (res.errors?.date && dateEl) TunaValidator.setFieldError(dateEl, res.errors.date);
      TunaApp.showToast(res.error || 'Revisa los datos del formulario.', 'error');
      return;
    }

    if (Array.isArray(res.bookedDates)) {
      TunaDB.state.bookedDates = res.bookedDates;
      this._bookingCalendar?.refresh?.();
    }

    TunaApp.showToast(`Solicitud registrada (${res.contract.id}). Fecha bloqueada y correo de confirmación enviado.`, 'success');
    setTimeout(() => {
      if (TunaDB.auth.getCurrentUser()) {
        window.location.href = '../cliente/Contratos.html';
      } else {
        window.location.href = 'index.html';
      }
    }, 900);
  },

  async submitJoinForm(event, containerScope) {
    if (event) event.preventDefault();
    const root = containerScope || document;
    TunaValidator.clearAllErrors(root);

    const nameEl  = root.querySelector('#join-name') || root.querySelector('input[type="text"]');
    const emailEl = root.querySelector('#join-email') || root.querySelector('input[type="email"]');
    const telEl   = root.querySelector('#join-phone') || root.querySelector('input[type="tel"]');
    const instEl  = root.querySelector('#join-instrument') || root.querySelector('select:not(.phone-prefix-select)');
    const expEl   = root.querySelector('textarea');
    const privEl  = root.querySelector('input[type="checkbox"]');

    let ok = true;
    if (nameEl && !TunaValidator.validatePersonName(nameEl, 'Tu nombre y apellidos', 3)) ok = false;
    if (emailEl && !TunaValidator.validateEmail(emailEl)) ok = false;
    if (telEl && !TunaValidator.validatePhone(telEl, false)) ok = false;
    if (privEl && !privEl.checked) {
      TunaValidator.setFieldError(privEl.parentElement, 'Debes aceptar la Política de Privacidad para enviar tus datos personales.');
      ok = false;
    }

    if (!ok) {
      root.querySelector('.input-invalid')?.focus();
      return;
    }

    const res = await TunaDB.members.applyJoinAsync({
      nombre: nameEl?.value.trim() || 'Aspirante',
      email: emailEl?.value.trim() || 'aspirante@ual.es',
      telefono: TunaValidator.getPhoneValue(telEl),
      instrumento: instEl?.value || 'Guitarra',
      experiencia: expEl?.value.trim() || '',
      privacidad: true
    });

    if (!res.success) {
      TunaApp.showToast(res.error || 'Error al registrar la solicitud.', 'error');
      return;
    }

    TunaApp.showToast(`Solicitud guardada en MySQL (#${res.applicationId}). Te esperamos en el Edificio CAE`, 'success');
    const successBox = document.getElementById('join-success-banner');
    if (successBox) successBox.style.display = 'block';
    if (nameEl) nameEl.value = '';
    if (emailEl) emailEl.value = '';
    if (telEl) telEl.value = '';
    if (expEl) expEl.value = '';
  },

  async submitLoginForm(event) {
    if (event) event.preventDefault();
    TunaValidator.clearAllErrors(document);

    const emailInput = document.getElementById('login-email') || document.querySelector('input[type="email"]');
    const passInput  = document.getElementById('login-password') || document.querySelector('input[type="password"]');
    if (!emailInput || !passInput) return;

    let ok = TunaValidator.validateEmail(emailInput);
    if (!passInput.value.trim()) {
      TunaValidator.setFieldError(passInput, 'Introduce tu contraseña de acceso.');
      ok = false;
    }
    if (!ok) return;

    const res = await TunaDB.auth.loginAsync(emailInput.value.trim(), passInput.value);
    if (res.success) {
      TunaApp.showToast(`Sesión iniciada como ${res.user.nombre}`, 'success');
      const currentPage = window.location.pathname.split('/').pop();
      const nextParam = new URLSearchParams(window.location.search).get('next');
      setTimeout(() => {
        if (nextParam && /^[A-Za-z0-9_.\-]+\.html(\?[A-Za-z0-9_=&%.\-]*)?$/.test(nextParam)) {
          window.location.href = nextParam;
        } else if (res.user.rol === 'admin') {
          window.location.href = '../admin/index.html';
        } else if (currentPage === 'AccesoPedido.html') {
          window.location.href = 'DireccionEnvio.html';
        } else if (currentPage === 'AccesoContratacion.html') {
          // Conserva la fecha elegida en el calendario público (?fecha=AAAA-MM-DD)
          window.location.href = 'FormularioContratacion.html' + (window.location.search || '');
        } else {
          window.location.href = '../cliente/index.html';
        }
      }, 450);
    } else {
      if (res.errors?.email) TunaValidator.setFieldError(emailInput, res.errors.email);
      else TunaValidator.setFieldError(passInput, res.error || 'Credenciales incorrectas.');
      TunaApp.showToast(res.error || 'No se pudo iniciar sesión.', 'error');
    }
  },

  async submitRegisterForm(event, containerScope) {
    if (event) event.preventDefault();
    const root = containerScope || document;
    TunaValidator.clearAllErrors(root);

    const nombreEl    = root.querySelector('#reg-nombre');
    const apellidosEl = root.querySelector('#reg-apellidos');
    const dniEl       = root.querySelector('#reg-dni');
    const fnacEl      = root.querySelector('#reg-fnac');
    const dirEl       = root.querySelector('#reg-direccion');
    const emailEl     = root.querySelector('#reg-email');
    const telEl       = root.querySelector('#reg-tel') || root.querySelector('input[type="tel"]');
    const passEls     = root.querySelectorAll('input[type="password"]');
    const passEl      = passEls[0];
    const pass2El     = passEls[1];
    const privCheck   = root.querySelector('input[type="checkbox"]');

    let ok = true;
    if (!TunaValidator.validatePersonName(nombreEl, 'El nombre', 2)) ok = false;
    if (!TunaValidator.validatePersonName(apellidosEl, 'Los apellidos', 2)) ok = false;
    if (dniEl && !TunaValidator.validateDni(dniEl, true)) ok = false;
    if (fnacEl && !TunaValidator.validateBirthDate(fnacEl, true)) ok = false;
    if (!TunaValidator.validateEmail(emailEl)) ok = false;
    if (!TunaValidator.validatePhone(telEl, true)) ok = false;
    if (dirEl && dirEl.value.trim().length < 5) {
      TunaValidator.setFieldError(dirEl, 'Introduce tu dirección fiscal completa para la factura.');
      ok = false;
    }
    if (!TunaValidator.validateStrongPassword(passEl, 6)) ok = false;
    if (pass2El && pass2El.value !== passEl.value) {
      TunaValidator.setFieldError(pass2El, 'Las dos contraseñas no coinciden. Escribe la misma contraseña.');
      ok = false;
    }
    if (privCheck && !privCheck.checked) {
      TunaValidator.setFieldError(privCheck.parentElement, 'Es obligatorio aceptar los términos y la Política de Privacidad.');
      ok = false;
    }

    if (!ok) {
      root.querySelector('.input-invalid')?.focus();
      return;
    }

    const res = await TunaDB.auth.registerAsync({
      nombre: nombreEl.value.trim(),
      apellidos: apellidosEl.value.trim(),
      dni: dniEl ? dniEl.value.trim().toUpperCase() : '',
      fecha_nacimiento: fnacEl ? fnacEl.value : '',
      direccion: dirEl ? dirEl.value.trim() : '',
      email: emailEl.value.trim(),
      telefono: TunaValidator.getPhoneValue(telEl),
      password: passEl.value,
      passwordConfirm: pass2El ? pass2El.value : passEl.value,
      privacidad: true
    });

    if (res.success) {
      TunaApp.showToast(`Cuenta creada en MySQL para ${res.user.nombre}`, 'success');
      const nextParam = new URLSearchParams(window.location.search).get('next');
      const dest = (nextParam && /^[A-Za-z0-9_.\-]+\.html(\?[A-Za-z0-9_=&%.\-]*)?$/.test(nextParam)) ? nextParam : '../cliente/index.html';
      setTimeout(() => { window.location.href = dest; }, 550);
    } else {
      if (res.errors?.email) TunaValidator.setFieldError(emailEl, res.errors.email);
      if (res.errors?.dni && dniEl) TunaValidator.setFieldError(dniEl, res.errors.dni);
      if (res.errors?.fecha_nacimiento && fnacEl) TunaValidator.setFieldError(fnacEl, res.errors.fecha_nacimiento);
      if (res.errors?.direccion && dirEl) TunaValidator.setFieldError(dirEl, res.errors.direccion);
      TunaApp.showToast(res.error || 'Error al registrar la cuenta.', 'error');
    }
  },

  // Paso 1: pedir el enlace. Paso 2: elegir contraseña, solo al llegar desde el enlace (#token=...)
  initPasswordReset() {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
    const el = (id) => document.getElementById(id);
    el('reset-request').hidden = Boolean(token);
    el('reset-confirm').hidden = !token;

    const send = async (btn, action, payload) => {
      btn.disabled = true;
      const res = await TunaDB.request('auth', action, payload);
      btn.disabled = false;
      TunaApp.showToast(res.success ? res.message : (res.error || 'No se pudo completar la operación.'), res.success ? 'success' : 'error');
      return res.success;
    };

    el('reset-send').addEventListener('click', async () => {
      if (!TunaValidator.validateEmail(el('reset-email'))) return;
      if (await send(el('reset-send'), 'requestPasswordReset', { email: el('reset-email').value.trim() })) el('reset-sent').hidden = false;
    });

    el('reset-save').addEventListener('click', async () => {
      TunaValidator.clearAllErrors(el('reset-confirm'));
      if (!TunaValidator.validateStrongPassword(el('reset-pass'), 6)) return;
      if (el('reset-pass2').value !== el('reset-pass').value) {
        TunaValidator.setFieldError(el('reset-pass2'), 'Las dos contraseñas no coinciden. Escribe la misma contraseña.');
        return;
      }
      const ok = await send(el('reset-save'), 'resetPassword', { token, newPassword: el('reset-pass').value, confirmPassword: el('reset-pass2').value });
      if (ok) setTimeout(() => { window.location.href = 'Acceso.html'; }, 1200);
    });
  },

  bindAccountPages() {
    const page = window.location.pathname.split('/').pop();
    const user = TunaDB.auth.getCurrentUser();
    if (!user) return;

    if (page === 'CuentaDatos.html') {
      const inputs = document.querySelectorAll('main input');
      const nomEl  = document.getElementById('acc-nombre') || inputs[0];
      const apeEl  = document.getElementById('acc-apellidos') || inputs[1];
      const dniEl  = document.getElementById('acc-dni');
      const fnacEl = document.getElementById('acc-fnac');
      const mailEl = document.getElementById('acc-email') || inputs[2];
      const telEl  = document.getElementById('acc-tel') || inputs[3];
      const dirEl  = document.getElementById('acc-direccion');

      if (nomEl) nomEl.value = user.nombre || '';
      if (apeEl) apeEl.value = user.apellidos || '';
      if (dniEl) dniEl.value = user.dni || '';
      if (fnacEl) fnacEl.value = user.fechaNacimiento || '';
      if (mailEl) mailEl.value = user.email || '';
      if (telEl) telEl.value = user.telefono || '';
      if (dirEl) dirEl.value = user.direccion || '';

      const btn = document.querySelector('main button[type="button"]');
      if (btn) {
        btn.addEventListener('click', async () => {
          TunaValidator.clearAllErrors(document);
          let ok = true;
          if (!TunaValidator.validatePersonName(nomEl, 'El nombre', 2)) ok = false;
          if (!TunaValidator.validatePersonName(apeEl, 'Los apellidos', 2)) ok = false;
          if (dniEl && !TunaValidator.validateDni(dniEl, false)) ok = false;
          if (fnacEl && !TunaValidator.validateBirthDate(fnacEl, false)) ok = false;
          if (!TunaValidator.validateEmail(mailEl)) ok = false;
          if (!TunaValidator.validatePhone(telEl, false)) ok = false;
          if (!ok) return;

          const res = await TunaDB.users.updateProfileAsync({
            nombre: nomEl.value.trim(),
            apellidos: apeEl.value.trim(),
            dni: dniEl ? dniEl.value.trim().toUpperCase() : '',
            fecha_nacimiento: fnacEl ? fnacEl.value : '',
            direccion: dirEl ? dirEl.value.trim() : '',
            email: mailEl.value.trim(),
            telefono: TunaValidator.getPhoneValue(telEl)
          });
          if (res.success) {
            TunaApp.showToast('Información personal actualizada en MySQL.', 'success');
            setTimeout(() => { window.location.href = 'Cuenta.html'; }, 600);
          } else {
            TunaApp.showToast(res.error || 'No se pudieron actualizar los datos.', 'error');
          }
        });
      }
    }

    if (page === 'CuentaPassword.html') {
      const passInputs = document.querySelectorAll('main input[type="password"]');
      const [curEl, newEl, repEl] = passInputs;
      const btn = document.querySelector('main button[type="button"]');
      if (btn && curEl && newEl && repEl) {
        btn.addEventListener('click', async () => {
          TunaValidator.clearAllErrors(document);
          let ok = true;
          if (!curEl.value) {
            TunaValidator.setFieldError(curEl, 'Introduce tu contraseña actual para verificar tu identidad.');
            ok = false;
          }
          if (!TunaValidator.validateStrongPassword(newEl, 6)) ok = false;
          if (repEl.value !== newEl.value) {
            TunaValidator.setFieldError(repEl, 'La repetición no coincide con la nueva contraseña.');
            ok = false;
          }
          if (!ok) return;

          const res = await TunaDB.users.changePasswordAsync({
            currentPassword: curEl.value,
            newPassword: newEl.value,
            confirmPassword: repEl.value
          });
          if (res.success) {
            TunaApp.showToast('Contraseña cifrada con Bcrypt actualizada en MySQL.', 'success');
            curEl.value = ''; newEl.value = ''; repEl.value = '';
            setTimeout(() => { window.location.href = 'Cuenta.html'; }, 700);
          } else {
            if (res.errors?.currentPassword) TunaValidator.setFieldError(curEl, res.errors.currentPassword);
            TunaApp.showToast(res.error || 'No se pudo cambiar la contraseña.', 'error');
          }
        });
      }
    }
  },

  bindStaticVisitorForms() {
    const page = window.location.pathname.split('/').pop();

    if (page === 'Acceso.html') {
      const notice = document.getElementById('login-switch-notice');
      const current = TunaDB.auth.getCurrentUser();
      const wantsAdmin = new URLSearchParams(window.location.search).get('switch') === 'admin';
      if (notice && (wantsAdmin || current)) {
        notice.style.display = 'block';
        if (current && wantsAdmin) {
          notice.innerHTML = `Tienes sesión abierta como cliente (<strong>${TunaApp.format.esc(current.email)}</strong>). Introduce tus credenciales de <strong>Administrador</strong> para cambiar al Panel de Administración.`;
        } else if (wantsAdmin) {
          notice.innerHTML = `Esta zona requiere permisos de <strong>Administrador</strong>. Inicia sesión con tu cuenta de administrador.`;
        } else if (current) {
          notice.innerHTML = `Sesión activa como <strong>${TunaApp.format.esc(current.email)}</strong> (${TunaApp.format.esc(current.rol)}). Puedes iniciar sesión debajo con otra cuenta si deseas cambiar.`;
        }
      }
    }

    if (page === 'Registro.html') {
      const card = document.querySelector('main section');
      const btn = card?.querySelector('button[type="button"]');
      const priv = card?.querySelector('input[type="checkbox"]');
      if (priv && priv.parentElement) {
        priv.parentElement.innerHTML = `<input type="checkbox" id="reg-privacidad"> <span>Acepto los términos y la <a class="td-underline fw-600" href="PoliticaPrivacidad.html" target="_blank">Política de Privacidad</a></span>`;
      }
      if (btn) btn.addEventListener('click', (e) => this.submitRegisterForm(e, card));
    }

    if (page === 'Formulario.html') {
      const card = document.querySelector('main section');
      const sel = card?.querySelector('select:not(.phone-prefix-select)');
      if (sel && !sel.id) sel.id = 'join-instrument';
      if (sel && sel.options.length <= 1) {
        sel.innerHTML = ['Guitarra', 'Bandurria', 'Laúd', 'Pandero', 'Acordeón', 'Voz', 'Otro']
          .map(i => `<option value="${i}">${i}</option>`).join('');
      }
      const priv = card?.querySelector('input[type="checkbox"]');
      if (priv && priv.parentElement) {
        priv.parentElement.innerHTML = `<input type="checkbox" id="join-privacidad"> <span>Acepto el tratamiento de mis datos según la <a class="td-underline fw-600" href="PoliticaPrivacidad.html" target="_blank">Política de Privacidad</a></span>`;
      }
      const btn = card?.querySelector('button[type="button"]');
      if (btn) btn.addEventListener('click', (e) => this.submitJoinForm(e, card));
    }

    if (page === 'RecuperarContrasena.html') this.initPasswordReset();

    if (page === 'AccesoContratacion.html') {
      // Mantener la fecha del calendario en los enlaces de registro e invitado
      const fecha = new URLSearchParams(window.location.search).get('fecha');
      if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        const q = `fecha=${encodeURIComponent(fecha)}`;
        const guest = document.getElementById('ctr-guest-link');
        if (guest) guest.href = `FormularioContratacion.html?${q}`;
        const reg = document.getElementById('ctr-register-link');
        if (reg) reg.href = `Registro.html?next=${encodeURIComponent(`FormularioContratacion.html?${q}`)}`;
      }
    }

    if (page === 'Contratacion.html') {
      const pubCal = document.getElementById('public-booking-calendar');
      if (pubCal && window.TunaCalendar) {
        TunaCalendar.mount(pubCal, { mode: 'public' });
      }
    }

    if (page === 'FormularioContratacion.html') {
      document.getElementById('contract-contact').hidden = Boolean(TunaDB.auth.getCurrentUser());
      const card = document.getElementById('contract-form-card') || document.querySelector('main section');
      const dateInput = card?.querySelector('input[type="date"]');
      const urlDate = new URLSearchParams(window.location.search).get('fecha');
      if (dateInput && urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) {
        dateInput.value = urlDate;
      }
      const calEl = document.getElementById('booking-calendar-container');
      if (calEl && window.TunaCalendar) {
        this._bookingCalendar = TunaCalendar.mount(calEl, {
          mode: 'booking',
          dateInput,
          initialDate: dateInput?.value || ''
        });
      }
      const priv = card?.querySelector('#ctr-privacidad') || card?.querySelector('input[type="checkbox"]:not(#contract-displacement)');
      if (priv && priv.parentElement) {
        priv.parentElement.innerHTML = `<input type="checkbox" id="ctr-privacidad"> <span>Acepto las condiciones de contratación y la <a class="td-underline fw-600" href="PoliticaPrivacidad.html" target="_blank">Política de Privacidad</a></span>`;
      }
      const addCartBtn = document.getElementById('btn-add-contract-cart');
      if (addCartBtn) addCartBtn.addEventListener('click', (e) => this.addContractToCart(e, card));
      const submitBtn = document.getElementById('btn-submit-contract') || card?.querySelector('button[type="button"]');
      if (submitBtn && submitBtn !== addCartBtn) submitBtn.addEventListener('click', (e) => this.submitContractForm(e, card));
      this.calculateQuote();
    }

    // El aviso se quita al escribir: si se quitara al perder el foco, el botón se movería y se perdería el clic
    document.addEventListener('input', (e) => {
      if (e.target.classList?.contains('input-invalid')) TunaValidator.clearFieldError(e.target);
    });

    // Añadir selector de prefijo telefónico internacional en todos los campos tel
    this.enhancePhoneInputs();

    // Validación AJAX en segundo plano (sin pulsar el botón de envío)
    this.bindBackgroundAjaxValidation();
  },

  enhancePhoneInputs() {
    const PREFIXES = [
      { code: '+34', label: 'ES +34' },
      { code: '+33', label: 'FR +33' },
      { code: '+44', label: 'UK +44' },
      { code: '+351', label: 'PT +351' },
      { code: '+49', label: 'DE +49' },
      { code: '+39', label: 'IT +39' },
      { code: '+1', label: 'US +1' },
      { code: '+52', label: 'MX +52' },
      { code: '+54', label: 'AR +54' },
      { code: '+57', label: 'CO +57' },
    ];

    document.querySelectorAll('main input[type="tel"]').forEach((input) => {
      if (input.closest('.phone-input-group')) return;

      const wrap = document.createElement('div');
      wrap.className = 'phone-input-group';

      const sel = document.createElement('select');
      sel.className = 'phone-prefix-select';
      sel.setAttribute('aria-label', 'Prefijo telefónico');
      sel.innerHTML = PREFIXES.map((p) => `<option value="${p.code}">${p.label}</option>`).join('');

      // Si el teléfono precargado ya incluye un prefijo conocido, seleccionarlo y limpiar el input
      const existing = (input.value || '').trim();
      const matched = PREFIXES.find((p) => existing.startsWith(p.code));
      if (matched) {
        sel.value = matched.code;
        input.value = existing.slice(matched.code.length).trim();
      }

      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(sel);
      wrap.appendChild(input);

      sel.addEventListener('change', () => {
        if (input.value.trim()) {
          input.dispatchEvent(new Event('blur', { bubbles: true }));
        }
      });
    });
  },

  bindBackgroundAjaxValidation() {
    const page = window.location.pathname.split('/').pop() || '';
    const contextMap = {
      'Registro.html': 'register',
      'Acceso.html': 'login',
      'AccesoPedido.html': 'login',
      'AccesoContratacion.html': 'login',
      'Formulario.html': 'join',
      'FormularioContratacion.html': 'contract',
      'DireccionEnvio.html': 'shipping',
      'CuentaDatos.html': 'profile',
      'CuentaPassword.html': 'profile',
    };
    const context = contextMap[page] || 'generic';
    if (context === 'generic') return;

    const inferField = (el) => {
      const id = (el.id || el.name || '').toLowerCase();
      const type = (el.type || '').toLowerCase();
      const ph = (el.placeholder || '').toLowerCase();
      if (type === 'email' || id.includes('email') || id.includes('correo')) return 'email';
      if (type === 'tel' || id.includes('tel') || id.includes('phone') || ph.includes('600')) return 'telefono';
      if (id.includes('dni') || id.includes('nif')) return 'dni';
      if (id.includes('fnac') || id.includes('nacim')) return 'fecha_nacimiento';
      if (id.includes('direccion') || id.includes('address')) return 'direccion';
      if (type === 'date' || id.includes('fecha') || id.includes('date')) return 'fecha';
      if (id.includes('cp') || id.includes('postal') || ph.includes('0400')) return 'cp';
      if (id.includes('apellido')) return 'apellidos';
      if (id.includes('nombre') || id.includes('name')) return 'nombre';
      if (type === 'password') {
        if (id.includes('confirm') || id.includes('repeat') || ph.includes('repite') || ph.includes('confirma')) return 'confirmPassword';
        if (context === 'login' || id.includes('current') || id.includes('actual')) return null;
        return 'password';
      }
      return null;
    };

    const runAjaxCheck = async (el, field) => {
      const value = field === 'telefono' ? TunaValidator.getPhoneValue(el) : (el.value || '').trim();
      if (!value) {
        TunaValidator.clearFieldError(el);
        return;
      }

      if (field === 'confirmPassword') {
        const scope = el.closest('form, section') || document;
        const pwds = [...scope.querySelectorAll('input[type="password"]')];
        const primary = pwds.find((p) => p !== el && !(p.id || '').toLowerCase().includes('current') && !(p.id || '').toLowerCase().includes('actual'));
        if (primary && primary.value !== el.value) {
          TunaValidator.setFieldError(el, 'Las contraseñas no coinciden.');
        } else if (primary && el.value.length >= 6) {
          TunaValidator.setFieldValid(el, 'Las contraseñas coinciden');
        }
        return;
      }

      const seq = String((Number(el.dataset.ajaxSeq || 0) + 1));
      el.dataset.ajaxSeq = seq;
      TunaValidator.setFieldValidating(el);

      try {
        const res = await TunaDB.request('auth', 'validateField', { field, value, context }, 'POST');
        if (el.dataset.ajaxSeq !== seq) return; // descartar respuestas antiguas
        if (res.success && res.valid) {
          TunaValidator.setFieldValid(el, res.message || 'Correcto');
        } else if (res.error) {
          TunaValidator.setFieldError(el, res.error);
        }
      } catch (_) {
        if (el.dataset.ajaxSeq === seq) TunaValidator.clearFieldError(el);
      }
    };

    // Al pulsar un botón, el campo pierde el foco y su aviso («Validando…», «Las contraseñas coinciden»)
    // empujaría el botón hacia abajo antes de soltar el ratón: el clic se perdería. Por eso, mientras
    // se está pulsando un botón o enlace, la comprobación se aplaza hasta que termina el clic.
    // Si lo pulsado es el botón de envío, las comprobaciones aplazadas se descartan: el envío ya valida
    // todo, y una petición AJAX simultánea al login o registro podría pisar la cookie de sesión nueva.
    let pointerOnControl = false;
    let pointerOnSubmit = false;
    const deferred = [];
    const flushDeferred = () => {
      pointerOnControl = false;
      if (pointerOnSubmit) {
        deferred.length = 0;
        return;
      }
      setTimeout(() => deferred.splice(0).forEach((fn) => fn()), 0);
    };
    document.addEventListener('pointerdown', (e) => {
      pointerOnControl = Boolean(e.target.closest?.('button, a, [role="button"], input[type="submit"], label'));
      pointerOnSubmit = Boolean(e.target.closest?.('button[type="submit"], input[type="submit"], main .btn-primary'));
    }, true);
    document.addEventListener('pointerup', () => { if (pointerOnControl) flushDeferred(); }, true);
    document.addEventListener('pointercancel', () => { if (pointerOnControl) flushDeferred(); }, true);
    const runWhenSafe = (fn) => (pointerOnControl ? deferred.push(fn) : fn());

    document.querySelectorAll('main input').forEach((el) => {
      const field = inferField(el);
      if (!field) return;

      let debounceTimer = null;
      el.addEventListener('input', () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => runWhenSafe(() => runAjaxCheck(el, field)), 420);
      });
      el.addEventListener('blur', () => {
        clearTimeout(debounceTimer);
        runWhenSafe(() => runAjaxCheck(el, field));
      });
    });
  }
};

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('quote-total-price')) {
    TunaForms.calculateQuote();
  }
  TunaForms.bindAccountPages();
  TunaForms.bindStaticVisitorForms();
});
