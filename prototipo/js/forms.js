/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Validación y Filtrado de Formularios con Mensajes Orientativos + Conexión MySQL (forms.js)
 */

const TunaValidator = {
  _PROVINCE_PREFIX: {
    'alava': '01', 'araba': '01', 'albacete': '02', 'alicante': '03', 'alacant': '03',
    'almeria': '04', 'avila': '05', 'badajoz': '06', 'baleares': '07', 'illes balears': '07', 'islas baleares': '07',
    'barcelona': '08', 'burgos': '09', 'caceres': '10', 'cadiz': '11', 'castellon': '12', 'castello': '12',
    'ciudad real': '13', 'cordoba': '14', 'a coruna': '15', 'la coruna': '15', 'coruna': '15',
    'cuenca': '16', 'girona': '17', 'gerona': '17', 'granada': '18', 'guadalajara': '19',
    'gipuzkoa': '20', 'guipuzcoa': '20', 'huelva': '21', 'huesca': '22', 'jaen': '23',
    'leon': '24', 'lleida': '25', 'lerida': '25', 'la rioja': '26', 'rioja': '26',
    'lugo': '27', 'madrid': '28', 'malaga': '29', 'murcia': '30', 'navarra': '31',
    'ourense': '32', 'orense': '32', 'asturias': '33', 'palencia': '34', 'las palmas': '35',
    'pontevedra': '36', 'salamanca': '37', 'santa cruz de tenerife': '38', 'tenerife': '38',
    'cantabria': '39', 'segovia': '40', 'sevilla': '41', 'soria': '42', 'tarragona': '43',
    'teruel': '44', 'toledo': '45', 'valencia': '46', 'valladolid': '47', 'bizkaia': '48', 'vizcaya': '48',
    'zamora': '49', 'zaragoza': '50', 'ceuta': '51', 'melilla': '52'
  },

  _WEAK_PASSWORDS: new Set([
    'password1', 'password12', 'password123', '123456a', '1234567a', '12345678a',
    'a123456', 'qwerty1', 'qwerty12', 'qwerty123', 'abc123', 'abc1234', 'abc12345',
    '111111a', '000000a', 'admin123', 'cliente123', 'almeria1', 'espana1', 'españa1',
    'contrasena1', 'contraseña1', 'welcome1', 'letmein1'
  ]),

  _hintAnchor(inputEl) {
    if (inputEl?.type === 'checkbox' && inputEl.parentElement?.tagName === 'LABEL') {
      return inputEl.parentElement;
    }
    return inputEl?.closest?.('.phone-input-group') || inputEl;
  },

  localTodayIso() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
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
    if (val.length > 254) {
      this.setFieldError(inputEl, 'El correo electrónico no puede superar los 254 caracteres.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) {
      this.setFieldError(inputEl, 'Formato de correo no válido: incluye usuario, @ y dominio (ej. nombre@ual.es).');
      return false;
    }
    this.clearFieldError(inputEl);
    return true;
  },

  validatePersonName(inputEl, label = 'Este campo', min = 2, max = 120) {
    const val = (inputEl?.value || '').trim();
    const isPlural = /^(los|las)\b/i.test(label.trim());
    const verbTener = isPlural ? 'deben tener' : 'debe tener';
    const verbSuperar = isPlural ? 'no pueden superar' : 'no puede superar';
    const verbAdmitir = isPlural ? 'solo admiten' : 'solo admite';

    if (val.length < min || !/\p{L}.*\p{L}/u.test(val)) {
      this.setFieldError(inputEl, `${label} ${verbTener} al menos ${min} letras reales (ej. Marta Gil).`);
      return false;
    }
    if (val.length > max) {
      this.setFieldError(inputEl, `${label} ${verbSuperar} los ${max} caracteres.`);
      return false;
    }
    if (!/^[\p{L}\s'\u2019\-.]+$/u.test(val)) {
      this.setFieldError(inputEl, `${label} ${verbAdmitir} letras, espacios, guiones o apóstrofos, sin números ni símbolos.`);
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

  validatePostalCode(inputEl, provinceEl = null) {
    const val = (inputEl?.value || '').trim();
    if (!/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(val)) {
      this.setFieldError(inputEl, 'El código postal debe tener exactamente 5 cifras españolas (ej. 04001 para Almería).');
      return false;
    }
    const provInput = provinceEl || inputEl?.closest?.('form, section')?.querySelector('#ship-province, [name="province"]');
    const provRaw = (provInput?.value || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (provRaw && this._PROVINCE_PREFIX[provRaw] && !val.startsWith(this._PROVINCE_PREFIX[provRaw])) {
      this.setFieldError(inputEl, `El código postal ${val} no corresponde a la provincia indicada (${provInput.value.trim()} empieza por ${this._PROVINCE_PREFIX[provRaw]}).`);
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
    if (val.length > 72) {
      this.setFieldError(inputEl, 'La contraseña no puede superar los 72 caracteres.');
      return false;
    }
    if (!/[A-Za-z]/.test(val) || !/\d/.test(val)) {
      this.setFieldError(inputEl, 'Añade al menos una letra y un número para proteger tu cuenta (ej. Tuna2026).');
      return false;
    }
    if (this._WEAK_PASSWORDS.has(val.trim().toLowerCase())) {
      this.setFieldError(inputEl, 'Esa contraseña es demasiado común y fácil de adivinar. Elige una combinación más segura.');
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
    const serviceType = document.getElementById('contract-service-type')?.value || '';
    const durationVal = document.getElementById('contract-duration')?.value || '';
    const tunoVal = document.getElementById('contract-tunos')?.value || '';
    const displacement = document.getElementById('contract-displacement')?.checked ? 50 : 0;

    const totalEl = document.getElementById('quote-total-price');
    const breakdownEl = document.getElementById('quote-breakdown');

    if (!serviceType || !durationVal || !tunoVal) {
      if (totalEl) totalEl.textContent = '—';
      if (breakdownEl) {
        breakdownEl.textContent = 'Selecciona tipo de evento, duración y número de tunos para calcular el presupuesto.';
      }
      return 0;
    }

    const durationHours = parseInt(durationVal, 10);
    const tunoCount = parseInt(tunoVal, 10);

    let baseRate = 180;
    if (serviceType === 'boda') baseRate = 220;
    else if (serviceType === 'academico') baseRate = 200;
    else if (serviceType === 'certamen') baseRate = 300;

    const hourlyExtra = Math.max(0, durationHours - 1) * 70;
    const tunoExtra = Math.max(0, tunoCount - 4) * 25;
    const total = baseRate + hourlyExtra + tunoExtra + displacement;

    if (totalEl) {
      totalEl.textContent = (window.TunaApp?.format?.money)
        ? TunaApp.format.money(total)
        : (total.toFixed(2).replace('.', ',') + ' €');
    }
    if (breakdownEl) {
      breakdownEl.innerHTML = `Tarifa base: ${baseRate} € · Horas adicionales: ${hourlyExtra} € · Músicos adicionales: ${tunoExtra} € ${displacement > 0 ? '· Desplazamiento provincia: 50 €' : ''}`;
    }
    return total;
  },

  _bindEnterToSubmit(scope, handler) {
    if (!scope || typeof handler !== 'function') return;
    scope.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const tag = (e.target?.tagName || '').toUpperCase();
      if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A') return;
      e.preventDefault();
      handler(e);
    });
  },

  collectAndValidateContract(containerScope) {
    const root = containerScope || document;
    TunaValidator.clearAllErrors(root);

    const serviceEl  = root.querySelector('#contract-service-type') || root.querySelector('select');
    const dateEl     = root.querySelector('#contract-date') || root.querySelector('input[type="date"]');
    const timeEl     = root.querySelector('#contract-time') || root.querySelector('input[type="time"]');
    const durationEl = root.querySelector('#contract-duration');
    const tunosEl    = root.querySelector('#contract-tunos');
    const guestsEl   = root.querySelector('#contract-guests') || root.querySelector('input[type="number"]');
    const locEl      = root.querySelector('#contract-location') || root.querySelector('input[placeholder*="Dirección"], input[placeholder*="localidad"], input[placeholder*="Lugar"]');
    const notesEl    = root.querySelector('#contract-notes') || root.querySelector('textarea');
    const privCheck  = root.querySelector('#ctr-privacidad') || root.querySelector('input[type="checkbox"]:not(#contract-displacement)');

    let valid = true;
    const todayIso = TunaValidator.localTodayIso();
    const todayHuman = window.TunaApp?.format?.date ? TunaApp.format.date(todayIso) : todayIso;

    if (serviceEl && !serviceEl.value) {
      TunaValidator.setFieldError(serviceEl, 'Selecciona el tipo de evento.');
      valid = false;
    }
    if (dateEl) {
      if (!dateEl.value || dateEl.value < todayIso) {
        TunaValidator.setFieldError(dateEl, `Selecciona una fecha válida a partir de hoy (${todayHuman}).`);
        valid = false;
      } else if (dateEl.max && dateEl.value > dateEl.max) {
        const maxHuman = window.TunaApp?.format?.date ? TunaApp.format.date(dateEl.max) : dateEl.max;
        TunaValidator.setFieldError(dateEl, `Solo aceptamos solicitudes con un máximo de 2 años de antelación (hasta el ${maxHuman}).`);
        valid = false;
      } else if (window.TunaCalendar && this._bookingCalendar?.isDateBooked?.(dateEl.value)) {
        TunaValidator.setFieldError(dateEl, 'Esa fecha ya está reservada. Selecciona otro día libre en el calendario.');
        valid = false;
      }
    }
    if (timeEl) {
      const tVal = (timeEl.value || '').trim();
      if (!tVal || !/^([01]\d|2[0-3]):[0-5]\d$/.test(tVal)) {
        TunaValidator.setFieldError(timeEl, 'Indica una hora válida entre 08:00 y 01:59 (ej. 20:30).');
        valid = false;
      } else {
        const [hh, mm] = tVal.split(':').map(Number);
        if (hh >= 2 && hh < 8) {
          TunaValidator.setFieldError(timeEl, 'No realizamos actuaciones de madrugada entre las 02:00 y las 07:59.');
          valid = false;
        } else if (dateEl?.value === todayIso) {
          const now = new Date();
          const nowMinutes = now.getHours() * 60 + now.getMinutes();
          if ((hh * 60 + mm) <= nowMinutes) {
            TunaValidator.setFieldError(timeEl, 'Para una actuación hoy, selecciona una hora posterior a la actual.');
            valid = false;
          }
        }
      }
    }
    if (durationEl && !durationEl.value) {
      TunaValidator.setFieldError(durationEl, 'Selecciona la duración estimada de la actuación.');
      valid = false;
    }
    if (tunosEl && !tunosEl.value) {
      TunaValidator.setFieldError(tunosEl, 'Selecciona el número de tunos.');
      valid = false;
    }
    if (locEl) {
      const locTrim = locEl.value.trim();
      if (locTrim.length < 3) {
        TunaValidator.setFieldError(locEl, 'Indica el lugar o dirección del evento (mínimo 3 caracteres, ej. Hotel Catedral Almería).');
        valid = false;
      } else if (locTrim.length > 200) {
        TunaValidator.setFieldError(locEl, 'El lugar del evento no puede superar los 200 caracteres.');
        valid = false;
      }
    }
    if (notesEl && notesEl.value.trim().length > 1000) {
      TunaValidator.setFieldError(notesEl, 'Las observaciones no pueden superar los 1.000 caracteres.');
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
      if (!TunaValidator.validatePersonName(contact[0], 'Tu nombre y apellidos', 3, 120)) valid = false;
      if (!TunaValidator.validateEmail(contact[1])) valid = false;
      if (!TunaValidator.validatePhone(contact[2], true)) valid = false;
    } else if (!user.telefono && contact[2]) {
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
    const rawService = serviceEl?.value || 'boda';
    const normalizedService = rawService === 'evento' ? 'privado' : rawService;
    const serviceLabel = serviceEl?.options?.[serviceEl.selectedIndex]?.textContent?.trim() || 'Actuación';
    const resolvedPhone = user
      ? (user.telefono || (contact[2] ? TunaValidator.getPhoneValue(contact[2]) : ''))
      : TunaValidator.getPhoneValue(contact[2]);
    const payload = {
      service: normalizedService,
      serviceLabel,
      date: dateEl?.value || todayIso,
      time: timeEl?.value || '20:00',
      guests: (guestsEl && guestsEl.value !== '') ? parseInt(guestsEl.value, 10) : null,
      hours: parseInt(document.getElementById('contract-duration')?.value || '1', 10),
      musicians: parseInt(document.getElementById('contract-tunos')?.value || '6', 10),
      displacement: Boolean(document.getElementById('contract-displacement')?.checked),
      location: locEl?.value.trim() || 'Almería Capital',
      price: (window.TunaApp?.format?.money) ? TunaApp.format.money(totalPrice) : (totalPrice.toFixed(2).replace('.', ',') + ' €'),
      numericPrice: totalPrice,
      notes: notesEl?.value.trim() || '',
      clientName: user ? `${user.nombre} ${user.apellidos || ''}`.trim() : contact[0].value.trim(),
      email: user ? user.email : contact[1].value.trim(),
      phone: resolvedPhone,
      privacidad: true
    };
    return { payload, dateEl };
  },

  addContractToCart(event, containerScope) {
    if (event) event.preventDefault();
    const collected = this.collectAndValidateContract(containerScope);
    if (!collected) return;
    const cartApi = window.TunaCart || (typeof TunaCart !== 'undefined' ? TunaCart : null);
    if (!cartApi) {
      TunaApp.showToast('El módulo de cesta no está disponible en esta página.', 'error');
      return;
    }

    const { payload } = collected;
    const fechaEs = TunaApp.format.date(payload.date);
    cartApi.addItem({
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
    const root = containerScope || document;
    const submitBtn = document.getElementById('btn-submit-contract') || root.querySelector('button.btn-primary');
    if (submitBtn?.disabled) return;

    const collected = this.collectAndValidateContract(containerScope);
    if (!collected) return;
    const { payload, dateEl } = collected;

    if (submitBtn) submitBtn.disabled = true;
    let res;
    try {
      res = await TunaDB.contracts.createAsync(payload);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }

    if (!res.success) {
      if (res.errors?.date && dateEl) TunaValidator.setFieldError(dateEl, res.errors.date);
      if (res.errors?.time) {
        const timeEl = root.querySelector('#contract-time');
        if (timeEl) TunaValidator.setFieldError(timeEl, res.errors.time);
      }
      TunaApp.showToast(res.error || 'Revisa los datos del formulario.', 'error');
      return;
    }

    // Limpiar la fecha del input antes de refrescar el calendario para no disparar el aviso de fecha ocupada sobre la propia reserva
    if (dateEl) dateEl.value = '';
    if (Array.isArray(res.bookedDates)) {
      TunaDB.state.bookedDates = res.bookedDates;
      this._bookingCalendar?.refresh?.();
    }

    const contractId = res.contract?.id || 'CTR';
    const esc = TunaApp.format.esc;
    const fechaEs = TunaApp.format.date(payload.date);
    const quoteMoney = TunaApp.format.money(res.contract?.numericPrice ?? payload.numericPrice);
    const isLogged = Boolean(TunaDB.auth.getCurrentUser());

    TunaApp.showToast(`Solicitud registrada (${contractId}). Fecha reservada correctamente.`, 'success');

    const card = document.getElementById('contract-form-card') || (root !== document ? root : null);
    if (card) {
      card.innerHTML = `
        <div class="p-16 bg-soft border-line rounded-12 d-flex flex-column gap-12" role="status" aria-live="polite">
          <div class="d-flex items-center gap-12 flex-wrap">
            <span class="badge-estado badge-estado--ok">Solicitud recibida</span>
            <strong class="fs-18 c-ink">Referencia: ${esc(contractId)}</strong>
          </div>
          <p class="m-0 fs-14 c-ink-2">Hemos registrado tu solicitud de actuación y reservado la fecha en nuestra agenda. Nos pondremos en contacto contigo muy pronto para confirmar todos los detalles.</p>
          <div class="bg-card border-line rounded-8 p-14 d-grid cols-2 gap-12 rejilla-movil fs-13">
            <div><span class="c-muted d-block fs-11">Evento</span><strong>${esc(payload.serviceLabel)}</strong></div>
            <div><span class="c-muted d-block fs-11">Fecha y hora</span><strong>${esc(fechaEs)} · ${esc(payload.time)} h</strong></div>
            <div><span class="c-muted d-block fs-11">Lugar</span><strong>${esc(payload.location)}</strong></div>
            <div><span class="c-muted d-block fs-11">Presupuesto estimado</span><strong class="c-accent">${esc(quoteMoney)}</strong></div>
          </div>
          <p class="m-0 fs-12 c-muted">Para cualquier consulta urgente puedes llamarnos al <a class="fw-600 td-underline" href="tel:685995510">685 99 55 10</a> indicando el código <strong>${esc(contractId)}</strong>.</p>
          <div class="d-flex gap-12 flex-wrap mt-4">
            ${isLogged ? `<a class="btn btn-primary" href="../cliente/Contratos.html">Ver en Mis contrataciones</a>` : `<a class="btn btn-primary" href="Contratacion.html">Volver a Contratación</a>`}
            <a class="btn btn-outline" href="FormularioContratacion.html">Solicitar otra fecha</a>
            <a class="btn btn-outline" href="index.html">Ir al inicio</a>
          </div>
        </div>
      `;
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  },

  async submitJoinForm(event, containerScope) {
    if (event) event.preventDefault();
    const root = containerScope || document;
    const submitBtn = root.querySelector('button.btn-primary, button[type="button"]');
    if (submitBtn?.disabled) return;

    TunaValidator.clearAllErrors(root);

    const nameEl  = root.querySelector('#join-name') || root.querySelector('input[type="text"]');
    const emailEl = root.querySelector('#join-email') || root.querySelector('input[type="email"]');
    const telEl   = root.querySelector('#join-phone') || root.querySelector('input[type="tel"]');
    const instEl  = root.querySelector('#join-instrument') || root.querySelector('select:not(.phone-prefix-select)');
    const expEl   = root.querySelector('textarea');
    const privEl  = root.querySelector('input[type="checkbox"]');

    let ok = true;
    if (nameEl && !TunaValidator.validatePersonName(nameEl, 'Tu nombre y apellidos', 3, 120)) ok = false;
    if (emailEl && !TunaValidator.validateEmail(emailEl)) ok = false;
    if (telEl && !TunaValidator.validatePhone(telEl, false)) ok = false;
    if (expEl && expEl.value.trim().length > 1000) {
      TunaValidator.setFieldError(expEl, 'La experiencia musical no puede superar los 1.000 caracteres.');
      ok = false;
    }
    if (privEl && !privEl.checked) {
      TunaValidator.setFieldError(privEl.parentElement, 'Debes aceptar la Política de Privacidad para enviar tus datos personales.');
      ok = false;
    }

    if (!ok) {
      root.querySelector('.input-invalid')?.focus();
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    let res;
    try {
      res = await TunaDB.members.applyJoinAsync({
        nombre: nameEl?.value.trim() || 'Aspirante',
        email: emailEl?.value.trim() || 'aspirante@ual.es',
        telefono: TunaValidator.getPhoneValue(telEl),
        instrumento: instEl?.value || 'Guitarra',
        experiencia: expEl?.value.trim() || '',
        privacidad: true
      });
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }

    if (!res.success) {
      TunaApp.showToast(res.error || 'Error al registrar la solicitud.', 'error');
      return;
    }

    const applicantName = nameEl?.value.trim() || '';
    TunaApp.showToast(`¡Solicitud enviada (#${res.applicationId})! Te esperamos en el Edificio CAE.`, 'success');

    let successBox = document.getElementById('join-success-banner');
    if (!successBox && root !== document) {
      successBox = document.createElement('div');
      successBox.id = 'join-success-banner';
      successBox.className = 'p-14 bg-soft border-line rounded-8 fs-13 c-ink';
      successBox.setAttribute('role', 'status');
      root.insertBefore(successBox, root.firstChild);
    }
    if (successBox) {
      successBox.style.display = 'block';
      successBox.innerHTML = `
        <strong class="c-accent d-block mb-4">✓ Solicitud registrada (#${TunaApp.format.esc(String(res.applicationId))})</strong>
        Gracias${applicantName ? `, <strong>${TunaApp.format.esc(applicantName)}</strong>` : ''}. Hemos recibido tus datos y avisado a la Tuna. Puedes pasarte también por nuestros ensayos en el <strong>Edificio CAE (Universidad de Almería)</strong> los martes (20:00–22:00) y jueves (19:00–21:00).
      `;
      successBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (nameEl) nameEl.value = '';
    if (emailEl) emailEl.value = '';
    if (telEl) telEl.value = '';
    if (expEl) expEl.value = '';
    if (privEl) privEl.checked = false;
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
    if (!TunaValidator.validatePersonName(nombreEl, 'El nombre', 2, 80)) ok = false;
    if (!TunaValidator.validatePersonName(apellidosEl, 'Los apellidos', 2, 120)) ok = false;
    if (dniEl && !TunaValidator.validateDni(dniEl, true)) ok = false;
    if (fnacEl && !TunaValidator.validateBirthDate(fnacEl, true)) ok = false;
    if (!TunaValidator.validateEmail(emailEl)) ok = false;
    if (!TunaValidator.validatePhone(telEl, true)) ok = false;
    if (dirEl) {
      const dirTrim = dirEl.value.trim();
      if (dirTrim.length < 5) {
        TunaValidator.setFieldError(dirEl, 'Introduce tu dirección fiscal completa para la factura.');
        ok = false;
      } else if (dirTrim.length > 200) {
        TunaValidator.setFieldError(dirEl, 'La dirección fiscal no puede superar los 200 caracteres.');
        ok = false;
      }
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

    const submitBtn = root.querySelector('button.btn-primary, button[type="button"]');
    if (submitBtn) submitBtn.disabled = true;
    let res;
    try {
      res = await TunaDB.auth.registerAsync({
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
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }

    if (res.success) {
      TunaApp.showToast(`Cuenta creada para ${res.user.nombre}`, 'success');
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
    this._bindEnterToSubmit(el('reset-request'), () => el('reset-send').click());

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
    this._bindEnterToSubmit(el('reset-confirm'), () => el('reset-save').click());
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
        const saveProfile = async () => {
          if (btn.disabled) return;
          TunaValidator.clearAllErrors(document);
          let ok = true;
          if (!TunaValidator.validatePersonName(nomEl, 'El nombre', 2, 80)) ok = false;
          if (!TunaValidator.validatePersonName(apeEl, 'Los apellidos', 2, 120)) ok = false;
          if (dniEl && !TunaValidator.validateDni(dniEl, false)) ok = false;
          if (fnacEl && !TunaValidator.validateBirthDate(fnacEl, false)) ok = false;
          if (!TunaValidator.validateEmail(mailEl)) ok = false;
          if (!TunaValidator.validatePhone(telEl, false)) ok = false;
          if (dirEl && dirEl.value.trim().length > 200) {
            TunaValidator.setFieldError(dirEl, 'La dirección fiscal no puede superar los 200 caracteres.');
            ok = false;
          }
          if (!ok) return;

          const profilePayload = {
            nombre: nomEl.value.trim(),
            apellidos: apeEl.value.trim(),
            email: mailEl.value.trim(),
            telefono: TunaValidator.getPhoneValue(telEl)
          };
          if (dniEl) profilePayload.dni = dniEl.value.trim().toUpperCase();
          if (fnacEl) profilePayload.fecha_nacimiento = fnacEl.value;
          if (dirEl) profilePayload.direccion = dirEl.value.trim();

          btn.disabled = true;
          let res;
          try {
            res = await TunaDB.users.updateProfileAsync(profilePayload);
          } finally {
            btn.disabled = false;
          }
          if (res.success) {
            TunaApp.showToast('Información personal actualizada correctamente.', 'success');
            setTimeout(() => { window.location.href = 'Cuenta.html'; }, 600);
          } else {
            if (res.errors?.email && mailEl) TunaValidator.setFieldError(mailEl, res.errors.email);
            if (res.errors?.dni && dniEl) TunaValidator.setFieldError(dniEl, res.errors.dni);
            TunaApp.showToast(res.error || 'No se pudieron actualizar los datos.', 'error');
          }
        };
        btn.addEventListener('click', saveProfile);
        this._bindEnterToSubmit(document.querySelector('main section'), saveProfile);
      }
    }

    if (page === 'CuentaPassword.html') {
      const passInputs = document.querySelectorAll('main input[type="password"]');
      const [curEl, newEl, repEl] = passInputs;
      if (curEl && !curEl.id) curEl.id = 'pwd-current';
      if (newEl && !newEl.id) newEl.id = 'pwd-new';
      if (repEl && !repEl.id) repEl.id = 'pwd-confirm';
      const btn = document.querySelector('main button[type="button"]');
      if (btn && curEl && newEl && repEl) {
        const savePassword = async () => {
          if (btn.disabled) return;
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

          btn.disabled = true;
          let res;
          try {
            res = await TunaDB.users.changePasswordAsync({
              currentPassword: curEl.value,
              newPassword: newEl.value,
              confirmPassword: repEl.value
            });
          } finally {
            btn.disabled = false;
          }
          if (res.success) {
            TunaApp.showToast('Contraseña actualizada correctamente.', 'success');
            curEl.value = ''; newEl.value = ''; repEl.value = '';
            setTimeout(() => { window.location.href = 'Cuenta.html'; }, 700);
          } else {
            if (res.errors?.currentPassword) TunaValidator.setFieldError(curEl, res.errors.currentPassword);
            TunaApp.showToast(res.error || 'No se pudo cambiar la contraseña.', 'error');
          }
        };
        btn.addEventListener('click', savePassword);
        this._bindEnterToSubmit(document.querySelector('main section'), savePassword);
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
      if (btn) {
        btn.addEventListener('click', (e) => this.submitRegisterForm(e, card));
        this._bindEnterToSubmit(card, (e) => this.submitRegisterForm(e, card));
      }
    }

    if (page === 'Formulario.html') {
      const card = document.querySelector('main section');
      const sel = card?.querySelector('select:not(.phone-prefix-select)');
      if (sel && !sel.id) sel.id = 'join-instrument';
      if (sel) {
        const baseInstruments = ['Guitarra', 'Bandurria', 'Laúd', 'Pandero', 'Acordeón', 'Voz'];
        const dynamicInstruments = (TunaDB.members?.getAll?.() || [])
          .map((m) => (m.instrument || '').trim())
          .filter((inst) => inst && !baseInstruments.includes(inst) && inst !== 'Otro');
        const allInstruments = [...baseInstruments, ...new Set(dynamicInstruments), 'Otro'];
        sel.innerHTML = allInstruments.map((i) => `<option value="${TunaApp.format.esc(i)}">${TunaApp.format.esc(i)}</option>`).join('');
      }
      const priv = card?.querySelector('input[type="checkbox"]');
      if (priv && priv.parentElement) {
        priv.parentElement.innerHTML = `<input type="checkbox" id="join-privacidad"> <span>Acepto el tratamiento de mis datos según la <a class="td-underline fw-600" href="PoliticaPrivacidad.html" target="_blank">Política de Privacidad</a></span>`;
      }
      const btn = card?.querySelector('button[type="button"]');
      if (btn) {
        btn.addEventListener('click', (e) => this.submitJoinForm(e, card));
        this._bindEnterToSubmit(card, (e) => this.submitJoinForm(e, card));
      }
    }

    if (page === 'RecuperarContrasena.html') this.initPasswordReset();

    if (page === 'AccesoContratacion.html') {
      // Mantener la fecha del calendario y/o tipo de servicio en los enlaces de registro e invitado
      const params = new URLSearchParams(window.location.search);
      const forward = new URLSearchParams();
      const fecha = params.get('fecha');
      const servicio = params.get('servicio');
      if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) forward.set('fecha', fecha);
      if (servicio && ['serenata', 'boda', 'privado', 'evento', 'academico', 'certamen'].includes(servicio)) {
        forward.set('servicio', servicio === 'evento' ? 'privado' : servicio);
      }
      const qs = forward.toString();
      if (qs) {
        const guest = document.getElementById('ctr-guest-link');
        if (guest) guest.href = `FormularioContratacion.html?${qs}`;
        const reg = document.getElementById('ctr-register-link');
        if (reg) reg.href = `Registro.html?next=${encodeURIComponent(`FormularioContratacion.html?${qs}`)}`;
      }
    }

    if (page === 'Contratacion.html') {
      const pubCal = document.getElementById('public-booking-calendar');
      if (pubCal && window.TunaCalendar) {
        TunaCalendar.mount(pubCal, { mode: 'public' });
      }
    }

    if (page === 'FormularioContratacion.html') {
      const currentUser = TunaDB.auth.getCurrentUser();
      const contactBox = document.getElementById('contract-contact');
      if (contactBox) {
        if (!currentUser) {
          contactBox.hidden = false;
        } else if (!currentUser.telefono) {
          // Si el cliente registrado no tiene teléfono guardado en su perfil, pedir solo el teléfono
          contactBox.hidden = false;
          const nameWrap = document.getElementById('contract-name')?.closest('.campo');
          const emailWrap = document.getElementById('contract-email')?.closest('.campo');
          if (nameWrap) nameWrap.hidden = true;
          if (emailWrap) emailWrap.hidden = true;
        } else {
          contactBox.hidden = true;
        }
      }
      const card = document.getElementById('contract-form-card') || document.querySelector('main section');
      const urlParams = new URLSearchParams(window.location.search);
      const dateInput = card?.querySelector('input[type="date"]');
      const urlDate = urlParams.get('fecha');
      if (dateInput && urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) {
        dateInput.value = urlDate;
      }
      const serviceSelect = document.getElementById('contract-service-type');
      const urlService = urlParams.get('servicio');
      if (serviceSelect && urlService) {
        const mapped = urlService === 'evento' ? 'privado' : urlService;
        if ([...serviceSelect.options].some((o) => o.value === mapped)) {
          serviceSelect.value = mapped;
        }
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
      if (submitBtn && submitBtn !== addCartBtn) {
        submitBtn.addEventListener('click', (e) => this.submitContractForm(e, card));
        this._bindEnterToSubmit(card, (e) => this.submitContractForm(e, card));
      }
      this.calculateQuote();
    }

    // El aviso se quita al escribir o cambiar selección (incluidas casillas de privacidad envueltas en <label>)
    document.addEventListener('input', (e) => {
      if (e.target.classList?.contains('input-invalid')) TunaValidator.clearFieldError(e.target);
    });
    document.addEventListener('change', (e) => {
      if (e.target.classList?.contains('input-invalid')) TunaValidator.clearFieldError(e.target);
      if (e.target.type === 'checkbox' && e.target.parentElement?.classList?.contains('input-invalid')) {
        TunaValidator.clearFieldError(e.target.parentElement);
      }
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

    document.querySelectorAll('main input[type="tel"]').forEach((input, idx) => {
      if (input.closest('.phone-input-group')) return;

      if (!input.id) input.id = `tuna-tel-${idx + 1}`;

      // Si el input está envuelto en <label class="campo">, convertir ese contenedor en <div class="campo">
      // y vincular explícitamente su etiqueta al <input type="tel"> para que:
      // 1) Al pulsar "Teléfono" el foco vaya al número y no al desplegable de prefijo
      // 2) Los lectores de pantalla anuncien el nombre del campo teléfono
      // 3) No quede un <div> ni dos controles dentro de un <label> (HTML5 válido)
      let labelText = input.getAttribute('aria-label') || '';
      const outerLabel = input.closest('label');
      if (outerLabel) {
        const etiquetaSpan = outerLabel.querySelector('.etiqueta');
        labelText = (etiquetaSpan ? etiquetaSpan.textContent : outerLabel.textContent || '').replace(/\s+/g, ' ').trim();
        const fieldDiv = document.createElement('div');
        for (const attr of outerLabel.attributes) {
          if (attr.name !== 'for') fieldDiv.setAttribute(attr.name, attr.value);
        }
        while (outerLabel.firstChild) {
          fieldDiv.appendChild(outerLabel.firstChild);
        }
        if (etiquetaSpan) {
          const explicitLabel = document.createElement('label');
          explicitLabel.className = etiquetaSpan.className;
          explicitLabel.setAttribute('for', input.id);
          explicitLabel.innerHTML = etiquetaSpan.innerHTML;
          etiquetaSpan.replaceWith(explicitLabel);
        }
        outerLabel.replaceWith(fieldDiv);
      } else {
        const explicit = document.querySelector(`label[for="${CSS.escape(input.id)}"]`) || input.parentElement?.querySelector('label');
        if (explicit) {
          if (!explicit.getAttribute('for')) explicit.setAttribute('for', input.id);
          labelText = (explicit.textContent || '').replace(/\s+/g, ' ').trim();
        }
      }

      if (!input.getAttribute('aria-label')) {
        input.setAttribute('aria-label', labelText || 'Teléfono de contacto');
      }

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
