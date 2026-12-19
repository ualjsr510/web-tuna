/**
 * TUNA DE LA FACULTAD DE DERECHO DE ALMERÍA
 * Componente reutilizable de Calendario de Reservas de Servicios (calendar.js)
 * Modos:
 *  - 'admin': muestra contratos reales (Confirmado, Pendiente, Realizado) + actuaciones, con enlace a ContratoDetalle.html
 *  - 'booking': sincronizado con <input type="date"> en FormularioContratacion.html, bloqueando fechas ya reservadas
 *  - 'public': muestra disponibilidad en Contratacion.html y permite pulsar un día libre para iniciar reserva
 */

const TunaCalendar = {
  MONTHS: [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ],
  // Los días de la semana se ponen aquí en cada idioma: con el diccionario general, «Mar» (martes)
  // chocaría con «Mar» (marzo) de las gráficas del panel
  WEEKDAYS_BY_LANG: {
    es: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'],
    en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    fr: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
  },
  get WEEKDAYS() {
    const lang = (typeof TunaI18n !== 'undefined' && TunaI18n.current) || document.documentElement.lang || 'es';
    return this.WEEKDAYS_BY_LANG[lang] || this.WEEKDAYS_BY_LANG.es;
  },

  toIso(year, monthIndex, day) {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  },

  todayIso() {
    const d = new Date();
    return this.toIso(d.getFullYear(), d.getMonth(), d.getDate());
  },

  formatEs(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '';
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  },

  collectEvents(mode) {
    const map = new Map();
    const push = (iso, item) => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return;
      const key = iso.slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    };

    if (mode === 'admin') {
      const contracts = (window.TunaDB?.contracts?.getAll?.() || []);
      contracts.forEach((c) => {
        if (c.status === 'Rechazado') return;
        push(c.date, {
          kind: c.status === 'Pendiente' ? 'pending' : (c.status === 'Realizado' ? 'done' : 'confirmed'),
          status: c.status,
          title: c.service || c.serviceTypeName || 'Reserva de servicio',
          client: window.TunaAdmin?.clientName?.(c.userId, c.clientName) || c.clientName || 'Cliente web',
          time: c.time || '',
          location: c.location || '',
          code: c.id || '',
          price: c.price || ''
        });
      });
    } else {
      const booked = window.TunaDB?.state?.bookedDates || [];
      booked.forEach((b) => {
        push(b.date, {
          kind: b.status === 'Pendiente' ? 'pending' : 'confirmed',
          status: b.status === 'Pendiente' ? 'Pendiente' : 'Reservada',
          title: b.serviceType || 'Reserva de servicio',
          time: b.time || ''
        });
      });
    }

    const performances = window.TunaDB?.state?.performances || [];
    performances.forEach((p) => {
      if (mode !== 'admin' && p.publica === false) return;
      push(p.fecha, {
        kind: 'performance',
        status: 'Actuación oficial',
        title: p.titulo || 'Actuación de la Tuna',
        time: p.hora || '',
        location: p.lugar || ''
      });
    });

    return map;
  },

  dayPriority(events) {
    if (!events || !events.length) return 'free';
    if (events.some((e) => e.kind === 'confirmed')) return 'confirmed';
    if (events.some((e) => e.kind === 'performance')) return 'performance';
    if (events.some((e) => e.kind === 'pending')) return 'pending';
    if (events.some((e) => e.kind === 'done')) return 'done';
    return 'free';
  },

  mount(container, options = {}) {
    if (!container) return null;
    const f = window.TunaApp?.format || { esc: (s) => String(s ?? '') };
    const mode = options.mode || 'public';
    const dateInput = options.dateInput || null;
    const today = this.todayIso();
    const maxDateObj = new Date();
    maxDateObj.setFullYear(maxDateObj.getFullYear() + 2);
    const maxIso = (dateInput && dateInput.max) ? dateInput.max : this.toIso(maxDateObj.getFullYear(), maxDateObj.getMonth(), maxDateObj.getDate());
    if (dateInput) {
      if (!dateInput.min) dateInput.min = today;
      if (!dateInput.max) dateInput.max = maxIso;
    }

    let selectedIso = options.initialDate || (dateInput && dateInput.value) || '';

    // Arrancar en el mes de la fecha seleccionada o en el mes actual
    const now = new Date();
    let viewYear = now.getFullYear();
    let viewMonth = now.getMonth();
    if (selectedIso && /^\d{4}-\d{2}-\d{2}$/.test(selectedIso)) {
      viewYear = Number(selectedIso.slice(0, 4));
      viewMonth = Number(selectedIso.slice(5, 7)) - 1;
    }

    const render = () => {
      const activeEl = document.activeElement;
      const focusAction = container.contains(activeEl) ? activeEl.getAttribute('data-cal-action') : null;
      const focusDate = container.contains(activeEl) ? activeEl.getAttribute('data-date') : null;

      const currentEventsMap = this.collectEvents(mode);
      const firstDay = new Date(viewYear, viewMonth, 1);
      const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
      const startOffset = (firstDay.getDay() + 6) % 7; // Lunes = 0

      // Contadores del mes visible
      let monthConfirmed = 0;
      let monthPending = 0;
      let monthPerf = 0;
      const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
      currentEventsMap.forEach((evs, iso) => {
        if (!iso.startsWith(monthPrefix)) return;
        evs.forEach((e) => {
          if (e.kind === 'confirmed' || e.kind === 'done') monthConfirmed++;
          else if (e.kind === 'pending') monthPending++;
          else if (e.kind === 'performance') monthPerf++;
        });
      });

      const cells = [];
      for (let i = 0; i < startOffset; i++) {
        cells.push('<div class="cal-cell cal-cell--empty" aria-hidden="true"></div>');
      }

      for (let day = 1; day <= daysInMonth; day++) {
        const iso = this.toIso(viewYear, viewMonth, day);
        const evs = currentEventsMap.get(iso) || [];
        const status = this.dayPriority(evs);
        const isToday = iso === today;
        const isPast = iso < today;
        const isTooFar = mode !== 'admin' && iso > maxIso;
        const isSelected = iso === selectedIso;

        const classes = [
          'cal-day',
          `cal-day--${status}`,
          isToday ? 'is-today' : '',
          (isPast || isTooFar) ? 'is-past' : '',
          isSelected ? 'is-selected' : ''
        ].filter(Boolean).join(' ');

        const statusLabel = status === 'done' ? 'Actuación realizada' : status === 'confirmed'
          ? 'Reservada'
          : status === 'pending'
            ? 'Solicitud pendiente'
            : status === 'performance'
              ? 'Actuación oficial'
              : (isPast ? 'Fecha pasada' : (isTooFar ? 'Fuera del plazo máximo de 2 años' : 'Disponible'));

        const dots = evs.slice(0, 3).map((e) => `<span class="cal-dot cal-dot--${e.kind}" aria-hidden="true"></span>`).join('');
        const ariaText = `${day} de ${this.MONTHS[viewMonth]} de ${viewYear}: ${statusLabel}${evs.length ? ` (${evs.length})` : ''}`;

        cells.push(`
          <button type="button" class="${classes}" data-date="${iso}" aria-label="${f.esc(ariaText)}" aria-pressed="${isSelected ? 'true' : 'false'}">
            <span class="cal-day-num">${day}</span>
            <span class="cal-day-dots">${dots}</span>
          </button>
        `);
      }

      // Panel de detalle del día seleccionado
      let detailHtml = '';
      if (selectedIso) {
        const selEvents = currentEventsMap.get(selectedIso) || [];
        const selStatus = this.dayPriority(selEvents);
        const selPast = selectedIso < today;

        if (selEvents.length > 0) {
          const itemsHtml = selEvents.map((e) => {
            const badgeClass = e.kind === 'done' ? 'cal-tag--done' : e.kind === 'confirmed' ? 'cal-tag--confirmed' : e.kind === 'pending' ? 'cal-tag--pending' : 'cal-tag--performance';
            const adminLink = (mode === 'admin' && e.code)
              ? `<a class="btn btn-outline cal-detail-btn" href="ContratoDetalle.html?id=${encodeURIComponent(e.code)}">Gestionar ${f.esc(e.code)}</a>`
              : '';
            const extraMeta = [
              e.time ? `${e.time} h` : '',
              e.location || '',
              mode === 'admin' && e.client ? e.client : '',
              mode === 'admin' && e.price ? e.price : ''
            ].filter(Boolean).join(' · ');

            return `
              <li class="cal-detail-item">
                <div class="cal-detail-item-main">
                  <span class="cal-tag ${badgeClass}">${f.esc(e.status)}</span>
                  <strong>${f.esc(e.title)}</strong>
                  ${extraMeta ? `<span class="cal-detail-meta">${f.esc(extraMeta)}</span>` : ''}
                </div>
                ${adminLink}
              </li>
            `;
          }).join('');

          const bookingNotice = (mode === 'booking' && (selStatus === 'confirmed' || selStatus === 'pending'))
            ? '<p class="cal-notice cal-notice--warn">Esta fecha ya está reservada y bloqueada. Elige otro día disponible.</p>'
            : '';

          detailHtml = `
            <div class="cal-detail">
              <div class="cal-detail-head">
                <strong>${this.formatEs(selectedIso)}</strong>
                <span class="cal-detail-count">${selEvents.length} ${selEvents.length === 1 ? 'evento' : 'eventos'}</span>
              </div>
              ${bookingNotice}
              <ul class="cal-detail-list">${itemsHtml}</ul>
            </div>
          `;
        } else {
          const selTooFar = mode !== 'admin' && selectedIso > maxIso;
          const isSyncedInput = Boolean(dateInput && dateInput.value === selectedIso);
          const isAdminUser = window.TunaDB?.auth?.getCurrentUser?.()?.rol === 'admin';
          const ctaHref = window.TunaDB?.auth?.getCurrentUser?.()
            ? `FormularioContratacion.html?fecha=${encodeURIComponent(selectedIso)}`
            : `AccesoContratacion.html?fecha=${encodeURIComponent(selectedIso)}`;
          const publicCta = (mode === 'public' && !selPast && !selTooFar && !isAdminUser)
            ? `<a href="${ctaHref}" class="btn btn-primary cal-detail-btn">Solicitar reserva para el ${this.formatEs(selectedIso)}</a>`
            : '';

          detailHtml = `
            <div class="cal-detail">
              <div class="cal-detail-head">
                <strong>${this.formatEs(selectedIso)}</strong>
                <span class="cal-tag ${(selPast || selTooFar) ? 'cal-tag--past' : 'cal-tag--free'}">${selPast ? 'Fecha pasada' : (selTooFar ? 'Fuera de plazo' : 'Disponible')}</span>
              </div>
              <p class="cal-detail-empty">
                ${selPast ? 'Esta fecha ya ha pasado.' : (selTooFar ? `Solo se admiten reservas hasta el ${this.formatEs(maxIso)}.` : (mode === 'booking' ? (isSyncedInput ? 'Fecha disponible y seleccionada en el formulario.' : 'Fecha disponible. Haz clic sobre el día para usarla en el formulario.') : 'No hay reservas registradas para este día. La tuna está disponible.'))}
              </p>
              ${publicCta}
            </div>
          `;
        }
      } else {
        detailHtml = `
          <div class="cal-detail cal-detail--hint">
            <p class="cal-detail-empty">
              ${mode === 'booking'
                ? 'Haz clic en cualquier día disponible del calendario para seleccionarlo automáticamente en el formulario.'
                : 'Haz clic en cualquier día del calendario para consultar las reservas, actuaciones o disponibilidad.'}
            </p>
          </div>
        `;
      }

      container.innerHTML = `
        <div class="tuna-calendar" role="region" aria-label="Calendario de reservas de servicios">
          <div class="cal-header">
            <div class="cal-title-group">
              <h3 class="cal-month-title"><span>${this.MONTHS[viewMonth]}</span> ${viewYear}</h3>
              <span class="cal-month-summary">
                ${monthConfirmed} <span>${monthConfirmed === 1 ? 'reservada' : 'reservadas'}</span> · ${monthPending} <span>${monthPending === 1 ? 'pendiente' : 'pendientes'}</span>${monthPerf ? ` · ${monthPerf} <span>${monthPerf === 1 ? 'actuación' : 'actuaciones'}</span>` : ''}
              </span>
            </div>
            <div class="cal-nav">
              <button type="button" class="btn btn-outline cal-nav-btn" data-cal-action="prev" aria-label="Mes anterior">‹</button>
              <button type="button" class="btn btn-outline cal-nav-btn cal-nav-today" data-cal-action="today">Hoy</button>
              <button type="button" class="btn btn-outline cal-nav-btn" data-cal-action="next" aria-label="Mes siguiente">›</button>
            </div>
          </div>

          <div class="cal-legend" aria-label="Leyenda del calendario">
            <span class="cal-legend-item"><span class="cal-dot cal-dot--confirmed"></span>${mode === 'admin' ? 'Confirmado' : 'Reservada'}</span>
            <span class="cal-legend-item"><span class="cal-dot cal-dot--pending"></span>Pendiente</span>
            <span class="cal-legend-item"><span class="cal-dot cal-dot--performance"></span>Actuación oficial</span>
            ${mode === 'admin'
              ? '<span class="cal-legend-item"><span class="cal-dot cal-dot--done"></span>Realizado</span>'
              : '<span class="cal-legend-item"><span class="cal-dot cal-dot--free"></span>Seleccionada</span>'}
          </div>

          <div class="cal-weekdays" aria-hidden="true">
            ${this.WEEKDAYS.map((w) => `<span translate="no">${w}</span>`).join('')}
          </div>
          <div class="cal-grid">
            ${cells.join('')}
          </div>

          ${detailHtml}
        </div>
      `;

      container.querySelector('[data-cal-action="prev"]')?.addEventListener('click', () => {
        viewMonth -= 1;
        if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
        render();
      });

      container.querySelector('[data-cal-action="next"]')?.addEventListener('click', () => {
        if (mode !== 'admin') {
          const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
          const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
          if (this.toIso(nextY, nextM, 1) > maxIso) {
            window.TunaApp?.showToast?.('El calendario admite reservas con hasta 2 años de antelación.', 'info');
            return;
          }
        }
        viewMonth += 1;
        if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
        render();
      });

      container.querySelector('[data-cal-action="today"]')?.addEventListener('click', () => {
        const d = new Date();
        viewYear = d.getFullYear();
        viewMonth = d.getMonth();
        const todayEvs = currentEventsMap.get(today) || [];
        const todayStatus = this.dayPriority(todayEvs);
        if (mode === 'booking' && dateInput) {
          if (todayStatus === 'free') {
            selectedIso = today;
            dateInput.value = today;
            dateInput.dispatchEvent(new Event('change', { bubbles: true }));
            window.TunaValidator?.clearFieldError?.(dateInput);
          } else {
            selectedIso = dateInput.value || '';
            window.TunaApp?.showToast?.('Hoy no está disponible para reservar. Elige un día libre en el calendario.', 'info');
          }
        } else {
          selectedIso = today;
        }
        render();
      });

      container.querySelectorAll('.cal-day').forEach((btn) => {
        btn.addEventListener('click', () => {
          const iso = btn.getAttribute('data-date');
          const evs = currentEventsMap.get(iso) || [];
          const status = this.dayPriority(evs);

          if (mode === 'booking' && dateInput) {
            if (iso < today) {
              window.TunaApp?.showToast?.('Selecciona una fecha futura a partir de hoy.', 'info');
              return;
            }
            if (iso > maxIso) {
              window.TunaApp?.showToast?.(`Solo aceptamos reservas con hasta 2 años de antelación (hasta el ${this.formatEs(maxIso)}).`, 'info');
              return;
            }
            if (status !== 'free') {
              window.TunaApp?.showToast?.(`El ${this.formatEs(iso)} no está disponible (${status === 'performance' ? 'actuación oficial' : 'fecha reservada'}). Elige otro día libre.`, 'error');
              return;
            }
            selectedIso = iso;
            dateInput.value = iso;
            dateInput.dispatchEvent(new Event('change', { bubbles: true }));
            window.TunaValidator?.clearFieldError?.(dateInput);
          } else {
            selectedIso = iso;
          }
          render();
        });
      });

      // Restaurar foco de teclado tras re-renderizar (accesibilidad WCAG)
      if (focusAction) {
        container.querySelector(`[data-cal-action="${focusAction}"]`)?.focus();
      } else if (focusDate) {
        (container.querySelector(`[data-date="${focusDate}"]`) || container.querySelector('.cal-day'))?.focus();
      }
    };

    if (dateInput) {
      dateInput.addEventListener('change', () => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) {
          selectedIso = dateInput.value;
          viewYear = Number(selectedIso.slice(0, 4));
          viewMonth = Number(selectedIso.slice(5, 7)) - 1;
          render();
        }
      });
    }

    render();
    // Al cambiar de idioma se vuelve a pintar (días de la semana en el idioma nuevo)
    document.addEventListener('tuna:langchange', render);
    return {
      refresh: render,
      isDateBooked: (iso) => {
        const st = this.dayPriority(this.collectEvents(mode).get(iso) || []);
        return st === 'confirmed' || st === 'pending';
      }
    };
  }
};

window.TunaCalendar = TunaCalendar;
