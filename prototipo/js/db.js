/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Adaptador Cliente-Servidor MVC (db.js) -> PHP 8 + PDO MySQL (XAMPP)
 * Sincroniza estado inicial desde `api.php?controller=bootstrap&action=state`
 * y ejecuta todas las operaciones de escritura/consulta mediante AJAX (fetch JSON/XML) contra MySQL.
 */

const TunaDB = {
  state: {
    connectedMysql: false,
    stripeConfigured: false,
    stripeMode: 'unconfigured',
    csrfToken: '',
    lang: 'es',
    cookieConsent: null,
    currentUser: null,
    users: [],
    products: [],
    members: [],
    contests: [],
    songs: [],
    homeSettings: null,
    performances: [],
    bookedDates: [],
    contracts: [],
    orders: [],
    joinApplications: [],
    auditLogs: [],
    dbOffline: false,
    dbError: ''
  },

  clearTransientUserStorage() {
    ['tuna_db_session', 'tuna_cart', 'tuna_checkout_address', 'tuna_checkout_payment', 'tuna_last_confirmed_order', 'tuna_cart_initialized_empty_v1']
      .forEach((k) => { try { localStorage.removeItem(k); } catch (_) {} });
    try { sessionStorage.removeItem('tuna_checkout_payment_details'); } catch (_) {}
  },

  persistMinimalSessionUser(user) {
    if (!user) {
      try { localStorage.removeItem('tuna_db_session'); } catch (_) {}
      return;
    }
    try {
      localStorage.setItem('tuna_db_session', JSON.stringify({
        id: user.id,
        nombre: user.nombre,
        apellidos: user.apellidos || '',
        email: user.email,
        rol: user.rol
      }));
    } catch (_) {}
  },

  apiBasePath() {
    const p = window.location.pathname.replace(/\\/g, '/').toLowerCase();
    if (p.includes('/visitante/') || p.includes('/cliente/') || p.includes('/admin/')) {
      return '../api.php';
    }
    if (p.includes('/prototipo/')) {
      return 'api.php';
    }
    return 'prototipo/api.php';
  },

  apiUrl(controller, action, queryParams = {}) {
    const params = new URLSearchParams({ controller, action });
    Object.entries(queryParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        params.set(k, String(v));
      }
    });
    return `${this.apiBasePath()}?${params.toString()}`;
  },

  init() {
    const srv = window.__TUNA_SERVER_STATE__;
    if (srv && srv.connectedMysql) {
      this.hydrateFromServer(srv);
      return;
    }
    if (window.location.protocol !== 'file:') {
      this.state.dbOffline = true;
      this.state.dbError = srv?.dbError || 'El servicio de base de datos no está disponible temporalmente.';
      this.state.csrfToken = srv?.csrfToken || '';
      this.state.lang = srv?.lang || 'es';
      return;
    }
    // Respaldo local únicamente si el archivo se abre con file:// fuera de XAMPP
    this.initLocalFallback();
  },

  hydrateFromServer(srv) {
    this.state.connectedMysql = true;
    this.state.stripeConfigured = Boolean(srv.stripeConfigured);
    this.state.stripeMode = srv.stripeMode || 'unconfigured';
    this.state.csrfToken = srv.csrfToken || this.state.csrfToken;
    this.state.lang = srv.lang || 'es';
    this.state.cookieConsent = srv.cookieConsent || null;
    this.state.currentUser = srv.currentUser || null;
    if (Array.isArray(srv.users)) this.state.users = srv.users;
    if (Array.isArray(srv.products)) this.state.products = srv.products;
    if (Array.isArray(srv.members)) this.state.members = srv.members;
    if (Array.isArray(srv.contests)) this.state.contests = srv.contests;
    if (Array.isArray(srv.songs)) this.state.songs = srv.songs;
    if (srv.homeSettings && typeof srv.homeSettings === 'object') this.state.homeSettings = srv.homeSettings;
    if (Array.isArray(srv.performances)) this.state.performances = srv.performances;
    if (Array.isArray(srv.bookedDates)) this.state.bookedDates = srv.bookedDates;
    if (Array.isArray(srv.contracts)) this.state.contracts = srv.contracts;
    if (Array.isArray(srv.orders)) this.state.orders = srv.orders;
    if (Array.isArray(srv.joinApplications)) this.state.joinApplications = srv.joinApplications;
    if (Array.isArray(srv.auditLogs)) this.state.auditLogs = srv.auditLogs;

    let prevUid = null;
    try { prevUid = sessionStorage.getItem('tuna_active_uid'); } catch (_) {}
    const nextUid = this.state.currentUser ? String(this.state.currentUser.id) : null;

    if (prevUid && prevUid !== nextUid) {
      this.clearTransientUserStorage();
    }

    if (this.state.currentUser) {
      try { sessionStorage.setItem('tuna_active_uid', nextUid); } catch (_) {}
      this.persistMinimalSessionUser(this.state.currentUser);
    } else {
      try { sessionStorage.removeItem('tuna_active_uid'); } catch (_) {}
      this.persistMinimalSessionUser(null);
    }
  },

  async refreshFromMysql() {
    if (window.location.protocol === 'file:') return this.state;
    try {
      const res = await this.request('bootstrap', 'jsonState', {}, 'GET');
      if (res.success && res.state) {
        this.hydrateFromServer(res.state);
      }
    } catch (_) {}
    return this.state;
  },

  async request(controller, action, payload = {}, method = 'POST') {
    const isGet = method.toUpperCase() === 'GET';
    const url = this.apiUrl(controller, action, isGet ? payload : {});
    const headers = { Accept: 'application/json' };
    const fetchOpts = { method: method.toUpperCase(), credentials: 'same-origin', headers };

    if (!isGet) {
      if (this.state.csrfToken) {
        headers['X-CSRF-Token'] = this.state.csrfToken;
      }
      if (Object.values(payload).some((v) => v instanceof File)) {
        // Con ficheros se envía como formulario; el Content-Type (con su boundary) lo pone el navegador
        const form = new FormData();
        Object.entries(payload).forEach(([k, v]) => { if (v !== undefined && v !== null) form.append(k, v); });
        form.append('_csrf', this.state.csrfToken || '');
        fetchOpts.body = form;
      } else {
        headers['Content-Type'] = 'application/json';
        fetchOpts.body = JSON.stringify({ ...payload, _csrf: this.state.csrfToken });
      }
    }

    let response;
    let data;
    try {
      response = await fetch(url, fetchOpts);
      data = await response.json();
    } catch (_) {
      return { success: false, error: 'No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.' };
    }
    if (data && data.csrfToken) {
      this.state.csrfToken = data.csrfToken;
    }
    if (response.status === 401 && data?.code === 'UNAUTHENTICATED') {
      const p = window.location.pathname.replace(/\\/g, '/').toLowerCase();
      const inProtectedArea = p.includes('/admin/') || p.includes('/cliente/');
      if (inProtectedArea || this.state.currentUser) {
        this.state.currentUser = null;
        this.persistMinimalSessionUser(null);
        try {
          sessionStorage.setItem('tuna_flash_toast', JSON.stringify({
            msg: 'Tu sesión ha caducado por inactividad. Inicia sesión de nuevo para continuar.',
            type: 'warning'
          }));
        } catch (_) {}
        if (inProtectedArea) {
          const target = p.includes('/admin/') ? '../visitante/Acceso.html?switch=admin' : '../visitante/Acceso.html';
          setTimeout(() => { window.location.href = target; }, 350);
        }
      }
    }
    return data;
  },

  initLocalFallback() {
    if (!localStorage.getItem('tuna_db_initialized_v2')) {
      const products = [
        { id: 1, codigo: 'prod-1', nombre: 'Capa tradicional de paño', categoria: 'indumentaria', categoria_nombre: 'Indumentaria & Capas', precio: 25.00, stock: 18, opciones: 'S|M|L|XL', imagen_url: '../assets/img/prod_capa.jpg', descripcion: 'Confeccionada en paño negro de máxima calidad con forro interior rojo púrpura.' },
        { id: 2, codigo: 'prod-2', nombre: 'CD XXV Aniversario', categoria: 'musica', categoria_nombre: 'Música & Discos', precio: 12.00, stock: 35, opciones: 'CD Físico|Edición Digipack', imagen_url: '../assets/img/prod_cd_vinilo.jpg', descripcion: 'Grabación oficial conmemorativa del XXV Aniversario con 16 temas.' },
        { id: 3, codigo: 'prod-3', nombre: 'Sudadera Derecho Almería', categoria: 'indumentaria', categoria_nombre: 'Indumentaria & Capas', precio: 28.00, stock: 29, opciones: 'S|M|L|XL|XXL', imagen_url: '../assets/img/prod_sudadera.jpg', descripcion: 'Algodón orgánico granate institucional con escudo bordado en hilo dorado.' },
        { id: 4, codigo: 'prod-4', nombre: 'Pandero decorado con cintas', categoria: 'instrumentos', categoria_nombre: 'Instrumentos & Cintas', precio: 18.00, stock: 19, opciones: '20 cm|25 cm (Estándar)|28 cm', imagen_url: '../assets/img/prod_pandero.jpg', descripcion: 'Pandereta de madera de haya con piel tensada a mano y cintas.' },
        { id: 5, codigo: 'prod-5', nombre: 'Parche oficial bordado UAL', categoria: 'recuerdos', categoria_nombre: 'Recuerdos & Souvenirs', precio: 6.00, stock: 70, opciones: '8 cm redondo|10 cm escudo', imagen_url: '../assets/img/prod_parche.jpg', descripcion: 'Emblema oficial bordado con hilo de oro y seda.' },
        { id: 6, codigo: 'prod-6', nombre: 'Camiseta de la tuna', categoria: 'indumentaria', categoria_nombre: 'Indumentaria & Capas', precio: 15.00, stock: 31, opciones: 'S|M|L|XL', imagen_url: '../assets/img/prod_camiseta_escudo.jpg', descripcion: 'Camiseta 100% algodón con escudo de Derecho y lema en espalda.' },
        { id: 7, codigo: 'prod-7', nombre: 'Cinta de colores', categoria: 'instrumentos', categoria_nombre: 'Instrumentos & Cintas', precio: 4.00, stock: 170, opciones: 'Rojo Derecho|Blanco Almería|Oro Gala', imagen_url: '../assets/img/prod_taza_cintas.jpg', descripcion: 'Cinta de raso de 1 metro con orla dorada.' },
        { id: 8, codigo: 'prod-8', nombre: 'Cancionero impreso ilustrado', categoria: 'musica', categoria_nombre: 'Música & Discos', precio: 12.00, stock: 28, opciones: 'Edición Rústica|Edición Tapa Dura', imagen_url: '../assets/img/prod_cancionero.jpg', descripcion: 'Libro de 140 páginas con acordes y letras históricas.' }
      ];
      const members = [
        { id: 1, nombre: 'Álvaro Ramos', instrumento: 'Guitarra', anio_ingreso: 2019, foto_url: '../assets/img/galeria_barco_almeria.jpg', biografia: 'Toca desde los 12 años y se unió en primero de carrera.' },
        { id: 2, nombre: 'Daniel Cortés', instrumento: 'Bandurria', anio_ingreso: 2021, foto_url: '../assets/img/galeria_catedral_nocturna.jpg', biografia: 'Primera bandurria solista en certámenes nacionales.' },
        { id: 3, nombre: 'Irene Vega', instrumento: 'Laúd', anio_ingreso: 2022, foto_url: '../assets/img/galeria_estandarte_valencia.jpg', biografia: 'Arreglista de boleros y pasacalles.' },
        { id: 4, nombre: 'Hugo Santos', instrumento: 'Pandero', anio_ingreso: 2023, foto_url: '../assets/img/galeria_grupo_plaza.jpg', biografia: 'Especialista en baile de pandero acrobático.' },
        { id: 5, nombre: 'Nuria Lara', instrumento: 'Acordeón', anio_ingreso: 2024, foto_url: '../assets/img/galeria_puente_nocturno.jpg', biografia: 'Aporta armonía tradicional en rondas nocturnas.' },
        { id: 6, nombre: 'Diego Marín', instrumento: 'Voz', anio_ingreso: 2020, foto_url: '../assets/img/galeria_ronda_nocturna.jpg', biografia: 'Solista vocal de serenatas y actos académicos.' }
      ];
      const contests = [
        { id: 1, nombre: 'Certamen Nacional de Tunas', fecha: '2025-03-12', lugar: 'Almería', premios: 'Mejor pandero y mejor tuna del certamen' },
        { id: 2, nombre: 'Festival de Primavera', fecha: '2024-04-20', lugar: 'Granada', premios: 'Premio a la mejor ronda nocturna' },
        { id: 3, nombre: 'Certamen Ciudad Universitaria', fecha: '2023-05-13', lugar: 'Murcia', premios: 'Mejor solista y pasacalles' },
        { id: 4, nombre: 'Encuentro Internacional', fecha: '2022-12-03', lugar: 'Madrid', premios: 'Tuna más simpática' }
      ];
      localStorage.setItem('tuna_db_products', JSON.stringify(products));
      localStorage.setItem('tuna_db_members', JSON.stringify(members));
      localStorage.setItem('tuna_db_contests', JSON.stringify(contests));
      localStorage.setItem('tuna_db_initialized_v2', 'true');
    }
    this.state.products = JSON.parse(localStorage.getItem('tuna_db_products') || '[]');
    this.state.members = JSON.parse(localStorage.getItem('tuna_db_members') || '[]');
    this.state.contests = JSON.parse(localStorage.getItem('tuna_db_contests') || '[]');
    try {
      this.state.currentUser = JSON.parse(localStorage.getItem('tuna_db_session') || 'null');
    } catch (_) {
      this.state.currentUser = null;
    }
  },

  // -------------------------------------------------------------
  // AUTENTICACIÓN Y SESIÓN (conectada a AuthController.php)
  // -------------------------------------------------------------
  auth: {
    getCurrentUser() {
      if (TunaDB.state.connectedMysql) {
        return TunaDB.state.currentUser;
      }
      try {
        return JSON.parse(localStorage.getItem('tuna_db_session') || 'null');
      } catch (_) {
        return null;
      }
    },

    async loginAsync(email, password) {
      const prevUid = TunaDB.state.currentUser ? String(TunaDB.state.currentUser.id) : null;
      const res = await TunaDB.request('auth', 'login', { email, password }, 'POST');
      if (res.success && res.user) {
        if (prevUid && prevUid !== String(res.user.id)) {
          TunaDB.clearTransientUserStorage();
        }
        TunaDB.state.currentUser = res.user;
        try { sessionStorage.setItem('tuna_active_uid', String(res.user.id)); } catch (_) {}
        TunaDB.persistMinimalSessionUser(res.user);
      }
      return res;
    },

    async registerAsync(data) {
      const res = await TunaDB.request('auth', 'register', data, 'POST');
      if (res.success && res.user) {
        TunaDB.state.currentUser = res.user;
        try { sessionStorage.setItem('tuna_active_uid', String(res.user.id)); } catch (_) {}
        TunaDB.persistMinimalSessionUser(res.user);
      }
      return res;
    },

    async logout() {
      const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
      if (TunaDB.state.csrfToken) headers['X-CSRF-Token'] = TunaDB.state.csrfToken;
      TunaDB.clearTransientUserStorage();
      try { sessionStorage.removeItem('tuna_active_uid'); } catch (_) {}
      TunaDB.state.currentUser = null;

      try {
        await Promise.race([
          fetch(TunaDB.apiUrl('auth', 'logout'), {
            method: 'POST',
            credentials: 'same-origin',
            headers,
            body: JSON.stringify({ _csrf: TunaDB.state.csrfToken || '' })
          }),
          new Promise((resolve) => setTimeout(resolve, 1200))
        ]);
      } catch (_) {}

      try {
        sessionStorage.setItem('tuna_flash_toast', JSON.stringify({
          msg: 'Sesión cerrada con éxito.',
          type: 'info'
        }));
      } catch (_) {}

      const inSubfolder = /\/(visitante|cliente|admin)\//i.test(window.location.pathname.replace(/\\/g, '/'));
      window.location.replace((inSubfolder ? '../' : '') + 'visitante/index.html');
    },

    checkRouteGuard(requiredRole) {
      const current = this.getCurrentUser();
      if (!current) {
        window.location.href = '../visitante/Acceso.html';
        return false;
      }
      if (requiredRole === 'admin' && current.rol !== 'admin') {
        window.location.href = '../visitante/index.html';
        return false;
      }
      return true;
    }
  },

  // -------------------------------------------------------------
  // USUARIOS Y PERFIL
  // -------------------------------------------------------------
  users: {
    getAll() {
      return TunaDB.state.users;
    },
    async deactivateAsync(id) {
      const res = await TunaDB.request('auth', 'deactivateClient', { id });
      if (res.success && Array.isArray(res.users)) TunaDB.state.users = res.users;
      return res;
    },
    getById(id) {
      return TunaDB.state.users.find(u => Number(u.id) === Number(id)) || null;
    },
    async updateProfileAsync(data) {
      const res = await TunaDB.request('auth', 'updateProfile', data, 'POST');
      if (res.success && res.user) {
        TunaDB.state.currentUser = res.user;
        TunaDB.persistMinimalSessionUser(res.user);
      }
      return res;
    },
    async changePasswordAsync(data) {
      return TunaDB.request('auth', 'changePassword', data, 'POST');
    }
  },

  // -------------------------------------------------------------
  // PRODUCTOS (Tienda + CRUD Admin multicriterio)
  // -------------------------------------------------------------
  products: {
    getAll() {
      return TunaDB.state.products;
    },
    getById(id) {
      return TunaDB.state.products.find(p => Number(p.id) === Number(id) || p.codigo === id) || null;
    },
    async filterAsync(filters = {}) {
      const res = await TunaDB.request('product', 'list', filters, 'GET');
      if (res.success && Array.isArray(res.products)) {
        return res.products;
      }
      return this.getAll();
    },
    async createAsync(data) {
      const res = await TunaDB.request('product', 'create', data, 'POST');
      if (res.success && Array.isArray(res.products)) {
        TunaDB.state.products = res.products;
      }
      return res;
    },
    async updateAsync(data) {
      const res = await TunaDB.request('product', 'update', data, 'POST');
      if (res.success && Array.isArray(res.products)) {
        TunaDB.state.products = res.products;
      }
      return res;
    },
    async deleteAsync(id) {
      const res = await TunaDB.request('product', 'delete', { id }, 'POST');
      if (res.success && Array.isArray(res.products)) {
        TunaDB.state.products = res.products;
      }
      return res;
    }
  },

  // -------------------------------------------------------------
  // MIEMBROS Y CAPTACIÓN (CRUD Admin + Formulario Únete)
  // -------------------------------------------------------------
  members: {
    getAll() {
      return TunaDB.state.members;
    },
    getById(id) {
      return TunaDB.state.members.find(m => Number(m.id) === Number(id)) || null;
    },
    async filterAsync(filters = {}) {
      const res = await TunaDB.request('member', 'list', filters, 'GET');
      return res.success && Array.isArray(res.members) ? res.members : this.getAll();
    },
    async createAsync(data) {
      const res = await TunaDB.request('member', 'create', data, 'POST');
      if (res.success && Array.isArray(res.members)) TunaDB.state.members = res.members;
      return res;
    },
    async updateAsync(data) {
      const res = await TunaDB.request('member', 'update', data, 'POST');
      if (res.success && Array.isArray(res.members)) TunaDB.state.members = res.members;
      return res;
    },
    async deleteAsync(id) {
      const res = await TunaDB.request('member', 'delete', { id }, 'POST');
      if (res.success && Array.isArray(res.members)) TunaDB.state.members = res.members;
      return res;
    },
    async applyJoinAsync(data) {
      return TunaDB.request('member', 'applyJoin', data, 'POST');
    },
    getJoinApplications() {
      return TunaDB.state.joinApplications || [];
    },
    async listJoinAsync(filters = {}) {
      const res = await TunaDB.request('member', 'listJoinApplications', filters, 'GET');
      if (res.success && Array.isArray(res.applications)) {
        TunaDB.state.joinApplications = res.applications;
        return res.applications;
      }
      return this.getJoinApplications();
    },
    async updateJoinStatusAsync(id, estado) {
      const res = await TunaDB.request('member', 'updateJoinStatus', { id, estado }, 'POST');
      if (res.success && Array.isArray(res.applications)) {
        TunaDB.state.joinApplications = res.applications;
      }
      return res;
    }
  },

  // -------------------------------------------------------------
  // CERTÁMENES (Multimedia + CRUD Admin multicriterio)
  // -------------------------------------------------------------
  contests: {
    getAll() {
      return TunaDB.state.contests;
    },
    getById(id) {
      return TunaDB.state.contests.find(c => Number(c.id) === Number(id)) || null;
    },
    async filterAsync(filters = {}) {
      const res = await TunaDB.request('contest', 'list', filters, 'GET');
      return res.success && Array.isArray(res.contests) ? res.contests : this.getAll();
    },
    async createAsync(data) {
      const res = await TunaDB.request('contest', 'create', data, 'POST');
      if (res.success && Array.isArray(res.contests)) TunaDB.state.contests = res.contests;
      return res;
    },
    async updateAsync(data) {
      const res = await TunaDB.request('contest', 'update', data, 'POST');
      if (res.success && Array.isArray(res.contests)) TunaDB.state.contests = res.contests;
      return res;
    },
    async deleteAsync(id) {
      const res = await TunaDB.request('contest', 'delete', { id }, 'POST');
      if (res.success && Array.isArray(res.contests)) TunaDB.state.contests = res.contests;
      return res;
    }
  },

  // -------------------------------------------------------------
  // CONTRATOS
  // -------------------------------------------------------------
  contracts: {
    getAll() {
      return TunaDB.state.contracts;
    },
    getByUser(userId) {
      return this.getAll().filter(c => Number(c.userId) === Number(userId));
    },
    getById(id) {
      return this.getAll().find(c => c.id === id) || null;
    },
    async filterAsync(filters = {}) {
      const res = await TunaDB.request('contract', 'list', filters, 'GET');
      return res.success && Array.isArray(res.contracts) ? res.contracts : this.getAll();
    },
    async createAsync(data) {
      const res = await TunaDB.request('contract', 'create', data, 'POST');
      if (res.success && res.contract) {
        TunaDB.state.contracts.unshift(res.contract);
      }
      return res;
    },
    async updateStatusAsync(id, status) {
      const res = await TunaDB.request('contract', 'updateStatus', { id, status }, 'POST');
      if (res.success && Array.isArray(res.contracts)) {
        TunaDB.state.contracts = res.contracts;
      }
      return res;
    },
    async deleteAsync(id) {
      const res = await TunaDB.request('contract', 'delete', { id }, 'POST');
      if (res.success && Array.isArray(res.contracts)) {
        TunaDB.state.contracts = res.contracts;
      }
      return res;
    }
  },

  // -------------------------------------------------------------
  // PEDIDOS, LÍNEAS, PAGOS Y FACTURAS (Transacción Multi-tabla MySQL)
  // -------------------------------------------------------------
  orders: {
    getAll() {
      return TunaDB.state.orders;
    },
    /** Envía por correo al cliente la factura PDF del pedido (generada en PHP desde MySQL). */
    async emailInvoiceAsync(orderCode) {
      try {
        return await TunaDB.request('order', 'emailInvoice', { id: orderCode });
      } catch (_) {
        return { success: false, error: 'No se pudo contactar con el servidor para enviar la factura.' };
      }
    },
    /** Engancha un botón «Enviar factura por correo» (data-email-invoice="PED-...") */
    bindEmailInvoiceButton(btn) {
      if (!btn || btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await this.emailInvoiceAsync(btn.dataset.emailInvoice);
        btn.disabled = false;
        TunaApp.showToast(res.success ? res.message : (res.error || 'No se pudo enviar la factura.'), res.success ? 'success' : 'error');
      });
    },
    getByUser(userId) {
      return this.getAll().filter(o => Number(o.userId) === Number(userId));
    },
    getById(id) {
      return this.getAll().find(o => o.id === id) || null;
    },
    async filterAsync(filters = {}) {
      const res = await TunaDB.request('order', 'list', filters, 'GET');
      return res.success && Array.isArray(res.orders) ? res.orders : this.getAll();
    },
    async createStripeSessionAsync(checkoutPayload) {
      return await TunaDB.request('order', 'createStripeSession', checkoutPayload, 'POST');
    },
    async confirmStripeSessionAsync(sessionId) {
      const res = await TunaDB.request('order', 'confirmStripeSession', { sessionId }, 'POST');
      if (res.success && res.order) {
        const exists = TunaDB.state.orders.some(o => o.id === res.order.id);
        if (!exists) TunaDB.state.orders.unshift(res.order);
        if (Array.isArray(res.products)) {
          TunaDB.state.products = res.products;
        }
        if (Array.isArray(res.bookedDates)) {
          TunaDB.state.bookedDates = res.bookedDates;
        }
        if (Array.isArray(res.contracts)) {
          TunaDB.state.contracts = res.contracts;
        }
      }
      return res;
    },
    async checkoutAsync(checkoutPayload) {
      const res = await TunaDB.request('order', 'checkout', checkoutPayload, 'POST');
      if (res.success && res.order) {
        TunaDB.state.orders.unshift(res.order);
        if (Array.isArray(res.products)) {
          TunaDB.state.products = res.products;
        }
      }
      return res;
    },
    async updateStatusAsync(id, status) {
      const res = await TunaDB.request('order', 'updateStatus', { id, status }, 'POST');
      if (res.success && Array.isArray(res.orders)) {
        TunaDB.state.orders = res.orders;
        if (Array.isArray(res.products)) TunaDB.state.products = res.products;
      }
      return res;
    },
    async updateAddressAsync(data) {
      const res = await TunaDB.request('order', 'updateAddress', data, 'POST');
      if (res.success && res.order) {
        const idx = TunaDB.state.orders.findIndex(o => o.id === res.order.id);
        if (idx !== -1) TunaDB.state.orders[idx] = res.order;
      }
      return res;
    },
    async requestReturnAsync(data) {
      const res = await TunaDB.request('order', 'requestReturn', data, 'POST');
      if (res.success && res.order) {
        const idx = TunaDB.state.orders.findIndex(o => o.id === res.order.id);
        if (idx !== -1) TunaDB.state.orders[idx] = res.order;
      }
      return res;
    },
    async deleteAsync(id) {
      const res = await TunaDB.request('order', 'delete', { id }, 'POST');
      if (res.success && Array.isArray(res.orders)) {
        TunaDB.state.orders = res.orders;
      }
      return res;
    }
  },

  // -------------------------------------------------------------
  // CANCIONERO AJAX (XML + JSON)
  // -------------------------------------------------------------
  songs: {
    getAll() {
      return TunaDB.state.songs;
    },
    async fetchXmlSongsAsync(filters = {}) {
      const url = TunaDB.apiUrl('song', 'xml', filters);
      const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/xml' } });
      const xmlText = await response.text();
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
      const nodes = [...xmlDoc.querySelectorAll('cancion')];
      return nodes.map(node => ({
        id: Number(node.getAttribute('id') || 0),
        genero: node.getAttribute('genero') || 'Tradicional',
        duracion: node.getAttribute('duracion') || '3:15',
        destacada: node.getAttribute('destacada') === 'true',
        titulo: node.querySelector('titulo')?.textContent || '',
        autor: node.querySelector('autor')?.textContent || 'Tradicional',
        album: node.querySelector('album')?.textContent || '',
        letra: node.querySelector('letra')?.textContent || ''
      }));
    }
  },

  // -------------------------------------------------------------
  // COOKIES, IDIOMA Y AUDITORÍA RGPD
  // -------------------------------------------------------------
  privacy: {
    async saveConsentAsync(prefs) {
      const res = await TunaDB.request('privacy', 'saveConsent', prefs, 'POST');
      if (res.success && res.consent) {
        TunaDB.state.cookieConsent = res.consent;
        localStorage.setItem('tuna_cookie_consent', JSON.stringify(res.consent));
      }
      return res;
    },
    async setLangAsync(lang) {
      TunaDB.state.lang = lang;
      localStorage.setItem('tuna_lang', lang);
      try {
        await TunaDB.request('privacy', 'setLang', { lang }, 'POST');
      } catch (_) {}
    }
  },

  // -------------------------------------------------------------
  // PORTADA Y PRÓXIMAS ACTUACIONES (MySQL: configuracion + actuaciones)
  // -------------------------------------------------------------
  home: {
    getSettings() {
      return TunaDB.state.homeSettings || null;
    },
    getPerformances() {
      return TunaDB.state.performances || [];
    },
    async updateSettingsAsync(payload) {
      const res = await TunaDB.request('home', 'updateSettings', payload, 'POST');
      if (res.success && res.homeSettings) {
        TunaDB.state.homeSettings = res.homeSettings;
      }
      return res;
    },
    async createPerformanceAsync(payload) {
      const res = await TunaDB.request('home', 'createPerformance', payload, 'POST');
      if (res.success && Array.isArray(res.performances)) {
        TunaDB.state.performances = res.performances;
      }
      return res;
    },
    async updatePerformanceAsync(payload) {
      const res = await TunaDB.request('home', 'updatePerformance', payload, 'POST');
      if (res.success && Array.isArray(res.performances)) {
        TunaDB.state.performances = res.performances;
      }
      return res;
    },
    async deletePerformanceAsync(id) {
      const res = await TunaDB.request('home', 'deletePerformance', { id }, 'POST');
      if (res.success && Array.isArray(res.performances)) {
        TunaDB.state.performances = res.performances;
      }
      return res;
    }
  }
};

window.TunaDB = TunaDB;
TunaDB.init();
