/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Módulo Catálogo Dinámico (catalog.js) — Conectado a MySQL vía AJAX JSON
 */

let currentFilterCat = 'todos';
let selectedCatalogProductObj = null;

function syncDynamicCatalogFromMySQL() {
  const grid = document.querySelector('.catalog-grid');
  const products = TunaDB.products.getAll().filter(p => p.en_catalogo !== false);
  if (!grid || products.length === 0) return;

  const esc = TunaApp.format.esc;
  grid.innerHTML = products.map((p) => {
    const inStock = Number(p.stock) > 0;
    const img = p.imagen_url || '../assets/img/prod_capa.jpg';
    const sizes = p.opciones || 'Estándar';
    const badge = p.etiqueta ? `<span class="badge-gold" style="position:absolute; top:10px; left:10px; z-index:2;">${esc(p.etiqueta)}</span>` : '';
    const stockBadge = inStock
      ? `<span style="font-size:11px; color:#2b8a3e; font-weight:600;">En stock (${p.stock})</span>`
      : `<span style="font-size:11px; color:#c92a2a; font-weight:600;">Agotado</span>`;

    return `
      <article class="catalog-card catalog-card-item tuna-card"
               data-id="${esc(p.codigo || p.id)}"
               data-name="${esc(p.nombre)}"
               data-cat="${esc(p.categoria)}"
               data-price="${Number(p.precio).toFixed(2)}"
               data-stock="${inStock ? 'true' : 'false'}"
               style="position:relative; display:flex; flex-direction:column; gap:10px; padding:14px; cursor:pointer;"
               onclick="selectCatalogProduct('${esc(p.codigo || p.id)}', '${esc(p.nombre).replace(/'/g, "\\'")}', ${Number(p.precio)}, '${esc(img)}', '${esc(p.descripcion).replace(/'/g, "\\'")}', '${esc(sizes)}')">
        ${badge}
        <div class="tuna-photo-frame" style="aspect-ratio: 4 / 3; border-radius: 6px; border: 1px solid var(--line);">
          <img src="${esc(img)}" alt="${esc(p.nombre)}" loading="lazy">
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span style="font-size:11px; text-transform:uppercase; color:var(--muted); font-weight:700;">${esc(p.categoria_nombre || p.categoria)}</span>
          ${stockBadge}
        </div>
        <h3 style="margin:0; font-size:15px; color:var(--ink);">${esc(p.nombre)}</h3>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:auto; padding-top:8px; border-top:1px solid var(--line-soft);">
          <strong style="font-size:16px; color:var(--accent);">${Number(p.precio).toFixed(2)} €</strong>
          <button type="button" class="btn btn-primary" style="padding:6px 12px; font-size:12px;" ${!inStock ? 'disabled style="opacity:.5; cursor:not-allowed;"' : ''}
                  onclick="event.stopPropagation(); addToCartByCode('${esc(p.codigo || p.id)}', '${esc(p.nombre).replace(/'/g, "\\'")}', ${Number(p.precio)}, '${esc(img)}', '${esc(sizes.split('|')[0])}')">
            ${inStock ? '+ Añadir' : 'Sin stock'}
          </button>
        </div>
      </article>
    `;
  }).join('');

  if (products[0]) {
    const first = products[0];
    selectCatalogProduct(first.codigo || first.id, first.nombre, Number(first.precio), first.imagen_url || '../assets/img/prod_capa.jpg', first.descripcion, first.opciones || 'Estándar', true);
  }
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

  const countBadge = document.getElementById('catalog-results-badge');
  if (countBadge) countBadge.textContent = `${visibleCount} productos encontrados`;
}

function selectCatalogProduct(id, name, price, img, desc, sizesStr, silent = false) {
  selectedCatalogProductObj = { id, name, price, img };
  const titleEl = document.getElementById('cat-detail-title');
  const priceEl = document.getElementById('cat-detail-price');
  const imgEl = document.getElementById('cat-detail-img');
  const descEl = document.getElementById('cat-detail-desc');
  const sizeSel = document.getElementById('cat-detail-size');

  if (titleEl) titleEl.textContent = name;
  if (priceEl) priceEl.textContent = Number(price).toFixed(2) + ' €';
  if (imgEl) imgEl.src = img;
  if (descEl) descEl.textContent = desc;

  if (sizeSel && sizesStr) {
    sizeSel.innerHTML = sizesStr.split('|').map(s => `<option value="${TunaApp.format.esc(s)}">${TunaApp.format.esc(s)}</option>`).join('');
  }

  if (!silent) {
    const panel = document.getElementById('catalog-detail-panel');
    if (panel) {
      panel.style.boxShadow = '0 0 0 3px var(--gold)';
      panel.style.transition = 'box-shadow 0.3s ease';
      setTimeout(() => { panel.style.boxShadow = 'var(--shadow-sm)'; }, 600);
    }
    TunaApp.showToast(`Mostrando ficha de «${name}»`);
  }
}

function addToCartByCode(code, title, price, img, size) {
  TunaCart.addItem({
    id: code,
    name: title,
    price: parseFloat(price),
    img: img || '../assets/img/prod_capa.jpg',
    size: size || 'Estándar',
    qty: 1
  });
}

function addToCart(title, price, img, size) {
  const currentTitle = title || selectedCatalogProductObj?.name || document.getElementById('cat-detail-title')?.textContent || 'Capa tradicional de paño';
  const currentPrice = price !== undefined ? price : (selectedCatalogProductObj?.price || parseFloat(document.getElementById('cat-detail-price')?.textContent || '25'));
  const currentImg = img || selectedCatalogProductObj?.img || document.getElementById('cat-detail-img')?.getAttribute('src') || '../assets/img/prod_capa.jpg';
  const currentSize = size || document.getElementById('cat-detail-size')?.value || 'Estándar';

  const matched = TunaDB.products.getAll().find(p => p.nombre.toLowerCase() === currentTitle.toLowerCase().trim());
  const code = matched ? matched.codigo : (selectedCatalogProductObj?.id || 'prod-1');

  TunaCart.addItem({
    id: code,
    name: currentTitle,
    price: currentPrice,
    img: currentImg,
    size: currentSize,
    qty: 1
  });
}

document.addEventListener('DOMContentLoaded', () => {
  syncDynamicCatalogFromMySQL();
  filterCatalog();
});
