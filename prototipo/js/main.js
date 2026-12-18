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
        // Las flechas «→» se pintan como icono aparte (.link-arrow): se registra también el texto sin ella
        const bare = key.replace(/\s*→$/, '');
        if (bare !== key && this.exact.en[bare] === undefined) {
          this.exact.en[bare] = en.replace(/\s*→$/, '');
          this.exact.fr[bare] = fr.replace(/\s*→$/, '');
        }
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
    // Los componentes que pintan textos propios (calendario) se repintan antes de traducir
    document.dispatchEvent(new CustomEvent('tuna:langchange', { detail: { lang } }));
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
        <button type="button" id="cookie-btn-config" class="btn btn-outline fs-12 p-8-12">Configurar</button>
        <button type="button" id="cookie-btn-essential" class="btn btn-outline fs-12 p-8-12">Solo necesarias</button>
        <button type="button" id="cookie-btn-accept" class="btn btn-gold fs-12_5 p-8-16 fw-700">Aceptar todas</button>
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
        <h3 class="m-0-0-8 fs-18" id="cookie-modal-title">Preferencias de Cookies y Privacidad</h3>
        <p class="m-0-0-14 fs-12_5 c-muted">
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
        <div class="d-flex justify-end gap-10 mt-16 flex-wrap">
          <a href="${this.privacyHref()}" class="btn btn-outline fs-12 p-8-12 mr-auto">Leer Política de Privacidad</a>
          <button type="button" id="cookie-modal-cancel" class="btn btn-outline fs-12 p-8-14">Cancelar</button>
          <button type="button" id="cookie-modal-save" class="btn btn-primary fs-12_5 p-8-16">Guardar preferencias</button>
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
        <a id="btn-xml-download" href="${TunaDB.apiUrl('song', 'xml', { download: 1 })}" class="btn btn-outline h-38 p-0-12 fs-12 d-inline-flex items-center">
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
            <td class="p-9-10 border-b-line-soft fs-13">
              <strong>${esc(s.titulo)}</strong>
              ${s.duracion ? `<span class="c-muted fs-11 ml-6">(${esc(s.duracion)})</span>` : ''}
            </td>
            <td class="p-9-10 border-b-line-soft fs-12_5 c-ink-2">${esc(s.autor)}</td>
            <td class="p-9-10 border-b-line-soft fs-12_5"><span class="badge badge-info">${esc(s.genero)}</span></td>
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
      const grid = document.getElementById('members-grid');
      const detailBox = document.getElementById('member-detail-panel');
      if (!grid) return;

      const getLang = () => TunaI18n.current || document.documentElement.lang || 'es';
      const localized = (val, lang) => {
        if (val && typeof val === 'object') {
          return val[lang] || val.es || Object.values(val)[0] || '';
        }
        return String(val ?? '');
      };
      const resolvePhoto = (m) => {
        const raw = m.foto || m.foto_url || '';
        if (!raw) return '../assets/img/galeria_catedral_nocturna.jpg';
        if (/^(https?:\/\/|\.\.?\/|\/)/i.test(raw)) return raw;
        return `../assets/members_info/${raw}`;
      };
      const formatMeta = (instr, anio, lang) => {
        const yearText = anio ? String(anio) : '—';
        if (lang === 'en') return `Instrument: ${instr} · In the tuna since ${yearText}`;
        if (lang === 'fr') return `Instrument : ${instr} · Dans la tuna depuis ${yearText}`;
        return `Instrumento: ${instr} · En la tuna desde ${yearText}`;
      };

      // Fotos de relleno y biografía de ejemplo que trae la base de datos: no son datos puestos por el admin
      const isStockPhoto = (url) => !url || /\/assets\/img\/(galeria_|tuna_oficial_grupo)/.test(url);
      const SEED_BIO = 'Toca desde los 12 años y se unió a la tuna en su primer curso de universidad.';

      const fetchProfiles = async () => {
        for (const url of ['../list_members.php', '../assets/members_info/members.json']) {
          try {
            const resp = await fetch(url);
            if (!resp.ok) continue;
            const data = await resp.json();
            if (Array.isArray(data) && data.length > 0) return data;
          } catch (_) {
            // Probar siguiente origen
          }
        }
        return [];
      };

      // Con MySQL, la lista (altas, cambios y bajas) es la del panel de administración y
      // assets/members_info solo completa cada ficha, buscándola por id (o por nombre si no lo trae). Sin MySQL se usa el JSON entero.
      const loadMembers = async () => {
        const profiles = await fetchProfiles();
        const dbMembers = TunaDB.members.getAll();
        if (!TunaDB.state.connectedMysql) return profiles.length > 0 ? profiles : dbMembers;

        const key = (name) => String(name ?? '').trim().toLowerCase();
        const byName = new Map(profiles.map((p) => [key(p.nombre), p]));
        const byId = new Map(profiles.filter((p) => p.id).map((p) => [Number(p.id), p]));
        return dbMembers.map((m) => {
          const p = byId.get(Number(m.id)) || byName.get(key(m.nombre));
          if (!p) return m;
          const bio = String(m.biografia ?? '').trim();
          return {
            ...m,
            instrumento: key(p.instrumento?.es) === key(m.instrumento) ? p.instrumento : m.instrumento,
            foto: isStockPhoto(m.foto_url) ? p.foto : '',
            biografia: !bio || bio === SEED_BIO ? p.biografia : bio
          };
        });
      };

      let members = [];
      let selectedIdx = 0;

      const renderMemberCard = (idx, shouldScrollOnMobile = false) => {
        const m = members[idx];
        if (!m || !detailBox) return;
        selectedIdx = idx;
        const lang = getLang();
        const instr = localized(m.instrumento, lang);
        const bio = localized(m.biografia, lang) || 'Integrante activo de la Tuna de la Facultad de Derecho de Almería.';
        const photoUrl = resolvePhoto(m);

        const img = document.getElementById('member-detail-img') || detailBox.querySelector('img');
        const nameEl = document.getElementById('member-detail-name') || detailBox.querySelector('strong');
        const metaEl = document.getElementById('member-detail-meta') || detailBox.querySelectorAll('p')[0];
        const bioEl = document.getElementById('member-detail-bio') || detailBox.querySelectorAll('p')[1];

        if (img) {
          img.src = photoUrl;
          img.alt = m.nombre || 'Ficha del miembro de la Tuna';
        }
        if (nameEl) nameEl.textContent = m.nombre || '—';
        // Si el instrumento no trae traducciones, se escribe en español y lo traduce TunaI18n
        const metaLang = typeof m.instrumento === 'object' ? lang : 'es';
        if (metaEl) metaEl.textContent = formatMeta(instr, m.anio_ingreso, metaLang);
        if (bioEl) bioEl.textContent = bio;

        grid.querySelectorAll('.member-card').forEach((card) => {
          card.classList.toggle('active', Number(card.getAttribute('data-mem-idx')) === idx);
        });

        if (shouldScrollOnMobile && window.innerWidth <= 980) {
          detailBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };

      const renderGrid = () => {
        if (members.length === 0) {
          grid.innerHTML = '<div class="members-estado">No hay miembros disponibles.</div>';
          return;
        }
        const lang = getLang();
        grid.innerHTML = members.map((m, idx) => {
          const instr = localized(m.instrumento, lang);
          const photoUrl = resolvePhoto(m);
          return `
            <section class="tarjeta rounded-12 member-card" data-mem-idx="${idx}">
              <div class="d-flex gap-12 items-center">
                <div class="tuna-photo-frame w-80 h-80 rounded-50pct border-2-gold flex-none shadow-shadow-sm">
                  <img class="rounded-50pct" src="${esc(photoUrl)}" alt="${esc(m.nombre)}" loading="lazy">
                </div>
                <div class="d-flex flex-column gap-4 min-w-0">
                  <strong class="fs-14">${esc(m.nombre)}</strong>
                  <p class="texto-ayuda">${esc(instr)} (${esc(m.anio_ingreso)})</p>
                  <a class="etiqueta" href="#member-detail-panel">Ver ficha</a>
                </div>
              </div>
            </section>
          `;
        }).join('');

        // Responde toda la tarjeta; el enlace «Ver ficha» queda dentro para el teclado
        grid.querySelectorAll('.member-card').forEach((card) => {
          card.addEventListener('click', (e) => {
            e.preventDefault();
            renderMemberCard(Number(card.getAttribute('data-mem-idx')), true);
          });
        });

        renderMemberCard(selectedIdx < members.length ? selectedIdx : 0, false);
      };

      const backBtn = document.getElementById('member-back-btn');
      backBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      loadMembers().then((loaded) => {
        members = Array.isArray(loaded) ? loaded : [];
        renderGrid();

        let lastLang = getLang();
        const langObserver = new MutationObserver(() => {
          const nextLang = getLang();
          if (nextLang !== lastLang) {
            lastLang = nextLang;
            renderGrid();
          }
        });
        langObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      });
    }

    // Ofertas de la portada: precios y disponibilidad de MySQL
    document.querySelectorAll('[data-product]').forEach((card) => {
      if (!TunaDB.state.connectedMysql) return;
      const p = TunaDB.products.getById(card.getAttribute('data-product'));
      if (!p) { card.remove(); return; }
      const [now, before] = card.querySelectorAll('.price > *');
      const discount = card.querySelector('.offer-meta b');
      now.textContent = TunaApp.format.money(p.precio);
      before.textContent = p.precio_anterior ? TunaApp.format.money(p.precio_anterior) : '';
      if (p.precio_anterior) discount.textContent = `-${Math.round(100 - (p.precio * 100) / p.precio_anterior)} %`;
      else card.querySelector('.offer-meta').remove();
      card.querySelector('button').disabled = Number(p.stock) <= 0;
    });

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
        const poster = detailBox.querySelector('img');
        if (poster && c.cartel_url) poster.src = c.cartel_url;
        if (strong) strong.textContent = c.nombre;
        if (ps[0]) ps[0].textContent = `${TunaApp.format.date(c.fecha)} · ${c.lugar}`;
        if (ps[1]) ps[1].textContent = c.premios ? `Premios obtenidos: ${c.premios}` : 'Participación oficial de la Tuna de Derecho UAL.';
      };

      listCol.innerHTML = contests.map((c, idx) => `
        <section class="tarjeta">
          <div class="d-flex gap-14 items-center">
            <div class="tuna-photo-frame w-100 h-70 rounded-4 border-line flex-none">
              <img src="${esc(c.cartel_url || '../assets/img/galeria_auditorio.jpg')}" alt="${esc(c.nombre)}" loading="lazy">
            </div>
            <div class="d-flex flex-column gap-4">
              <strong class="fs-14">${esc(c.nombre)}</strong>
              <p class="texto-ayuda">${esc(TunaApp.format.date(c.fecha))} · ${esc(c.lugar)}</p>
              <a class="etiqueta" href="#detalle" data-cert-idx="${idx}">Ver detalle</a>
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
          <h1 class="pagina-titulo">${this.esc(title)}</h1>
          <p class="client-card-text mt-6">${this.esc(message)}</p>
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
        userBox.className = 'header-user-box';
        headerActions.appendChild(userBox);
      }

      const hasOwnLogout = headerActions.querySelector('[onclick="TunaApp.logout()"]');
      // En el área de cliente el «Cerrar sesión» viene en el HTML: la cuenta va delante de él
      if (hasOwnLogout && userBox.nextElementSibling !== hasOwnLogout) headerActions.insertBefore(userBox, hasOwnLogout);
      const logoutButton = hasOwnLogout ? '' : `
        <button type="button" onclick="TunaDB.auth.logout()" class="btn btn-outline">
          Cerrar sesión
        </button>
      `;

      if (user.rol === 'admin') {
        const cartBtn = headerActions.querySelector('.btn-header-cart');
        if (cartBtn) cartBtn.hidden = true;
        userBox.innerHTML = `
          <a href="${pathPrefix}admin/index.html" class="btn btn-primary">
            Panel Admin
          </a>
          ${logoutButton}
        `;
      } else {
        userBox.innerHTML = `
          <a href="${pathPrefix}cliente/index.html" class="btn btn-outline" title="Ver mi cuenta">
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

    const flashRaw = sessionStorage.getItem('tuna_flash_toast');
    if (flashRaw) {
      sessionStorage.removeItem('tuna_flash_toast');
      try {
        const { msg, type } = JSON.parse(flashRaw);
        if (msg) this.showToast(msg, type || 'info');
      } catch (_) {}
    }

    if (window.__TUNA_SERVER_STATE__?.sessionExpired) {
      this.showToast('Tu sesión se cerró automáticamente tras 15 minutos de inactividad.', 'info');
    }

    const isAdmin = user && user.rol === 'admin';
    const isClientOnlyFlow = path.includes('/visitante/accesocontratacion.html')
      || path.includes('/visitante/formulariocontratacion.html')
      || path.includes('/visitante/accesopedido.html')
      || path.includes('/visitante/direccionenvio.html')
      || path.includes('/visitante/metodopago.html');

    if (isAdmin && isClientOnlyFlow) {
      sessionStorage.setItem('tuna_flash_toast', JSON.stringify({
        msg: 'Estás conectado como administrador. Usa una cuenta de cliente para comprar o contratar.',
        type: 'info'
      }));
      window.location.replace('../admin/index.html');
      return;
    }

    if (path.includes('/visitante/accesocontratacion.html') && user && !isAdmin) {
      window.location.replace('FormularioContratacion.html' + (window.location.search || ''));
      return;
    }

    if (path.includes('/visitante/accesopedido.html') && user && !isAdmin) {
      window.location.replace('DireccionEnvio.html');
      return;
    }

    if (user && !isAdmin) {
      document.querySelectorAll('a[href="AccesoContratacion.html"]').forEach((a) => {
        a.setAttribute('href', 'FormularioContratacion.html');
      });
      document.querySelectorAll('a[href="AccesoPedido.html"]').forEach((a) => {
        a.setAttribute('href', 'DireccionEnvio.html');
      });
    }

    if (path.includes('/cliente/')) {
      if (!user) {
        window.location.href = '../visitante/Acceso.html';
        return;
      }
      if (isAdmin) {
        sessionStorage.setItem('tuna_flash_toast', JSON.stringify({
          msg: 'Estás conectado como administrador. Usa una cuenta de cliente para acceder al área de cliente.',
          type: 'info'
        }));
        window.location.replace('../admin/index.html');
        return;
      }
    } else if (path.includes('/admin/')) {
      if (!user) {
        window.location.href = '../visitante/Acceso.html?switch=admin';
      } else if (user.rol !== 'admin') {
        window.location.href = '../visitante/Acceso.html?switch=admin';
      }
    }
  },

  _notifKey: 'tuna_notifications_v1',

  getNotifications() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(this._notifKey) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  },

  saveNotifications(list) {
    try {
      sessionStorage.setItem(this._notifKey, JSON.stringify(list.slice(0, 15)));
    } catch (_) {}
    this.syncNotificationCenter();
  },

  renderNotificationCenter() {
    const container = document.querySelector('.header-actions') || document.querySelector('.admin-sidebar-top');
    if (!container || document.getElementById('tuna-notif-center')) return;

    const wrap = document.createElement('div');
    wrap.id = 'tuna-notif-center';
    wrap.className = 'notif-center';
    wrap.innerHTML = `
      <button type="button" class="notif-bell-btn" id="tuna-notif-toggle"
              aria-label="Notificaciones" aria-expanded="false" aria-controls="tuna-notif-panel" title="Notificaciones">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
        </svg>
      </button>
      <span class="notif-badge" id="tuna-notif-badge" aria-hidden="true" hidden>0</span>
      <div class="notif-panel" id="tuna-notif-panel" role="region" aria-label="Centro de notificaciones" hidden>
        <div class="notif-panel-header">
          <p class="notif-panel-title">Notificaciones</p>
          <button type="button" class="notif-clear-btn" id="tuna-notif-clear">Limpiar</button>
        </div>
        <ul class="notif-list" id="tuna-notif-list"></ul>
      </div>
    `;

    // Insertar justo después del selector de idioma si existe, o al principio
    const langSw = container.querySelector('.lang-switcher');
    if (langSw && langSw.nextSibling) {
      container.insertBefore(wrap, langSw.nextSibling);
    } else {
      container.prepend(wrap);
    }

    const toggleBtn = wrap.querySelector('#tuna-notif-toggle');
    const panel = wrap.querySelector('#tuna-notif-panel');
    const clearBtn = wrap.querySelector('#tuna-notif-clear');

    const closePanel = () => {
      panel.hidden = true;
      toggleBtn.setAttribute('aria-expanded', 'false');
    };

    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = panel.hidden;
      panel.hidden = !willOpen;
      toggleBtn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) {
        // Evitar desbordamiento horizontal en cualquier pantalla (cabecera o sidebar admin)
        panel.style.left = '';
        panel.style.right = '';
        const rect = panel.getBoundingClientRect();
        if (rect.left < 12) {
          panel.style.left = '0';
          panel.style.right = 'auto';
        } else if (rect.right > window.innerWidth - 12) {
          panel.style.right = '0';
          panel.style.left = 'auto';
        }
        const updated = this.getNotifications().map((n) => ({ ...n, unread: false }));
        this.saveNotifications(updated);
      }
    });

    clearBtn.addEventListener('click', () => {
      this.saveNotifications([]);
    });

    document.addEventListener('click', (e) => {
      if (!panel.hidden && !wrap.contains(e.target)) closePanel();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !panel.hidden) closePanel();
    });

    this.syncNotificationCenter();
  },

  syncNotificationCenter() {
    const badge = document.getElementById('tuna-notif-badge');
    const listEl = document.getElementById('tuna-notif-list');
    if (!badge || !listEl) return;

    const items = this.getNotifications();
    const unread = items.filter((n) => n.unread).length;

    if (unread > 0) {
      badge.textContent = unread > 9 ? '9+' : String(unread);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }

    if (!items.length) {
      listEl.innerHTML = '<li class="notif-empty">No tienes notificaciones recientes.</li>';
      return;
    }

    listEl.innerHTML = items.map((n) => {
      const safeType = ['success', 'error', 'warning', 'info'].includes(n.type) ? n.type : 'info';
      return `
        <li class="notif-item notif-item--${safeType}${n.unread ? ' is-unread' : ''}">
          <span class="notif-item-dot" aria-hidden="true"></span>
          <div class="notif-item-content">
            <span class="notif-item-msg">${this.format.esc(n.message)}</span>
            <span class="notif-item-time">${this.format.esc(n.time || '')}</span>
          </div>
        </li>
      `;
    }).join('');
  },

  showToast(message, type = 'info') {
    const safeType = ['success', 'error', 'warning', 'info'].includes(type) ? type : 'info';
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');

    // Guardar en el centro de notificaciones superior
    const current = this.getNotifications();
    current.unshift({
      message: String(message),
      type: safeType,
      time: `${hh}:${mm}`,
      unread: true,
    });
    this.saveNotifications(current);

    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.setAttribute('aria-live', 'polite');
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast-message toast-message--${safeType}`;
    toast.setAttribute('role', safeType === 'error' ? 'alert' : 'status');
    const icon = safeType === 'success' ? '✓' : (safeType === 'error' ? '!' : (safeType === 'warning' ? '⚠' : 'i'));
    toast.innerHTML = `
      <span class="toast-icon" aria-hidden="true">${icon}</span>
      <span class="toast-body">${this.format.esc(message)}</span>
      <button type="button" class="toast-close" aria-label="Cerrar notificación"><span aria-hidden="true">&times;</span></button>
      <span class="toast-progress" aria-hidden="true"></span>
    `;

    // Máximo 3 toasts visibles a la vez arriba
    while (container.children.length >= 3) {
      container.firstElementChild.remove();
    }
    container.appendChild(toast);

    const dismiss = () => {
      if (toast.dataset.closing) return;
      toast.dataset.closing = '1';
      toast.classList.add('toast-closing');
      setTimeout(() => toast.remove(), 260);
    };

    toast.querySelector('.toast-close')?.addEventListener('click', dismiss);

    let remaining = 4200;
    let startedAt = Date.now();
    let timer = setTimeout(dismiss, remaining);

    toast.addEventListener('mouseenter', () => {
      clearTimeout(timer);
      remaining = Math.max(400, remaining - (Date.now() - startedAt));
    });
    toast.addEventListener('mouseleave', () => {
      startedAt = Date.now();
      timer = setTimeout(dismiss, remaining);
    });
  },

  renderHomeDynamicContent() {
    const agendaEl = document.getElementById('home-agenda-list');
    const heroTitle = document.getElementById('home-hero-title');
    if (!agendaEl && !heroTitle) return;

    const settings = TunaDB.home?.getSettings?.();
    if (settings) {
      const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el && val) el.textContent = val;
      };
      setTxt('home-hero-kicker', settings.portada_subtitulo);
      setTxt('home-hero-title', settings.portada_titulo);
      setTxt('home-hero-lead', settings.portada_descripcion);
      setTxt('home-stat-awards', settings.galardones);
      setTxt('home-stat-albums', settings.albumes_grabados);
      setTxt('home-stat-events', settings.rondas_bodas);
    }

    if (agendaEl) {
      const list = (TunaDB.home?.getPerformances?.() || []).filter((p) => p.publica !== false);
      if (list.length) {
        const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
        const fmtDate = (iso, hora) => {
          const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
          const dateTxt = m ? `${Number(m[3])} de ${months[Number(m[2]) - 1] || m[2]}` : (iso || '');
          return hora ? `${dateTxt} · ${hora} h` : dateTxt;
        };
        agendaEl.innerHTML = list.map((act) => `
          <div class="agenda-item">
            <time datetime="${this.format.esc(act.fecha)}">${this.format.esc(fmtDate(act.fecha, act.hora))}</time>
            <strong>${this.format.esc(act.titulo)}</strong>
            <span>${this.format.esc(act.lugar)}</span>
          </div>
        `).join('');
      }
    }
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
      'Contratacion.html': [['Contratar', 'AccesoContratacion.html']],
      'Multimedia.html': [['Vídeos', 'Videos.html'], ['Fotos', 'Fotos.html']],
      'Tienda.html': [['Catálogo', 'Catalogo.html'], ['Cesta de la compra', 'Cesta.html']],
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
      // Flecha para abrir las subopciones dentro del menú plegado (☰); en escritorio se oculta
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'nav-dropdown-toggle';
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', `Opciones de ${link.textContent.trim()}`);
      toggle.addEventListener('click', () => {
        toggle.setAttribute('aria-expanded', String(wrapper.classList.toggle('is-open')));
      });
      wrapper.appendChild(toggle);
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
      { label: 'Editar página de inicio', href: 'Portada.html' },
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

  initImageLoaders() {
    const watchImg = (img) => {
      if (!img || img.dataset.tunaLoadBound) return;
      const frame = img.closest('.tuna-photo-frame');
      if (!frame) return;
      img.dataset.tunaLoadBound = '1';
      if (img.complete && img.naturalWidth > 0) return;

      frame.classList.add('is-loading');
      img.classList.add('img-pending');
      const done = () => {
        frame.classList.remove('is-loading');
        img.classList.remove('img-pending');
      };
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    };

    document.querySelectorAll('.tuna-photo-frame img').forEach(watchImg);
    new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        m.addedNodes.forEach((node) => {
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          if (node.matches?.('.tuna-photo-frame img')) watchImg(node);
          node.querySelectorAll?.('.tuna-photo-frame img').forEach(watchImg);
        });
      });
    }).observe(document.body, { childList: true, subtree: true });
  },

  initTopProgressBar() {
    if (document.getElementById('tuna-top-progress')) return;
    const bar = document.createElement('div');
    bar.id = 'tuna-top-progress';
    bar.className = 'tuna-top-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.prepend(bar);

    document.addEventListener('click', (e) => {
      const a = e.target.closest?.('a[href]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const href = a.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;
      if (a.target === '_blank' || a.hasAttribute('download')) return;
      bar.classList.add('is-active');
    });

    window.addEventListener('pageshow', () => bar.classList.remove('is-active'));
  },

  renderFloatingContact() {
    if (document.querySelector('.floating-tuna-contact')) return;

    const widget = document.createElement('aside');
    widget.className = 'floating-tuna-contact';
    widget.setAttribute('aria-label', 'Contacta a la tuna');
    widget.innerHTML = `
      <button type="button" class="floating-contact-toggle" aria-label="Mostrar opciones de contacto" aria-expanded="false" aria-controls="floating-contact-panel" title="Contacta a la tuna">
        <svg class="d-block" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
        </svg>
      </button>
      <div class="floating-contact-panel" id="floating-contact-panel"><div class="floating-contact-panel-inner">
      <div class="contact-badge-label">
        <span class="sub">Contacta a la tuna</span>
        <a href="tel:685995510" class="phone-num" title="Llamar directamente a la Tuna">685 99 55 10</a>
      </div>
      <div class="floating-sep"></div>
      <div class="floating-icons-group">
        <a href="https://wa.me/34685995510" target="_blank" rel="noopener noreferrer" class="floating-btn-icon floating-wa" aria-label="Escribir por WhatsApp al 685 99 55 10 (abre en nueva pestaña)" title="Escribir por WhatsApp al 685 99 55 10">
          <svg class="d-block" width="20" height="20" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/>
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

/**
 * Límites realistas en los campos numéricos y de fecha (atributos min/max/step).
 * El navegador impide elegir valores absurdos (nacido hace 200 años, evento en el año 9999,
 * stock negativo...) y el servidor PHP vuelve a comprobar los mismos rangos en Validator.php.
 */
const TunaInputLimits = {
  iso(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },
  yearsFromToday(years) {
    const d = new Date();
    d.setFullYear(d.getFullYear() + years);
    return this.iso(d);
  },
  set(el, attrs) {
    if (!el) return;
    Object.entries(attrs).forEach(([k, v]) => { if (!el.hasAttribute(k)) el.setAttribute(k, v); });
  },
  apply(root = document) {
    const page = (window.location.pathname.split('/').pop() || '').toLowerCase();
    const today = this.iso(new Date());
    const in2y = this.yearsFromToday(2);
    const thisYear = new Date().getFullYear();

    // Fecha de nacimiento: entre 14 y 120 años (igual que Validator::birthDate)
    root.querySelectorAll('#reg-fnac, #acc-fnac').forEach((el) =>
      this.set(el, { min: this.yearsFromToday(-120), max: this.yearsFromToday(-14) }));

    if (page === 'formulariocontratacion.html') {
      root.querySelectorAll('main input[type="date"]').forEach((el) => this.set(el, { min: today, max: in2y }));
      root.querySelectorAll('main input[type="number"]').forEach((el) => this.set(el, { min: '1', max: '5000', step: '1' }));
    }

    root.querySelectorAll('#perf-fecha').forEach((el) => this.set(el, { min: '1993-01-01', max: in2y }));

    if (page.startsWith('miembro')) {
      root.querySelectorAll('main input[type="number"]').forEach((el) =>
        this.set(el, { min: '1993', max: String(thisYear + 1), step: '1' }));
    }

    if (page.startsWith('producto')) {
      root.querySelectorAll('main input[type="number"]').forEach((el) => {
        const isPrice = /0,00|precio|price/i.test(el.placeholder + el.id);
        this.set(el, isPrice ? { min: '0.50', max: '5000', step: '0.01' } : { min: '0', max: '10000', step: '1' });
      });
    }
  }
};

// WCAG 2.4.1 (nivel A): enlace «Saltar al contenido principal», primer elemento enfocable de cada página
function addSkipLink() {
  const main = document.querySelector('main');
  if (!main || document.querySelector('.skip-link')) return;
  if (!main.id) main.id = 'contenido-principal';
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  const link = document.createElement('a');
  link.className = 'skip-link';
  link.href = `#${main.id}`;
  link.textContent = 'Saltar al contenido principal';
  link.addEventListener('click', (e) => {
    e.preventDefault();
    main.focus();
    main.scrollIntoView();
  });
  document.body.prepend(link);
}

// WCAG 2.1.2: los diálogos se cierran con Esc (preferencias de cookies y ampliación de fotos)
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const cookieModal = document.getElementById('tuna-cookie-modal');
  if (cookieModal) { cookieModal.remove(); return; }
  const lightbox = document.getElementById('global-lightbox-modal');
  if (lightbox && lightbox.style.display !== 'none' && typeof closeLightbox === 'function') closeLightbox();
});

document.addEventListener('DOMContentLoaded', () => {
  addSkipLink();
  TunaInputLimits.apply();
  // Los formularios que se pintan después (panel de administración) reciben los límites al enfocarlos
  document.addEventListener('focusin', (e) => {
    if (e.target.matches?.('input[type="date"], input[type="number"]')) TunaInputLimits.apply();
  });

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
  TunaApp.initImageLoaders();
  TunaApp.initTopProgressBar();
  TunaApp.renderHomeDynamicContent();

  // Inicializar Multi-idioma, Notificaciones, Cookies RGPD y funciones AJAX MySQL dinámico
  TunaAjaxFeatures.initPublicMembersAndContests();
  TunaI18n.init();
  TunaApp.renderNotificationCenter();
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

function openLightbox(src, caption, index = 0, total = 1, sources = []) {
  if (!src) return;
  let modal = document.getElementById('global-lightbox-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'global-lightbox-modal';
    modal.className = 'lightbox';
    modal.innerHTML = `
      <div class="lightbox-contenido" onclick="event.stopPropagation()">
        <img class="lightbox-img" id="lightbox-img" src="">
        <p class="lightbox-pie" id="lightbox-caption"></p>
        <span class="lightbox-contador" id="lightbox-contador"></span>
      </div>
      <div class="lightbox-cerrar" role="button" aria-label="Cerrar" tabindex="0">
        <i class="fa-solid fa-xmark"></i>
      </div>
      <div class="lightbox-prev lightbox-nav" role="button" aria-label="Foto anterior" tabindex="0">
        <i class="fa-solid fa-chevron-left"></i>
      </div>
      <div class="lightbox-next lightbox-nav" role="button" aria-label="Foto siguiente" tabindex="0">
        <i class="fa-solid fa-chevron-right"></i>
      </div>
    `;
    modal.addEventListener('click', closeLightbox);
    document.body.appendChild(modal);

    // Listeners de navegación (se añaden una sola vez al crear el modal)
    const btnPrev = modal.querySelector('.lightbox-prev');
    const btnNext = modal.querySelector('.lightbox-next');
    const btnCerrar = modal.querySelector('.lightbox-cerrar');
    btnPrev.addEventListener('click', (e) => { e.stopPropagation(); navegarLightbox(-1); });
    btnNext.addEventListener('click', (e) => { e.stopPropagation(); navegarLightbox(1); });
    btnCerrar.addEventListener('click', (e) => { e.stopPropagation(); closeLightbox(); });

    // Soporte de teclado para los divs simulando botones
    const handleKey = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (e.target.classList.contains('lightbox-cerrar')) closeLightbox();
        else if (e.target.classList.contains('lightbox-prev')) navegarLightbox(-1);
        else if (e.target.classList.contains('lightbox-next')) navegarLightbox(1);
      }
    };
    btnPrev.addEventListener('keydown', handleKey);
    btnNext.addEventListener('keydown', handleKey);
    btnCerrar.addEventListener('keydown', handleKey);
  }

  const imgEl = document.getElementById('lightbox-img');
  const capEl = document.getElementById('lightbox-caption');

  imgEl.src = src;
  capEl.textContent = caption || 'Tuna de la Facultad de Derecho de Almería';

  modal.dataset.index = index;
  modal.dataset.total = total;
  modal.dataset.sources = JSON.stringify(sources);

  actualizarNavLightbox();
  modal.style.display = 'flex';
}

function navegarLightbox(direccion) {
  const modal = document.getElementById('global-lightbox-modal');
  if (!modal) return;

  let nuevoIndex = parseInt(modal.dataset.index, 10) + direccion;
  const totalActual = parseInt(modal.dataset.total, 10);
  if (nuevoIndex < 0) nuevoIndex = 0;
  if (nuevoIndex >= totalActual) nuevoIndex = totalActual - 1;

  const imgEl = document.getElementById('lightbox-img');
  const capEl = document.getElementById('lightbox-caption');

  try {
    const srcs = JSON.parse(modal.dataset.sources || '[]');
    if (srcs[nuevoIndex]) {
      imgEl.src = srcs[nuevoIndex].src;
      capEl.textContent = srcs[nuevoIndex].alt || capEl.textContent;
    }
  } catch (_) {}

  modal.dataset.index = nuevoIndex;
  actualizarNavLightbox();
}

function actualizarNavLightbox() {
  const modal = document.getElementById('global-lightbox-modal');
  if (!modal) return;
  const index = parseInt(modal.dataset.index, 10);
  const total = parseInt(modal.dataset.total, 10);
  const btnPrev = modal.querySelector('.lightbox-prev');
  const btnNext = modal.querySelector('.lightbox-next');
  const contador = document.getElementById('lightbox-contador');

  if (contador) contador.textContent = `${index + 1} / ${total}`;
  if (btnPrev) btnPrev.style.display = index > 0 ? 'flex' : 'none';
  if (btnNext) btnNext.style.display = index < total - 1 ? 'flex' : 'none';
}

function closeLightbox() {
  const modal = document.getElementById('global-lightbox-modal');
  if (modal) modal.style.display = 'none';
}
