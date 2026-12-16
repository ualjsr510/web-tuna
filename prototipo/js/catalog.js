/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Módulo Catálogo Dinámico (catalog.js) — Conectado a MySQL vía AJAX JSON
 */

let currentFilterCat = 'todos';
let selectedCatalogProductObj = null;

const catalogProducts = () => TunaDB.products.getAll().filter(p => p.en_catalogo !== false);
const productOptions = (p) => String(p.opciones || 'Estándar').split('|');

function ratingStars(p) {
  if (!p.valoracion || !p.num_valoraciones) return '';
  const full = Math.round(p.valoracion);
  return `${'★'.repeat(full)}${'☆'.repeat(5 - full)}`;
}

// Pinta las tarjetas con los productos de MySQL; las del HTML solo se ven si no hay datos
function syncDynamicCatalogFromMySQL() {
  const grid = document.getElementById('catalog-grid');
  const products = catalogProducts();
  if (!grid || products.length === 0) return;

  const esc = TunaApp.format.esc;
  grid.innerHTML = products.map((p) => {
    const inStock = Number(p.stock) > 0;
    const stars = ratingStars(p);
    return `
      <article class="catalog-card" data-id="${esc(p.codigo)}" data-name="${esc(p.nombre)}" data-cat="${esc(p.categoria)}"
               data-price="${Number(p.precio)}" data-stock="${inStock}">
        <div class="tuna-photo-frame aspect-16-x-10 rounded-6 foto-proporcion">
          <img src="${esc(p.imagen_url || '../assets/img/prod_capa.jpg')}" alt="${esc(p.nombre)}" loading="lazy">
          ${p.etiqueta ? `<span class="badge-gold pos-absolute top-6 left-6">${esc(p.etiqueta)}</span>` : ''}
        </div>
        <div class="d-flex flex-column gap-4 flex-1">
          <span class="fs-11 c-muted fw-600">${esc(p.categoria_nombre || p.categoria)}</span>
          <strong class="fs-14 c-ink">${esc(p.nombre)}</strong>
          ${stars ? `<span class="fs-11_5 c-gold-dark">${stars} ${p.valoracion.toFixed(1)} (${p.num_valoraciones})</span>` : ''}
          <span class="fs-16 fw-500 c-accent font-serif mt-4">${TunaApp.format.money(p.precio)}</span>
        </div>
        <div class="d-flex gap-8 mt-auto">
          <button class="btn btn-soft btn-sm flex-1" type="button" data-catalog-action="detail">Ver detalle</button>
          <button class="btn btn-primary btn-sm" type="button" data-catalog-action="add" ${inStock ? '' : 'disabled'}>${inStock ? '+ Cesta' : 'Agotado'}</button>
        </div>
      </article>
    `;
  }).join('');

  grid.addEventListener('click', (e) => {
    const action = e.target.closest('[data-catalog-action]')?.getAttribute('data-catalog-action');
    const product = action && TunaDB.products.getById(e.target.closest('[data-id]').getAttribute('data-id'));
    if (!product) return;
    if (action === 'detail') selectCatalogProduct(product);
    else addProductToCart(product);
  });

  document.querySelectorAll('.cat-pill-btn[data-cat]').forEach((btn) => {
    const cat = btn.getAttribute('data-cat');
    const count = cat === 'all' ? products.length : products.filter(p => p.categoria === cat).length;
    // El número va en su propio <span> para que el nombre de la categoría se pueda traducir (ES/EN/FR)
    const countEl = btn.querySelector('.cat-count');
    if (countEl) countEl.textContent = `(${count})`;
    else btn.textContent = `${btn.textContent.trim().replace(/\s*\(\d+\)$/, '')} (${count})`;
  });

  // ?producto=prod-3 abre directamente esa ficha (enlaces de la portada)
  const wanted = TunaDB.products.getById(new URLSearchParams(window.location.search).get('producto'));
  selectCatalogProduct(wanted || products[0], !wanted);
}

function setCategoryTab(cat) {
  currentFilterCat = cat;
  document.querySelectorAll('button[onclick*="setCategoryTab"]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('onclick').includes(`'${cat}'`));
  });
  const catSelect = document.getElementById('cat-select');
  if (catSelect) catSelect.value = cat;
  filterCatalog();
}

function filterCatalog() {
  const searchInput = document.getElementById('cat-search');
  const catSelect = document.getElementById('cat-select');
  const priceSelect = document.getElementById('price-select');
  const stockCheck = document.getElementById('stock-only');

  const searchTerm = (searchInput ? searchInput.value : '').toLowerCase().trim();
  const selectedCat = catSelect ? catSelect.value : currentFilterCat;
  const selectedPrice = priceSelect ? priceSelect.value : 'all';
  const onlyStock = stockCheck ? stockCheck.checked : false;

  const cards = document.querySelectorAll('.catalog-card, .catalog-card-item');
  let visibleCount = 0;

  cards.forEach(card => {
    const title = (card.getAttribute('data-name') || card.getAttribute('data-title') || '').toLowerCase();
    const cat = card.getAttribute('data-cat') || '';
    const price = parseFloat(card.getAttribute('data-price') || '0');
    const inStock = card.getAttribute('data-stock') !== 'false';

    const matchSearch = !searchTerm || title.includes(searchTerm);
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

  const countBadge = document.getElementById('catalog-count-badge');
  if (countBadge) countBadge.textContent = `${visibleCount} ${visibleCount === 1 ? 'producto encontrado' : 'productos encontrados'}`;
}

function selectCatalogProduct(product, silent = false) {
  selectedCatalogProductObj = product;
  const el = (id) => document.getElementById(id);
  const inStock = Number(product.stock) > 0;
  const stars = ratingStars(product);
  const esc = TunaApp.format.esc;

  el('cat-detail-title').textContent = product.nombre;
  el('cat-detail-price').textContent = TunaApp.format.money(product.precio);
  el('cat-detail-img').src = product.imagen_url || '../assets/img/prod_capa.jpg';
  el('cat-detail-img').alt = product.nombre;
  el('cat-detail-desc').textContent = product.descripcion || '';
  el('cat-detail-rating').textContent = stars ? `${stars} (${product.num_valoraciones} valoraciones)` : '';
  el('cat-detail-stock').textContent = inStock ? '● En Stock' : 'Agotado';
  el('cat-detail-stock').classList.toggle('c-16a34a', inStock);
  el('cat-detail-stock').classList.toggle('c-c92a2a', !inStock);
  el('cat-detail-size').innerHTML = productOptions(product).map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
  el('cat-detail-size').value = defaultOption(product);
  el('cat-detail-qty').value = 1;
  el('cat-detail-qty').max = Math.max(1, Math.min(10, Number(product.stock) || 1));
  el('cat-detail-add').disabled = !inStock;

  if (!silent) {
    const panel = el('catalog-detail-panel');
    if (panel) {
      panel.style.boxShadow = '0 0 0 3px var(--gold)';
      panel.style.transition = 'box-shadow 0.3s ease';
      setTimeout(() => { panel.style.boxShadow = 'var(--shadow-sm)'; }, 600);
      if (window.innerWidth <= 980) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      // Sin aviso emergente: la ficha se actualiza en el panel lateral. Para lectores de pantalla
      // se anuncia con aria-live sin mostrar nada en pantalla.
      panel.setAttribute('aria-live', 'polite');
    }
  }
}

// Opción al añadir desde la tarjeta: la talla M o la marcada como estándar, si existen
function defaultOption(product) {
  const options = productOptions(product);
  return options.find(o => o === 'M' || /estándar/i.test(o)) || options[0];
}

function addProductToCart(product, size = defaultOption(product), qty = 1) {
  TunaCart.addItem({
    id: product.codigo,
    name: product.nombre,
    price: product.precio,
    img: product.imagen_url || '../assets/img/prod_capa.jpg',
    size,
    qty
  });
}

function addSelectedToCart() {
  if (!selectedCatalogProductObj) return;
  const qtyEl = document.getElementById('cat-detail-qty');
  const max = Number(qtyEl.max) || 10;
  const typed = parseInt(qtyEl.value, 10);
  if (Number.isNaN(typed) || typed < 1 || typed > max) {
    const msg = `La cantidad debe estar entre 1 y ${max} unidades.`;
    if (window.TunaValidator) TunaValidator.setFieldError(qtyEl, msg);
    else TunaApp.showToast(msg, 'error');
    qtyEl.setAttribute('aria-invalid', 'true');
    qtyEl.focus();
    return;
  }
  qtyEl.removeAttribute('aria-invalid');
  window.TunaValidator?.clearFieldError(qtyEl);
  const qty = typed;
  addProductToCart(selectedCatalogProductObj, document.getElementById('cat-detail-size').value, qty);
}

document.addEventListener('DOMContentLoaded', () => {
  syncDynamicCatalogFromMySQL();
  filterCatalog();
});
