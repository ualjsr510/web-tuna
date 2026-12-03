/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Controlador Principal Global (main.js)
 * Gestiona: Cabecera, Rutas RBAC, Multi-idioma (ES/EN/FR), Cookies/RGPD, AJAX XML/JSON y Menú Móvil Responsive.
 */

// Carpeta de este script: el diccionario (i18n.js) está a su lado y solo se descarga si se elige EN o FR
const TUNA_JS_BASE = (document.currentScript?.src || '').replace(/[^/]*$/, '');

/**
 * Multi-idioma ES / EN / FR.
 * El español es el texto escrito en las páginas. Para EN/FR se recorre la página entera
 * (nodos de texto y atributos placeholder, title, alt, aria-label) y se sustituye cada texto
 * que esté en el diccionario de js/i18n.js. Lo que el JS pinta después (toasts, tablas,
 * banner de cookies...) se traduce al vuelo con un MutationObserver.
 */
const TunaI18n = {
  LANGS: ['es', 'en', 'fr'],
  ATTRS: ['placeholder', 'title', 'alt', 'aria-label'],
  SKIP: 'script, style, code, [translate="no"], .lang-switcher',
  current: 'es',
  exact: { en: {}, fr: {} },   // texto español exacto -> traducción
  patterns: [],                // textos con partes variables: «Hola, {0}»
  dictPromise: null,
  textOriginals: new Map(),    // nodo de texto -> texto original en español
  applied: new WeakMap(),      // nodo de texto -> traducción que le pusimos
  originalTitle: null,

  // Llamado desde js/i18n.js con filas [español, inglés, francés]
  addRows(rows) {
    rows.forEach(([es, en, fr]) => {
      const key = this.norm(es);
      if (key.includes('{0}')) {
        const parts = key.split(/\{\d\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        this.patterns.push({ re: new RegExp(`^${parts.join('(.+?)')}$`), en, fr });
      } else {
        this.exact.en[key] = en;
        this.exact.fr[key] = fr;
      }
    });
  },

  norm(text) {
    return String(text).replace(/\s+/g, ' ').trim();
  },

  // Traducción de un texto (sin espacios de los extremos) o null si no está en el diccionario
  lookup(text, lang = this.current) {
    if (lang === 'es') return null;
    const key = this.norm(text);
    if (!key) return null;
    if (this.exact[lang][key] !== undefined) return this.exact[lang][key];
    for (const p of this.patterns) {
      const m = key.match(p.re);
      if (m) {
        // Las partes variables también se traducen si están en el diccionario (p. ej. el nombre de un campo)
        return p[lang].replace(/\{(\d)\}/g, (_, i) => {
          const value = m[Number(i) + 1] ?? '';
          return this.lookup(value, lang) ?? value;
        });
      }
    }
    return null;
  },

  // Para mensajes que no pasan por la página (alert, confirm)
  t(text) {
    return this.lookup(text) ?? text;
  },

  getCookieLang() {
    const m = document.cookie.match(/(?:^|;\s*)tuna_lang=(es|en|fr)/);
    return m ? m[1] : null;
  },

  loadDict() {
    if (!this.dictPromise) {
      this.dictPromise = new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = `${TUNA_JS_BASE}i18n.js`;
        s.onload = resolve;
        s.onerror = () => { console.warn('No se pudo cargar js/i18n.js'); resolve(); };
        document.head.appendChild(s);
      });
    }
    return this.dictPromise;
  },

  init() {
    this.current = this.getCookieLang() || TunaDB.state.lang || localStorage.getItem('tuna_lang') || 'es';
    if (!this.LANGS.includes(this.current)) this.current = 'es';
    document.documentElement.lang = this.current;
    this.renderSwitcher();
    this.patchDialogs();
    this.observe();
    if (this.current !== 'es') this.loadDict().then(() => this.translateTree(document.body));
  },

  async setLang(lang) {
    if (!this.LANGS.includes(lang)) return;
    this.current = lang;
    document.documentElement.lang = lang;
    document.cookie = `tuna_lang=${lang}; max-age=31536000; path=/; SameSite=Lax`;
    document.querySelectorAll('.lang-switcher button').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-lang') === lang);
    });
    if (lang !== 'es') await this.loadDict();
    this.translateTree(document.body);
    Promise.resolve(TunaDB.privacy.setLangAsync(lang)).catch(() => {});
  },

  // El texto de un <textarea> es lo que escribe el usuario: solo se traducen sus atributos
  skipped(el, isText = false) {
    return !el || el.closest(this.SKIP) !== null || (isText && el.tagName === 'TEXTAREA');
  },

  translateTextNode(node) {
    if (this.skipped(node.parentElement, true)) return;
    // Si el JS cambió el texto después de traducirlo, el nuevo valor pasa a ser el original
    if (this.textOriginals.has(node) && node.nodeValue !== this.applied.get(node)) {
      this.textOriginals.delete(node);
    }
    const original = this.textOriginals.get(node) ?? node.nodeValue;
    const tr = this.lookup(original);
    if (tr === null) {
      if (this.textOriginals.has(node)) {
        node.nodeValue = original;
        this.textOriginals.delete(node);
      }
      return;
    }
    // Un <option> sin value envía su texto: se fija el español para que el formulario no cambie
    const opt = node.parentElement;
    if (opt.tagName === 'OPTION' && !opt.hasAttribute('value')) opt.setAttribute('value', this.norm(original));
    const lead = original.match(/^\s*/)[0];
    const trail = original.match(/\s*$/)[0];
    const value = lead + tr + trail;
    this.textOriginals.set(node, original);
    this.applied.set(node, value);
    if (node.nodeValue !== value) node.nodeValue = value;
  },

  translateAttrs(el) {
    if (this.skipped(el)) return;
    this.ATTRS.forEach((attr) => {
      const store = `data-i18n-${attr}`;
      if (!el.hasAttribute(attr) && !el.hasAttribute(store)) return;
      const original = el.getAttribute(store) ?? el.getAttribute(attr);
      const tr = this.lookup(original);
      if (tr === null) {
        if (el.hasAttribute(store)) { el.setAttribute(attr, original); el.removeAttribute(store); }
        return;
      }
      el.setAttribute(store, original);
      el.setAttribute(attr, tr);
    });
  },

  translateTree(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { this.translateTextNode(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    this.translateAttrs(root);
    root.querySelectorAll('[placeholder], [title], [alt], [aria-label], [data-i18n-placeholder], [data-i18n-title], [data-i18n-alt], [data-i18n-aria-label]')
      .forEach((el) => this.translateAttrs(el));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((n) => this.translateTextNode(n));
    if (root === document.body) {
      this.textOriginals.forEach((_, n) => { if (!n.isConnected) this.textOriginals.delete(n); });
      if (this.originalTitle === null) this.originalTitle = document.title;
      document.title = this.lookup(this.originalTitle) ?? this.originalTitle;
    }
  },

  observe() {
    new MutationObserver((mutations) => {
      if (this.current === 'es') return;
      mutations.forEach((m) => {
        if (m.type === 'childList') m.addedNodes.forEach((n) => this.translateTree(n));
        else if (m.type === 'characterData' && m.target.nodeValue !== this.applied.get(m.target)) this.translateTextNode(m.target);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  },

  patchDialogs() {
    const nativeAlert = window.alert.bind(window);
    const nativeConfirm = window.confirm.bind(window);
    window.alert = (msg) => nativeAlert(this.t(String(msg ?? '')));
    window.confirm = (msg) => nativeConfirm(this.t(String(msg ?? '')));
  },

  renderSwitcher() {
    const container = document.querySelector('.header-actions') || document.querySelector('.admin-sidebar-top');
    if (!container || document.querySelector('.lang-switcher')) return;

    const sw = document.createElement('div');
    sw.className = 'lang-switcher';
    sw.setAttribute('role', 'group');
    sw.setAttribute('aria-label', 'Idioma / Language / Langue');
    sw.innerHTML = this.LANGS.map((code) => `
      <button type="button" data-lang="${code}" class="${this.current === code ? 'active' : ''}" title="${{ es: 'Español', en: 'English', fr: 'Français' }[code]}">
        ${code.toUpperCase()}
      </button>
    `).join('');

    sw.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => this.setLang(btn.getAttribute('data-lang')));
    });

    container.prepend(sw);
  }
};

const TunaCookieUI = {
  privacyHref() {
    const p = window.location.pathname.replace(/\\/g, '/').toLowerCase();
    if (p.includes('/visitante/')) return 'PoliticaPrivacidad.html';
    if (p.includes('/cliente/') || p.includes('/admin/')) return '../visitante/PoliticaPrivacidad.html';
    if (p.includes('/prototipo/')) return 'visitante/PoliticaPrivacidad.html';
    return 'prototipo/visitante/PoliticaPrivacidad.html';
  },

  getSavedConsent() {
    if (TunaDB.state.cookieConsent) return TunaDB.state.cookieConsent;
    const m = document.cookie.match(/(?:^|;\s*)tuna_cookie_consent=([^;]+)/);
    if (m) {
      try { return JSON.parse(decodeURIComponent(m[1])); } catch (_) {}
    }
    const ls = localStorage.getItem('tuna_cookie_consent');
    if (ls) {
      try { return JSON.parse(ls); } catch (_) {}
    }
    return null;
  },

  async applyConsent(prefs) {
    const payload = {
      necessary: true,
      preferences: Boolean(prefs.preferences),
      analytics: Boolean(prefs.analytics),
      lang: TunaI18n.current || 'es'
    };
    document.cookie = `tuna_cookie_consent=${encodeURIComponent(JSON.stringify(payload))}; max-age=31536000; path=/; SameSite=Lax`;
    localStorage.setItem('tuna_cookie_consent', JSON.stringify(payload));
    await TunaDB.privacy.saveConsentAsync(payload);

    document.getElementById('tuna-cookie-banner')?.remove();
    document.getElementById('tuna-cookie-modal')?.remove();
    TunaApp.showToast('Preferencias de cookies y privacidad guardadas.', 'success');
  },

  renderBannerIfNeeded() {
    this.upgradeFooterLinks();
    if (this.getSavedConsent() || document.getElementById('tuna-cookie-banner')) return;

    const banner = document.createElement('aside');
    banner.id = 'tuna-cookie-banner';
    banner.className = 'cookie-consent-banner';
    banner.setAttribute('aria-label', 'Aviso de cookies y privacidad');
    banner.innerHTML = `
      <div class="cookie-banner-text">
        <strong>Cookies y protección de datos</strong>
        <p>
          Utilizamos cookies técnicas propias para gestionar tu sesión, la cesta de compra y el idioma, así como cookies opcionales de preferencias y analítica.
          Consulta todos los detalles en nuestra <a href="${this.privacyHref()}">Política de Privacidad y Cookies</a>.
        </p>
      </div>
      <div class="cookie-banner-actions">
        <button type="button" id="cookie-btn-config" class="btn btn-outline" style="font-size:12px; padding:8px 12px;">Configurar</button>
        <button type="button" id="cookie-btn-essential" class="btn btn-outline" style="font-size:12px; padding:8px 12px;">Solo necesarias</button>
        <button type="button" id="cookie-btn-accept" class="btn btn-gold" style="font-size:12.5px; padding:8px 16px; font-weight:700;">Aceptar todas</button>
      </div>
    `;
    document.body.appendChild(banner);

    document.getElementById('cookie-btn-accept')?.addEventListener('click', () => this.applyConsent({ preferences: true, analytics: true }));
    document.getElementById('cookie-btn-essential')?.addEventListener('click', () => this.applyConsent({ preferences: false, analytics: false }));
    document.getElementById('cookie-btn-config')?.addEventListener('click', () => this.openPreferencesModal());
  },

  openPreferencesModal() {
    document.getElementById('tuna-cookie-modal')?.remove();
    const current = this.getSavedConsent() || { preferences: true, analytics: false };

    const modal = document.createElement('div');
    modal.id = 'tuna-cookie-modal';
    modal.className = 'cookie-modal-backdrop';
    modal.innerHTML = `
      <div class="cookie-modal-card" role="dialog" aria-modal="true" aria-labelledby="cookie-modal-title">
        <h3 id="cookie-modal-title" style="margin:0 0 8px; font-size:18px;">Preferencias de Cookies y Privacidad</h3>
        <p style="margin:0 0 14px; font-size:12.5px; color:var(--muted);">
          Tu elección se guarda mediante cookie HTTP y se registra de forma anonimizada en MySQL (tabla <code>consentimientos_cookies</code>).
        </p>
        <label class="cookie-opt-row">
          <input type="checkbox" checked disabled>
          <div>
            <strong>Cookies técnicas y de seguridad (Obligatorias)</strong>
            <span>Imprescindibles para la sesión segura (<code>TUNA_SESSID</code>), protección anti-CSRF y cesta de la compra.</span>
          </div>
        </label>
        <label class="cookie-opt-row">
          <input type="checkbox" id="chk-cookie-pref" ${current.preferences ? 'checked' : ''}>
          <div>
            <strong>Cookies de personalización e idioma (<code>tuna_lang</code>)</strong>
            <span>Recuerdan el idioma seleccionado (ES / EN / FR) y preferencias visuales.</span>
          </div>
        </label>
        <label class="cookie-opt-row">
          <input type="checkbox" id="chk-cookie-ana" ${current.analytics ? 'checked' : ''}>
          <div>
            <strong>Cookies estadísticas anónimas</strong>
            <span>Nos ayudan a conocer las secciones musicales y de tienda más visitadas sin identificarte.</span>
          </div>
        </label>
        <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:16px; flex-wrap:wrap;">
          <a href="${this.privacyHref()}" class="btn btn-outline" style="font-size:12px; padding:8px 12px; margin-right:auto;">Leer Política de Privacidad</a>
          <button type="button" id="cookie-modal-cancel" class="btn btn-outline" style="font-size:12px; padding:8px 14px;">Cancelar</button>
          <button type="button" id="cookie-modal-save" class="btn btn-primary" style="font-size:12.5px; padding:8px 16px;">Guardar preferencias</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('cookie-modal-cancel')?.addEventListener('click', () => modal.remove());
    document.getElementById('cookie-modal-save')?.addEventListener('click', () => {
      this.applyConsent({
        preferences: document.getElementById('chk-cookie-pref')?.checked,
        analytics: document.getElementById('chk-cookie-ana')?.checked
      });
    });
  },

  upgradeFooterLinks() {
    const href = this.privacyHref();
    document.querySelectorAll('.footer-bottom span').forEach(sp => {
      const txt = sp.textContent.trim();
      if (txt === 'Política de Privacidad') {
        const a = document.createElement('a');
        a.href = href;
        a.style.color = '#efe4d0';
        a.style.textDecoration = 'underline';
        a.textContent = 'Política de Privacidad';
        sp.replaceWith(a);

        const cfgBtn = document.createElement('a');
        cfgBtn.href = '#cookies';
        cfgBtn.style.color = '#efe4d0';
        cfgBtn.style.textDecoration = 'underline';
        cfgBtn.textContent = 'Configurar Cookies';
        cfgBtn.addEventListener('click', (e) => {
          e.preventDefault();
          this.openPreferencesModal();
        });
        a.insertAdjacentElement('afterend', cfgBtn);
      }
    });
  }
};

window.TunaCookieUI = TunaCookieUI;

const TunaAjaxFeatures = {
  /**
   * Carga asíncrona del Cancionero desde MySQL en formato XML (`api.php?controller=song&action=xml`)
   * usando fetch() + DOMParser en `Repertorio.html`.
   */
  initXmlRepertoirePage() {
    const page = window.location.pathname.split('/').pop();
    if (page !== 'Repertorio.html') return;

    const searchInput = document.querySelector('main input[type="search"]');
    const genreSel = document.querySelector('main select');
    const searchBtn = searchInput?.parentElement?.querySelector('button');
    const tbody = document.querySelector('main table tbody');
    const countP = document.querySelector('main table')?.nextElementSibling;
    if (!tbody) return;

    if (genreSel) {
      genreSel.innerHTML = `
        <option value="all">Todos los géneros</option>
        <option value="Tradicional">Tradicional</option>
        <option value="Pasodoble">Pasodoble</option>
        <option value="Balada">Balada</option>
        <option value="Popular">Popular</option>
      `;
    }

    if (searchInput?.parentElement && !document.getElementById('btn-xml-download')) {
      searchInput.parentElement.style.flexWrap = 'wrap';
      searchInput.parentElement.insertAdjacentHTML('beforeend', `
        <a id="btn-xml-download" href="${TunaDB.apiUrl('song', 'xml', { download: 1 })}" class="btn btn-outline" style="height:38px; padding:0 12px; font-size:12px; display:inline-flex; align-items:center;">
          Descargar XML
        </a>
      `);
    }

    const loadSongsViaXmlAjax = async () => {
      try {
        const songs = await TunaDB.songs.fetchXmlSongsAsync({
          search: searchInput?.value.trim() || '',
          genero: genreSel?.value || 'all'
        });
        const esc = TunaApp.format.esc;
        tbody.innerHTML = songs.map(s => `
          <tr>
            <td style="padding:9px 10px; border-bottom:1px solid var(--line-soft); font-size:13px;">
              <strong>${esc(s.titulo)}</strong>
              ${s.duracion ? `<span style="color:var(--muted); font-size:11px; margin-left:6px;">(${esc(s.duracion)})</span>` : ''}
            </td>
            <td style="padding:9px 10px; border-bottom:1px solid var(--line-soft); font-size:12.5px; color:var(--ink-2);">${esc(s.autor)}</td>
            <td style="padding:9px 10px; border-bottom:1px solid var(--line-soft); font-size:12.5px;"><span class="badge badge-info">${esc(s.genero)}</span></td>
          </tr>
        `).join('') || TunaApp.format.emptyRow(3, 'No hay canciones en el XML para esa búsqueda.');

        if (countP) {
          countP.textContent = `Cargadas ${songs.length} canciones dinámicamente vía AJAX + XML desde MySQL`;
        }
      } catch (_) {}
    };

    searchBtn?.addEventListener('click', loadSongsViaXmlAjax);
    searchInput?.addEventListener('input', loadSongsViaXmlAjax);
    genreSel?.addEventListener('change', loadSongsViaXmlAjax);
    loadSongsViaXmlAjax();
  },

  initPublicMembersAndContests() {
    const path = window.location.pathname.replace(/\\/g, '/').toLowerCase();
    if (!path.includes('/visitante/')) return;
    const page = window.location.pathname.split('/').pop();
    const esc = TunaApp.format.esc;

    if (page === 'Miembros.html') {
      const members = TunaDB.members.getAll();
      const layout = document.querySelector('main > div:nth-of-type(2)');
      const grid = layout?.querySelector('section');
      const detailBox = layout?.querySelectorAll('section')[members.length > 0 ? members.length : 1] || layout?.lastElementChild?.querySelector('section');
      if (!grid || members.length === 0) return;

      const renderMemberCard = (m) => {
        if (!detailBox) return;
        const img = detailBox.querySelector('img');
        const strong = detailBox.querySelector('strong');
        const ps = detailBox.querySelectorAll('p');
        if (img) img.src = m.foto_url || '../assets/img/galeria_catedral_nocturna.jpg';
        if (strong) strong.textContent = m.nombre;
        if (ps[0]) ps[0].textContent = `Instrumento: ${m.instrumento} · En la tuna desde ${m.anio_ingreso}`;
        if (ps[1]) ps[1].textContent = m.biografia || 'Integrante activo de la Tuna de la Facultad de Derecho de Almería.';
      };

      grid.innerHTML = members.map((m, idx) => `
        <section style="border: 1px solid var(--line); background: var(--card); padding: 16px; display: flex; flex-direction: column; gap: 12px; box-sizing: border-box;">
          <div style="display: flex; gap: 12px; align-items: center;">
            <div class="tuna-photo-frame" style="width: 80px; height: 80px; border-radius: 50%; border: 2px solid var(--gold); flex: none; box-shadow: var(--shadow-sm);">
              <img src="${esc(m.foto_url || '../assets/img/galeria_catedral_nocturna.jpg')}" alt="${esc(m.nombre)}" loading="lazy" style="border-radius: 50%;">
            </div>
            <div style="display: flex; flex-direction: column; gap: 4px;">
              <strong style="font-size: 14px">${esc(m.nombre)}</strong>
              <p style="margin: 0; font-size: 12px; color: var(--muted); line-height: 1.5;">${esc(m.instrumento)} (${esc(m.anio_ingreso)})</p>
              <a href="#ficha" data-mem-idx="${idx}" style="font-size: 12px; font-weight:600;">Ver ficha</a>
            </div>
          </div>
        </section>
      `).join('');

      grid.querySelectorAll('[data-mem-idx]').forEach(link => {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          const m = members[Number(link.getAttribute('data-mem-idx'))];
          if (m) renderMemberCard(m);
        });
      });
      renderMemberCard(members[0]);
    }

    if (page === 'Certamenes.html') {
      const contests = TunaDB.contests.getAll();
      const layout = document.querySelector('main > div:nth-of-type(2)');
      const listCol = layout?.firstElementChild;
      const detailBox = layout?.lastElementChild?.querySelector('section');
      if (!listCol || contests.length === 0) return;

      const renderContestCard = (c) => {
        if (!detailBox) return;
        const strong = detailBox.querySelector('strong');
        const ps = detailBox.querySelectorAll('p');
        if (strong) strong.textContent = c.nombre;
        if (ps[0]) ps[0].textContent = `${TunaApp.format.date(c.fecha)} · ${c.lugar}`;
        if (ps[1]) ps[1].textContent = c.premios ? `Premios obtenidos: ${c.premios}` : 'Participación oficial de la Tuna de Derecho UAL.';
      };

      listCol.innerHTML = contests.map((c, idx) => `
        <section style="border: 1px solid var(--line); background: var(--card); padding: 16px; display: flex; flex-direction: column; gap: 12px; box-sizing: border-box;">
          <div style="display: flex; gap: 14px; align-items: center;">
            <div class="tuna-photo-frame" style="width: 100px; height: 70px; border-radius: 4px; border: 1px solid var(--line); flex: none;">
              <img src="${esc(c.cartel_url || '../assets/img/galeria_auditorio.jpg')}" alt="${esc(c.nombre)}" loading="lazy">
            </div>
            <div style="display: flex; flex-direction: column; gap: 4px;">
              <strong style="font-size: 14px">${esc(c.nombre)}</strong>
              <p style="margin: 0; font-size: 12px; color: var(--muted); line-height: 1.5;">${esc(TunaApp.format.date(c.fecha))} · ${esc(c.lugar)}</p>
              <a href="#detalle" data-cert-idx="${idx}" style="font-size: 12px; font-weight:600;">Ver detalle</a>
            </div>
          </div>
        </section>
      `).join('');

      listCol.querySelectorAll('[data-cert-idx]').forEach(link => {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          const c = contests[Number(link.getAttribute('data-cert-idx'))];
          if (c) renderContestCard(c);
        });
      });
      renderContestCard(contests[0]);
    }
  }
};

const TunaApp = {
  format: {
    esc(value) {
      return String(value ?? '').replace(/[&<>"']/g, (c) => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
      ));
    },
    parseDay(iso) {
      return new Date(`${iso}T00:00:00`);
    },
    date(iso) {
      const day = this.parseDay(iso);
      return Number.isNaN(day.getTime()) ? String(iso ?? '') : day.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    },
    longDate(iso) {
      const day = this.parseDay(iso);
      return Number.isNaN(day.getTime()) ? String(iso ?? '') : day.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    },
    money(amount) {
      return `${Number(amount || 0).toFixed(2).replace('.', ',')} €`;
    },
    badge(status, classes) {
      return `<span class="badge ${classes[status] || 'badge-info'}">${this.esc(status)}</span>`;
    },
    contractBadge(status) {
      return this.badge(status, { Confirmado: 'badge-ok', Pendiente: 'badge-warn', Rechazado: 'badge-bad', Realizado: 'badge-info' });
    },
    orderBadge(status) {
      return this.badge(status, {
        Pendiente: 'badge-warn',
        'En preparación': 'badge-warn',
        Enviado: 'badge-info',
        Entregado: 'badge-ok',
        'Devolución solicitada': 'badge-bad',
        Devuelto: 'badge-bad'
      });
    },
    queryId() {
      return new URLSearchParams(window.location.search).get('id');
    },
    fill(values) {
      Object.entries(values).forEach(([field, value]) => {
        const element = document.querySelector(`[data-field="${field}"]`);
        if (element) element.textContent = value ?? '';
      });
    },
    setCount(elementId, count, singular, plural) {
      const element = document.getElementById(elementId);
      if (element) element.textContent = `${count} ${count === 1 ? singular : plural}`;
    },
    emptyRow(columns, message) {
      return `<tr><td colspan="${columns}" class="db-empty">${message}</td></tr>`;
    },
    orderItemRows(order) {
      const items = (order.items || []).map((item) => `
        <tr>
          <td>${this.esc(item.name)}${item.size && item.size !== 'Estándar' ? ` (${this.esc(item.size)})` : ''}</td>
          <td>${this.esc(item.qty)}</td>
          <td>${this.money(item.price)}</td>
          <td>${this.money(item.price * item.qty)}</td>
        </tr>
      `).join('');
      const shipping = order.shipping ? `<tr><td>Gastos de envío</td><td></td><td></td><td>${this.money(order.shipping)}</td></tr>` : '';
      return `${items}${shipping}<tr><td><strong>Total</strong></td><td></td><td></td><td><strong>${this.money(order.total)}</strong></td></tr>`;
    },
    notFound(title, message, backHref, backLabel) {
      document.querySelector('main').innerHTML = `
        <div>
          <h1 style="margin: 0; font-size: 26px">${this.esc(title)}</h1>
          <p class="client-card-text" style="margin-top: 6px">${this.esc(message)}</p>
        </div>
        <div><a href="${backHref}" class="btn btn-outline client-card-link">${this.esc(backLabel)}</a></div>
      `;
    }
  },

  updateHeaderAuth() {
    const user = TunaDB.auth.getCurrentUser();
    const loginBtn = document.querySelector('.btn-header-login');
    const headerActions = document.querySelector('.header-actions');
    if (!headerActions) return;

    const isRoot = !window.location.pathname.includes('/visitante/') &&
                   !window.location.pathname.includes('/cliente/') &&
                   !window.location.pathname.includes('/admin/');
    const pathPrefix = isRoot ? '' : '../';

    if (user) {
      if (loginBtn) loginBtn.remove();
      let userBox = document.getElementById('header-user-status');
      if (!userBox) {
        userBox = document.createElement('div');
        userBox.id = 'header-user-status';
        userBox.style.cssText = 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap;';
        headerActions.appendChild(userBox);
      }

      const hasOwnLogout = headerActions.querySelector('[onclick="TunaApp.logout()"]');
      const logoutButton = hasOwnLogout ? '' : `
        <button type="button" onclick="TunaDB.auth.logout()" class="btn btn-outline" style="font-size: 12px; padding: 6px 10px; color: var(--muted);">
          Cerrar sesión
        </button>
      `;

      if (user.rol === 'admin') {
        userBox.innerHTML = `
          <a href="${pathPrefix}admin/index.html" class="btn btn-outline" style="font-size: 12.5px; padding: 6px 12px; border-color: var(--gold); color: var(--gold-dark); font-weight: 700;">
            Panel Admin
          </a>
          ${logoutButton}
        `;
      } else {
        userBox.innerHTML = `
          <a href="${pathPrefix}cliente/index.html" class="btn btn-outline" style="font-size: 12.5px; padding: 6px 12px; font-weight: 600;">
            Hola, ${this.format.esc(user.nombre)}
          </a>
          ${logoutButton}
        `;
      }
    }
  },

  logout() {
    TunaDB.auth.logout();
  },

  enforceRouteGuard() {
    const path = window.location.pathname.replace(/\\/g, '/').toLowerCase();
    const user = TunaDB.auth.getCurrentUser();

    if (window.__TUNA_SERVER_STATE__?.sessionExpired) {
      this.showToast('Tu sesión se cerró automáticamente tras 15 minutos de inactividad.', 'info');
    }

    if (path.includes('/cliente/')) {
      if (!user) {
        window.location.href = '../visitante/Acceso.html';
      }
    } else if (path.includes('/admin/')) {
      if (!user) {
        window.location.href = '../visitante/Acceso.html?switch=admin';
      } else if (user.rol !== 'admin') {
        window.location.href = '../visitante/Acceso.html?switch=admin';
      }
    }
  },

  showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = 'toast-message';
    const icon = type === 'success' ? '✓' : (type === 'error' ? '!' : 'ℹ');
    toast.innerHTML = `<span style="color:var(--gold); font-size:18px; font-weight:bold;">${icon}</span> <span>${this.format.esc(message)}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3600);
  },

  goBack(fallbackUrl) {
    if (window.history.length > 1) {
      window.history.back();
    } else if (fallbackUrl) {
      window.location.href = fallbackUrl;
    }
  },

  renderMobileHeaderMenu() {
    const header = document.querySelector('.site-header');
    const nav = header?.querySelector('.site-nav');
    if (!header || !nav || header.querySelector('.mobile-menu-toggle')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mobile-menu-toggle';
    btn.setAttribute('aria-label', 'Abrir menú de navegación');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '☰';
    btn.addEventListener('click', () => {
      const open = header.classList.toggle('nav-open');
      btn.setAttribute('aria-expanded', String(open));
      btn.innerHTML = open ? '✕' : '☰';
    });
    header.insertBefore(btn, nav);
  },

  renderNavDropdowns() {
    const SUBMENUS = {
      'Cuenta.html': [['Modificar información personal', 'CuentaDatos.html'], ['Cambiar contraseña', 'CuentaPassword.html']],
      'Conoce.html': [['Historia', 'Historia.html'], ['Miembros', 'Miembros.html']],
      'Contratacion.html': [['Contratar', 'AccesoContratacion.html'], ['Escúchanos en Spotify', 'Spotify.html']],
      'Multimedia.html': [['Vídeos', 'Videos.html'], ['Fotos', 'Fotos.html'], ['Certámenes', 'Certamenes.html']],
      'Tienda.html': [['Catálogo', 'Catalogo.html'], ['Cesta de la compra', 'Cesta.html']],
      'Cancionero.html': [['Nuestro repertorio de canciones', 'Repertorio.html'], ['Escúchanos en Spotify', 'Spotify.html']],
      'Unete.html': [['Formulario para unirse', 'Formulario.html'], ['Local de ensayo', 'LocalEnsayo.html']]
    };

    document.querySelectorAll('.site-nav > a').forEach((link) => {
      const href = link.getAttribute('href');
      const file = href.split('/').pop();
      const options = SUBMENUS[file];
      if (!options) return;

      const base = href.slice(0, -file.length);
      const wrapper = document.createElement('div');
      wrapper.className = 'nav-dropdown';
      link.replaceWith(wrapper);
      wrapper.appendChild(link);
      wrapper.insertAdjacentHTML('beforeend', `<div class="nav-dropdown-menu">${
        options.map(([label, target]) => `<a href="${base}${target}">${label}</a>`).join('')
      }</div>`);
    });
  },

  renderAdminSidebar() {
    const sidebar = document.querySelector('.admin-sidebar');
    if (!sidebar) return;

    const MENU = [
      { label: 'Panel de estadísticas', href: 'index.html' },
      { label: 'Contratos', href: 'Contratos.html', pages: ['ContratoDetalle.html'] },
      { label: 'Cartera de clientes', href: 'Clientes.html', pages: ['FichaCliente.html', 'ContratosCliente.html', 'PedidosCliente.html'] },
      { label: 'Pedidos de la tienda', href: 'Pedidos.html', pages: ['PedidoDetalle.html'] },
      { label: 'Productos de la tienda', pages: ['Productos.html'], options: [
        { label: 'Añadir producto', href: 'ProductoNuevo.html' },
        { label: 'Modificar o eliminar producto', href: 'ProductosGestion.html' }
      ] },
      { label: 'Lista de miembros', pages: ['Miembros.html'], options: [
        { label: 'Añadir nuevos miembros', href: 'MiembroNuevo.html' },
        { label: 'Modificar o eliminar miembro', href: 'MiembrosGestion.html' }
      ] },
      { label: 'Cuenta', pages: ['Cuenta.html'], options: [
        { label: 'Modificar información personal', href: 'CuentaDatos.html' },
        { label: 'Cambiar contraseña', href: 'CuentaPassword.html' }
      ] },
      { label: 'Certámenes', pages: ['Certamenes.html'], options: [
        { label: 'Crear nuevo certamen', href: 'CertamenNuevo.html' },
        { label: 'Modificar o eliminar certamen', href: 'CertamenesGestion.html' }
      ] }
    ];

    const current = window.location.pathname.split('/').pop() || 'index.html';
    const items = MENU.map((item) => {
      if (!item.options) {
        const active = item.href === current || (item.pages || []).includes(current);
        return `<a href="${item.href}" class="admin-menu-link${active ? ' is-active' : ''}"${active ? ' aria-current="page"' : ''}>${item.label}</a>`;
      }
      const inSection = item.pages.includes(current) || item.options.some((o) => o.href === current);
      const links = item.options.map((o) =>
        `<a href="${o.href}"${o.href === current ? ' class="is-active" aria-current="page"' : ''}>${o.label}</a>`
      ).join('');
      return `<details class="admin-menu-section${inSection ? ' is-active' : ''}" name="admin-menu"${inSection ? ' open' : ''}>
        <summary>${item.label}</summary>
        <div class="admin-submenu">${links}</div>
      </details>`;
    }).join('');

    sidebar.innerHTML = `
      <div class="admin-sidebar-top">
        <a href="index.html" class="admin-sidebar-logo">
          <img src="../assets/img/logo_corporativo.svg" alt="Tuna de Derecho Almería Logo">
        </a>
        <button type="button" class="admin-sidebar-toggle" aria-expanded="false">Menú</button>
      </div>
      <div class="admin-sidebar-body">
        <nav class="admin-menu">${items}</nav>
        <div class="admin-sidebar-actions">
          <a href="../visitante/index.html">Ver web</a>
          <a href="../visitante/index.html" onclick="TunaApp.logout()">Cerrar sesión</a>
        </div>
      </div>
    `;

    const toggle = sidebar.querySelector('.admin-sidebar-toggle');
    toggle.addEventListener('click', () => {
      toggle.setAttribute('aria-expanded', sidebar.classList.toggle('is-open'));
    });
  },

  renderFloatingContact() {
    if (document.querySelector('.floating-tuna-contact')) return;
    const path = window.location.pathname.replace(/\\/g, '/').toLowerCase();
    const isRoot = !path.includes('/visitante/') && !path.includes('/cliente/') && !path.includes('/admin/');
    const spotifyUrl = isRoot ? 'visitante/Spotify.html' : (path.includes('/visitante/') ? 'Spotify.html' : '../visitante/Spotify.html');

    const widget = document.createElement('aside');
    widget.className = 'floating-tuna-contact';
    widget.setAttribute('aria-label', 'Contacta a la tuna');
    widget.innerHTML = `
      <button type="button" class="floating-contact-toggle" aria-label="Mostrar opciones de contacto" title="Contacta a la tuna">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
        </svg>
      </button>
      <div class="floating-contact-panel"><div class="floating-contact-panel-inner">
      <div class="contact-badge-label">
        <span class="sub">Contacta a la tuna</span>
        <a href="tel:685995510" class="phone-num" title="Llamar directamente a la Tuna">685 99 55 10</a>
      </div>
      <div class="floating-sep"></div>
      <div class="floating-icons-group">
        <a href="https://wa.me/34685995510" target="_blank" rel="noopener noreferrer" class="floating-btn-icon floating-wa" title="Escribir por WhatsApp al 685 99 55 10">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true" style="display:block;">
            <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2z"/>
          </svg>
        </a>
        <a href="${spotifyUrl}" class="floating-btn-icon floating-spotify" title="Escuchar a la Tuna en Spotify">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true" style="display:block;">
            <path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2z"/>
          </svg>
        </a>
      </div>
      </div></div>
    `;
    document.body.appendChild(widget);

    const toggle = widget.querySelector('.floating-contact-toggle');
    const setOpen = (open) => {
      widget.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', open);
    };
    toggle.addEventListener('click', () => {
      if (window.matchMedia('(hover: none)').matches) setOpen(!widget.classList.contains('is-open'));
    });
    document.addEventListener('click', (e) => {
      if (!widget.contains(e.target)) setOpen(false);
    });
  }
};

document.addEventListener('DOMContentLoaded', () => {
  const siteHeader = document.querySelector('.site-header');
  if (siteHeader) {
    const syncHeaderHeight = () =>
      document.documentElement.style.setProperty('--header-h', siteHeader.offsetHeight + 'px');
    syncHeaderHeight();
    window.addEventListener('resize', syncHeaderHeight);
  }

  TunaApp.enforceRouteGuard();
  TunaApp.updateHeaderAuth();
  TunaApp.renderNavDropdowns();
  TunaApp.renderMobileHeaderMenu();
  TunaApp.renderAdminSidebar();
  TunaApp.renderFloatingContact();

  // Inicializar Multi-idioma, Cookies RGPD y funciones AJAX XML / MySQL dinámico
  TunaAjaxFeatures.initPublicMembersAndContests();
  TunaAjaxFeatures.initXmlRepertoirePage();
  TunaI18n.init();
  TunaCookieUI.renderBannerIfNeeded();

  // Envolver tablas en contenedores desplazables para móviles pequeños
  document.querySelectorAll('main > table, main div > table').forEach(tbl => {
    if (!tbl.parentElement.classList.contains('table-responsive-wrap') && tbl.parentElement.style.overflowX !== 'auto') {
      const wrap = document.createElement('div');
      wrap.className = 'table-responsive-wrap';
      tbl.replaceWith(wrap);
      wrap.appendChild(tbl);
    }
  });

  const cart = JSON.parse(localStorage.getItem('tuna_cart') || '[]');
  const totalCount = cart.reduce((acc, item) => acc + (item.qty || 1), 0);
  document.querySelectorAll('.cart-counter-val').forEach(el => {
    el.textContent = totalCount;
    el.classList.toggle('is-empty', totalCount === 0);
  });

  document.querySelectorAll('.lightbox-trigger').forEach(imgEl => {
    imgEl.style.cursor = 'pointer';
    imgEl.addEventListener('click', () => {
      openLightbox(imgEl.getAttribute('src') || imgEl.querySelector('img')?.getAttribute('src'), imgEl.getAttribute('alt') || 'Tuna de la Facultad de Derecho de Almería');
    });
  });
});

function openLightbox(src, caption) {
  if (!src) return;
  let modal = document.getElementById('global-lightbox-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'global-lightbox-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.88);z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;cursor:pointer;';
    modal.innerHTML = `
      <div style="position:relative;max-width:92vw;max-height:88vh;cursor:default;" onclick="event.stopPropagation()">
        <button type="button" style="position:absolute;top:-42px;right:0;background:none;border:none;color:#fff;font-size:32px;cursor:pointer;" onclick="closeLightbox()">✕</button>
        <img id="lightbox-img" src="" style="max-width:100%;max-height:82vh;border-radius:8px;box-shadow:0 12px 48px rgba(0,0,0,0.6);border:2px solid var(--gold);">
        <p id="lightbox-caption" style="color:#efe4d0;text-align:center;margin-top:12px;font-family:var(--serif);font-size:15px;"></p>
      </div>
    `;
    modal.addEventListener('click', closeLightbox);
    document.body.appendChild(modal);
  }
  document.getElementById('lightbox-img').src = src;
  document.getElementById('lightbox-caption').textContent = caption || 'Tuna de la Facultad de Derecho de Almería';
  modal.style.display = 'flex';
}

function closeLightbox() {
  const modal = document.getElementById('global-lightbox-modal');
  if (modal) modal.style.display = 'none';
}
