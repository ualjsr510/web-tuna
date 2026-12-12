/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Validación y Filtrado de Formularios con Mensajes Orientativos + Conexión MySQL (forms.js)
 */

const TunaValidator = {
  setFieldError(inputEl, message) {
    if (!inputEl) return;
    this.clearFieldError(inputEl);
    inputEl.classList.add('input-invalid');
    inputEl.setAttribute('aria-invalid', 'true');
    const hint = document.createElement('span');
    hint.className = 'field-error-hint';
    hint.setAttribute('role', 'alert');
    hint.textContent = '⚠ ' + message;
    inputEl.insertAdjacentElement('afterend', hint);
  },

  clearFieldError(inputEl) {
    if (!inputEl) return;
    inputEl.classList.remove('input-invalid');
    inputEl.removeAttribute('aria-invalid');
    const next = inputEl.nextElementSibling;
    if (next && next.classList.contains('field-error-hint')) {
      next.remove();
    }
  },

  clearAllErrors(scope = document) {
    scope.querySelectorAll('.input-invalid').forEach(el => {
      el.classList.remove('input-invalid');
      el.removeAttribute('aria-invalid');
    });
    scope.querySelectorAll('.field-error-hint').forEach(el => el.remove());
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
    const val = (inputEl?.value || '').trim();
    if (!val) {
      if (required) {
        this.setFieldError(inputEl, 'Introduce un teléfono de contacto de 9 dígitos (ej. 685 99 55 10).');
        return false;
      }
      this.clearFieldError(inputEl);
      return true;
    }
    const digits = val.replace(/[\s\-.]/g, '');
    if (!/^(\+34)?[6789]\d{8}$/.test(digits)) {
      this.setFieldError(inputEl, 'Teléfono no válido: escribe 9 dígitos empezando por 6, 7, 8 o 9 (ej. 600 123 456).');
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
    if (serviceType === 'certamen') baseRate = 300;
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
  },

  async submitContractForm(event, containerScope) {
    if (event) event.preventDefault();
    const root = containerScope || document;
    TunaValidator.clearAllErrors(root);

    const serviceEl = root.querySelector('#contract-service-type') || root.querySelector('select');
    const dateEl    = root.querySelector('#contract-date') || root.querySelector('input[type="date"]');
    const timeEl    = root.querySelector('input[type="time"]');
    const guestsEl  = root.querySelector('input[type="number"]');
    const locEl     = root.querySelector('#contract-location') || root.querySelector('input[placeholder*="Dirección"], input[placeholder*="localidad"], input[placeholder*="Lugar"]');
    const notesEl   = root.querySelector('#contract-notes') || root.querySelector('textarea');
    const privCheck = root.querySelector('input[type="checkbox"]:not(#contract-displacement)');

    let valid = true;
    const todayIso = new Date().toISOString().split('T')[0];

    if (dateEl) {
      if (!dateEl.value || dateEl.value < todayIso) {
        TunaValidator.setFieldError(dateEl, `Selecciona una fecha futura válida a partir de hoy (${todayIso}).`);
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
      return;
    }

    const payload = {
      service: serviceEl?.value || 'Actuación',
      date: dateEl?.value || todayIso,
      time: timeEl?.value || '20:00',
      guests: guestsEl?.value ? parseInt(guestsEl.value, 10) : 50,
      hours: parseInt(document.getElementById('contract-duration')?.value || '1', 10),
      musicians: parseInt(document.getElementById('contract-tunos')?.value || '6', 10),
      displacement: Boolean(document.getElementById('contract-displacement')?.checked),
      location: locEl?.value.trim() || 'Almería Capital',
      price: document.getElementById('quote-total-price')?.textContent || null,
      notes: notesEl?.value.trim() || '',
      clientName: user ? `${user.nombre} ${user.apellidos || ''}`.trim() : contact[0].value.trim(),
      email: user ? user.email : contact[1].value.trim(),
      phone: user ? (user.telefono || '') : contact[2].value.trim(),
      privacidad: true
    };

    const res = await TunaDB.contracts.createAsync(payload);
    if (!res.success) {
      TunaApp.showToast(res.error || 'Revisa los datos del formulario.', 'error');
      return;
    }

    TunaApp.showToast(`Solicitud registrada en MySQL. Código: ${res.contract.id}`, 'success');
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
    const instEl  = root.querySelector('#join-instrument') || root.querySelector('select');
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
      telefono: telEl?.value.trim() || '',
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
      setTimeout(() => {
        if (res.user.rol === 'admin') {
          window.location.href = '../admin/index.html';
        } else if (currentPage === 'AccesoPedido.html') {
          window.location.href = 'DireccionEnvio.html';
        } else if (currentPage === 'AccesoContratacion.html') {
          window.location.href = 'FormularioContratacion.html';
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
    const emailEl     = root.querySelector('#reg-email');
    const telEl       = root.querySelector('#reg-tel') || root.querySelector('input[type="tel"]');
    const passEls     = root.querySelectorAll('input[type="password"]');
    const passEl      = passEls[0];
    const pass2El     = passEls[1];
    const privCheck   = root.querySelector('input[type="checkbox"]');

    let ok = true;
    if (!TunaValidator.validatePersonName(nombreEl, 'El nombre', 2)) ok = false;
    if (!TunaValidator.validatePersonName(apellidosEl, 'Los apellidos', 2)) ok = false;
    if (!TunaValidator.validateEmail(emailEl)) ok = false;
    if (!TunaValidator.validatePhone(telEl, true)) ok = false;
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
      email: emailEl.value.trim(),
      telefono: telEl ? telEl.value.trim() : '',
      password: passEl.value,
      passwordConfirm: pass2El ? pass2El.value : passEl.value,
      privacidad: true
    });

    if (res.success) {
      TunaApp.showToast(`Cuenta creada en MySQL para ${res.user.nombre}`, 'success');
      setTimeout(() => { window.location.href = '../cliente/index.html'; }, 550);
    } else {
      if (res.errors?.email) TunaValidator.setFieldError(emailEl, res.errors.email);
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
      const [nomEl, apeEl, mailEl, telEl] = inputs;
      if (nomEl) nomEl.value = user.nombre || '';
      if (apeEl) apeEl.value = user.apellidos || '';
      if (mailEl) mailEl.value = user.email || '';
      if (telEl) telEl.value = user.telefono || '';

      const btn = document.querySelector('main button[type="button"]');
      if (btn) {
        btn.addEventListener('click', async () => {
          TunaValidator.clearAllErrors(document);
          let ok = true;
          if (!TunaValidator.validatePersonName(nomEl, 'El nombre', 2)) ok = false;
          if (!TunaValidator.validatePersonName(apeEl, 'Los apellidos', 2)) ok = false;
          if (!TunaValidator.validateEmail(mailEl)) ok = false;
          if (!TunaValidator.validatePhone(telEl, false)) ok = false;
          if (!ok) return;

          const res = await TunaDB.users.updateProfileAsync({
            nombre: nomEl.value.trim(),
            apellidos: apeEl.value.trim(),
            email: mailEl.value.trim(),
            telefono: telEl.value.trim()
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
      const sel = card?.querySelector('select');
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

    if (page === 'FormularioContratacion.html') {
      document.getElementById('contract-contact').hidden = Boolean(TunaDB.auth.getCurrentUser());
      const card = document.querySelector('main section');
      const priv = card?.querySelector('input[type="checkbox"]');
      if (priv && priv.parentElement) {
        priv.parentElement.innerHTML = `<input type="checkbox" id="ctr-privacidad"> <span>Acepto las condiciones de contratación y la <a class="td-underline fw-600" href="PoliticaPrivacidad.html" target="_blank">Política de Privacidad</a></span>`;
      }
      const btn = card?.querySelector('button[type="button"]');
      if (btn) btn.addEventListener('click', (e) => this.submitContractForm(e, card));
    }

    // El aviso se quita al escribir: si se quitara al perder el foco, el botón se movería y se perdería el clic
    document.addEventListener('input', (e) => {
      if (e.target.classList?.contains('input-invalid')) TunaValidator.clearFieldError(e.target);
    });

    // Validación en vivo al perder el foco (blur) en inputs de formularios
    document.querySelectorAll('main input[type="email"]').forEach(el => {
      el.addEventListener('blur', () => { if (el.value) TunaValidator.validateEmail(el); });
    });
    document.querySelectorAll('main input[type="tel"]').forEach(el => {
      el.addEventListener('blur', () => { if (el.value) TunaValidator.validatePhone(el, false); });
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
