/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Mapas con Leaflet (vendor/leaflet) y teselas de OpenStreetMap.
 *
 * Uso: <div class="tuna-map" data-map data-lat="36.828285" data-lng="-2.407101"
 *           data-zoom="17" data-title="Local de ensayo" data-text="Edificio CAE"></div>
 * Necesita cargar antes ../vendor/leaflet/leaflet.css y ../vendor/leaflet/leaflet.js
 */
document.addEventListener('DOMContentLoaded', () => {
  if (typeof L === 'undefined') return;

  document.querySelectorAll('[data-map]').forEach((el) => {
    const lat = parseFloat(el.dataset.lat);
    const lng = parseFloat(el.dataset.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return;

    const map = L.map(el, {
      center: [lat, lng],
      zoom: parseInt(el.dataset.zoom || '16', 10),
      // La rueda del ratón no hace zoom hasta pulsar el mapa: así no secuestra el scroll de la página
      scrollWheelZoom: false,
      zoomControl: false
    });
    L.control.zoom({ zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(map);
    map.once('focus', () => map.scrollWheelZoom.enable());
    map.on('click', () => map.scrollWheelZoom.enable());

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(map);

    // Marcador propio en el granate de la tuna (el icono por defecto de Leaflet es azul)
    const icon = L.divIcon({
      className: 'tuna-map-pin',
      html: '<span></span>',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -16]
    });

    const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const route = `https://www.openstreetmap.org/directions?route=%3B${lat}%2C${lng}#map=17/${lat}/${lng}`;
    const popup = `
      <strong>${esc(el.dataset.title)}</strong>
      ${el.dataset.text ? `<span>${esc(el.dataset.text)}</span>` : ''}
      <a href="${route}" target="_blank" rel="noopener">Cómo llegar</a>
    `;

    const marker = L.marker([lat, lng], { icon, title: el.dataset.title || '' })
      .addTo(map)
      .bindPopup(popup, { className: 'tuna-map-popup', autoPanPadding: [16, 16] });

    // Abrir el globo cuando el mapa ya tiene tamaño, para que se desplace y no quede cortado
    map.whenReady(() => setTimeout(() => marker.openPopup(), 0));
  });
});
