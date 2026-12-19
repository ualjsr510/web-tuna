/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Módulo Catálogo Dinámico (catalog.js) — Conectado a MySQL vía AJAX JSON
 */

let currentFilterCat = 'all';
let selectedCatalogProductObj = null;

const normSearch = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

const catalogProducts = () => TunaDB.products.getAll().filter((p) => p.en_catalogo !== false);

function productOptionDetails(product) {
  if (Array.isArray(product?.opciones_detalle) && product.opciones_detalle.length > 0) {
    return product.opciones_detalle;
  }
  const names = String(product?.opciones || 'Estándar').split('|').filter(Boolean);
  return (names.length ? names : ['Estándar']).map((nombre, idx) => ({
    id: idx,
    nombre,
    stock: product?.tiene_stock_ilimitado ? null : Number(product?.stock ?? 10)
  }));
}

function isProductAvailable(product) {
  if (product?.disponible !== undefined) return Boolean(product.disponible);
  if (product?.tiene_stock_ilimitado) return true;
  return productOptionDetails(product).some((o) => o.stock === null || Number(o.stock) > 0);
}

function optionAvailableStock(product, optionName) {
  const details = productOptionDetails(product);
  const found = details.find((o) => o.nombre === optionName) || details[0];
  if (!found || found.stock === null) return 10;
  return Math.max(0, Math.min(10, Number(found.stock) || 0));
}

function defaultOption(product) {
  const details = productOptionDetails(product);
  const available = details.filter((o) => o.stock === null || Number(o.stock) > 0);
  const pool = available.length > 0 ? available : details;
  const preferred = pool.find((o) => o.nombre === 'M' || /estándar|estandar/i.test(o.nombre)) || pool[0];
  return preferred ? preferred.nombre : 'Estándar';
}

function syncDynamicCatalogFromMySQL() {
  const grid = document.getElementById('catalog-grid');
  const products = catalogProducts();
  if (!grid || products.length === 0) return;

  const esc = TunaApp.format.esc;
  grid.innerHTML = products.map((p) => {
    const inStock = isProductAvailable(p);
    const details = productOptionDetails(p);
    const needsChoice = details.length > 1;
    const searchBlob = `${p.nombre || ''} ${p.categoria_nombre || ''} ${p.categoria || ''} ${p.descripcion || ''}`;
    return `
      <article class="catalog-card" data-id="${esc(p.codigo)}" data-name="${esc(p.nombre)}" data-search="${esc(searchBlob)}"
               data-cat="${esc(p.categoria)}" data-price="${Number(p.precio)}" data-stock="${inStock}">
        <div class="tuna-photo-frame aspect-16-x-10 rounded-6 foto-proporcion">
          <img src="${esc(p.imagen_url || '../assets/img/logo_corporativo.svg')}" alt="${esc(p.nombre)}" loading="lazy">
          ${p.etiqueta ? `<span class="badge-gold pos-absolute top-6 left-6">${esc(p.etiqueta)}</span>` : ''}
        </div>
        <div class="d-flex flex-column gap-4 flex-1">
          <span class="fs-11 c-muted fw-600">${esc(p.categoria_nombre || p.categoria)}</span>
          <strong class="fs-14 c-ink">${esc(p.nombre)}</strong>
          <span class="fs-16 fw-500 c-accent font-serif mt-4">${TunaApp.format.money(p.precio)}</span>
        </div>
        <div class="d-flex gap-8 mt-auto">
          <button class="btn btn-soft btn-sm flex-1" type="button" data-catalog-action="detail" aria-label="Ver detalle de ${esc(p.nombre)}">Ver detalle</button>
          <button class="btn btn-primary btn-sm" type="button" data-catalog-action="${needsChoice ? 'choose' : 'add'}"
                  aria-label="${inStock ? (needsChoice ? `Elegir talla o formato de ${esc(p.nombre)}` : `Añadir ${esc(p.nombre)} a la cesta`) : `${esc(p.nombre)} agotado`}"
                  ${inStock ? '' : 'disabled'}>${inStock ? (needsChoice ? 'Elegir opción' : '+ Cesta') : 'Agotado'}</button>
        </div>
      </article>
    `;
  }).join('');

  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-catalog-action]');
    const action = btn?.getAttribute('data-catalog-action');
    const card = btn?.closest('[data-id]');
    const product = action && card && TunaDB.products.getById(card.getAttribute('data-id'));
    if (!product) return;
    if (action === 'detail' || action === 'choose') {
      selectCatalogProduct(product, false, action === 'choose');
    } else {
      addProductToCart(product);
    }
  });

  document.querySelectorAll('.cat-pill-btn[data-cat]').forEach((btn) => {
    const cat = btn.getAttribute('data-cat');
    const count = cat === 'all' ? products.length : products.filter((p) => p.categoria === cat).length;
    const countEl = btn.querySelector('.cat-count');
    if (countEl) countEl.textContent = `(${count})`;
    else btn.textContent = `${btn.textContent.trim().replace(/\s*\(\d+\)$/, '')} (${count})`;
  });

  const sizeSelect = document.getElementById('cat-detail-size');
  if (sizeSelect && !sizeSelect.dataset.boundStockSync) {
    sizeSelect.dataset.boundStockSync = '1';
    sizeSelect.addEventListener('change', () => updateDetailOptionControls());
  }

  const params = new URLSearchParams(window.location.search);
  const urlCat = params.get('categoria');
  if (urlCat && ['all', 'indumentaria', 'musica', 'instrumentos', 'recuerdos'].includes(urlCat)) {
    currentFilterCat = urlCat;
    const catSelect = document.getElementById('cat-select');
    if (catSelect) catSelect.value = urlCat;
  }

  const wanted = TunaDB.products.getById(params.get('producto'));
  const firstInCat = (urlCat && urlCat !== 'all') ? products.find((p) => p.categoria === urlCat) : null;
  selectCatalogProduct(wanted || firstInCat || products[0], !wanted);
}

function syncCategoryTabsUI(cat) {
  const normalized = (!cat || cat === 'todos') ? 'all' : cat;
  currentFilterCat = normalized;
  document.querySelectorAll('.cat-pill-btn[data-cat]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-cat') === normalized);
  });
  const catSelect = document.getElementById('cat-select');
  if (catSelect && catSelect.value !== normalized) {
    catSelect.value = normalized;
  }
}

function setCategoryTab(cat) {
  syncCategoryTabsUI(cat);
  filterCatalog();
}

function resetCatalogFilters() {
  const searchInput = document.getElementById('cat-search');
  const priceSelect = document.getElementById('price-select');
  const stockCheck = document.getElementById('stock-only');
  if (searchInput) searchInput.value = '';
  if (priceSelect) priceSelect.value = 'all';
  if (stockCheck) stockCheck.checked = false;
  setCategoryTab('all');
}
window.resetCatalogFilters = resetCatalogFilters;

function filterCatalog() {
  const searchInput = document.getElementById('cat-search');
  const catSelect = document.getElementById('cat-select');
  const priceSelect = document.getElementById('price-select');
  const stockCheck = document.getElementById('stock-only');

  const searchTerm = normSearch(searchInput ? searchInput.value : '');
  const selectedCat = catSelect ? catSelect.value : currentFilterCat;
  syncCategoryTabsUI(selectedCat);

  const selectedPrice = priceSelect ? priceSelect.value : 'all';
  const onlyStock = stockCheck ? stockCheck.checked : false;

  const cards = document.querySelectorAll('.catalog-card, .catalog-card-item');
  let visibleCount = 0;

  cards.forEach((card) => {
    const rawSearch = card.getAttribute('data-search') || card.getAttribute('data-name') || card.getAttribute('data-title') || '';
    const visibleTitle = card.querySelector('strong')?.textContent || '';
    const searchable = normSearch(`${rawSearch} ${visibleTitle}`);
    const cat = card.getAttribute('data-cat') || '';
    const price = parseFloat(card.getAttribute('data-price') || '0');
    const inStock = card.getAttribute('data-stock') !== 'false';

    const matchSearch = !searchTerm || searchable.includes(searchTerm);
    const matchCat = selectedCat === 'all' || selectedCat === 'todos' || selectedCat === '' || cat === selectedCat;

    let matchPrice = true;
    if (['0-10', 'under10', 'under-10'].includes(selectedPrice)) matchPrice = price <= 10;
    else if (['10-20', '10to20'].includes(selectedPrice)) matchPrice = price > 10 && price <= 20;
    else if (['20+', 'over20', 'over-20'].includes(selectedPrice)) matchPrice = price > 20;

    const matchStock = !onlyStock || inStock;

    if (matchSearch && matchCat && matchPrice && matchStock) {
      card.style.display = 'flex';
      visibleCount++;
    } else {
      card.style.display = 'none';
    }
  });

  const grid = document.getElementById('catalog-grid');
  let emptyEl = document.getElementById('catalog-empty-results');
  if (grid) {
    if (visibleCount === 0 && cards.length > 0) {
      if (!emptyEl) {
        emptyEl = document.createElement('div');
        emptyEl.id = 'catalog-empty-results';
        emptyEl.className = 'tuna-card p-24 text-center items-center gap-10';
        emptyEl.style.gridColumn = '1 / -1';
        grid.appendChild(emptyEl);
      }
      emptyEl.style.display = 'flex';
      emptyEl.innerHTML = `
        <strong class="fs-15 c-ink">No se han encontrado productos con esos filtros</strong>
        <p class="m-0 fs-13 c-muted">Prueba con otro término de búsqueda o limpia los filtros activos.</p>
        <button type="button" class="btn btn-outline btn-sm mt-4" onclick="resetCatalogFilters()">Mostrar todos los productos</button>
      `;
    } else if (emptyEl) {
      emptyEl.style.display = 'none';
    }
  }

  const countBadge = document.getElementById('catalog-count-badge');
  if (countBadge) countBadge.textContent = `${visibleCount} ${visibleCount === 1 ? 'producto encontrado' : 'productos encontrados'}`;
}

function updateDetailOptionControls() {
  if (!selectedCatalogProductObj) return;
  const el = (id) => document.getElementById(id);
  const sizeEl = el('cat-detail-size');
  const qtyEl = el('cat-detail-qty');
  const addBtn = el('cat-detail-add');
  const stockEl = el('cat-detail-stock');
  if (!sizeEl || !qtyEl) return;

  const chosen = sizeEl.value;
  const details = productOptionDetails(selectedCatalogProductObj);
  const optObj = details.find((o) => o.nombre === chosen) || details[0];
  const unlimited = !optObj || optObj.stock === null;
  const optStock = unlimited ? 10 : Math.max(0, Number(optObj.stock) || 0);
  const available = unlimited || optStock > 0;
  const maxAllowed = Math.max(1, Math.min(10, unlimited ? 10 : optStock));

  qtyEl.max = maxAllowed;
  if (parseInt(qtyEl.value, 10) > maxAllowed) {
    qtyEl.value = maxAllowed;
  }
  window.TunaValidator?.clearFieldError(qtyEl);

  if (stockEl) {
    stockEl.textContent = available
      ? (unlimited ? '● Disponible bajo pedido' : `● En Stock (${optStock} uds.)`)
      : 'Agotado';
    stockEl.classList.toggle('c-16a34a', available);
    stockEl.classList.toggle('c-c92a2a', !available);
  }
  if (addBtn) {
    addBtn.disabled = !available;
  }
}

function selectCatalogProduct(product, silent = false, focusSize = false) {
  selectedCatalogProductObj = product;
  const el = (id) => document.getElementById(id);
  const esc = TunaApp.format.esc;
  const details = productOptionDetails(product);

  el('cat-detail-title').textContent = product.nombre;
  el('cat-detail-price').textContent = TunaApp.format.money(product.precio);
  el('cat-detail-img').src = product.imagen_url || '../assets/img/logo_corporativo.svg';
  el('cat-detail-img').alt = product.nombre;
  el('cat-detail-desc').textContent = product.descripcion || '';
  if (el('cat-detail-rating')) el('cat-detail-rating').textContent = '';

  el('cat-detail-size').innerHTML = details.map((o) => {
    const soldOut = o.stock !== null && Number(o.stock) <= 0;
    const suffix = soldOut ? ' (Agotado)' : (o.stock !== null && Number(o.stock) <= 3 ? ` (Quedan ${o.stock})` : '');
    return `<option value="${esc(o.nombre)}" ${soldOut ? 'disabled' : ''}>${esc(o.nombre)}${suffix}</option>`;
  }).join('');
  el('cat-detail-size').value = defaultOption(product);
  el('cat-detail-qty').value = 1;
  updateDetailOptionControls();

  if (!silent) {
    const panel = el('catalog-detail-panel');
    if (panel) {
      panel.style.boxShadow = '0 0 0 3px var(--gold)';
      panel.style.transition = 'box-shadow 0.3s ease';
      setTimeout(() => { panel.style.boxShadow = 'var(--shadow-sm)'; }, 600);
      if (window.innerWidth <= 980 || focusSize) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      panel.setAttribute('aria-live', 'polite');
    }
    if (focusSize) {
      el('cat-detail-size')?.focus();
      TunaApp.showToast(`Elige talla o formato para «${product.nombre}» y pulsa Añadir a la cesta.`, 'info');
    }
  }
}

function addProductToCart(product, size = defaultOption(product), qty = 1) {
  const maxStock = optionAvailableStock(product, size);
  if (maxStock <= 0) {
    TunaApp.showToast(`La opción «${size}» de «${product.nombre}» está agotada.`, 'error');
    return;
  }
  TunaCart.addItem({
    id: product.codigo,
    name: product.nombre,
    price: product.precio,
    img: product.imagen_url || '../assets/img/logo_corporativo.svg',
    size,
    qty,
    maxStock
  });
}

function addSelectedToCart() {
  if (!selectedCatalogProductObj) return;
  const qtyEl = document.getElementById('cat-detail-qty');
  const sizeEl = document.getElementById('cat-detail-size');
  const chosenSize = sizeEl ? sizeEl.value : defaultOption(selectedCatalogProductObj);
  const max = Math.min(10, optionAvailableStock(selectedCatalogProductObj, chosenSize));
  if (max <= 0) {
    TunaApp.showToast(`La opción «${chosenSize}» está agotada en este momento.`, 'error');
    return;
  }
  const typed = parseInt(qtyEl.value, 10);
  if (Number.isNaN(typed) || typed < 1 || typed > max) {
    const msg = `La cantidad disponible para esta opción es de 1 a ${max} unidades.`;
    if (window.TunaValidator) TunaValidator.setFieldError(qtyEl, msg);
    else TunaApp.showToast(msg, 'error');
    qtyEl.setAttribute('aria-invalid', 'true');
    qtyEl.focus();
    return;
  }
  qtyEl.removeAttribute('aria-invalid');
  window.TunaValidator?.clearFieldError(qtyEl);
  addProductToCart(selectedCatalogProductObj, chosenSize, typed);
}

document.addEventListener('DOMContentLoaded', () => {
  syncDynamicCatalogFromMySQL();
  filterCatalog();
});
