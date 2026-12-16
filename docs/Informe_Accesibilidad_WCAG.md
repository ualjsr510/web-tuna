# Informe de accesibilidad (WCAG 2.1 AA / WAI)

**Web:** Portal de la Tuna de la Facultad de Derecho de Almería (`prototipo/`)
**Norma de referencia:** WCAG 2.1, nivel AA (W3C · iniciativa WAI), que es también la que exige la norma europea EN 301 549 y el RD 1112/2018 a las webs públicas en España.
**Fecha de la revisión:** 16/12/2026

---

## 1. Resumen

| | Resultado |
| :--- | :--- |
| Páginas revisadas | 22 (15 públicas, 3 del área de cliente y 4 del panel de administración) |
| Revisión automática (axe-core 4.14, reglas WCAG 2.0/2.1 A y AA) | **0 incumplimientos** en las 22 páginas |
| Antes de las correcciones de este informe | 7 páginas con fallos: 16 elementos con poco contraste, 7 desplegables sin nombre, 3 enlaces que solo se distinguían por el color, 1 zona con scroll inaccesible por teclado |
| Revisión manual | Teclado, enlace de salto, foco visible, mensajes de error, idioma, móvil a 360 px y movimiento reducido |
| Nivel que declaramos | **Conformidad parcial con WCAG 2.1 AA** (ver limitaciones en el apartado 5) |

---

## 2. Cómo se ha revisado

1. **Herramienta automática:** [axe-core](https://github.com/dequelabs/axe-core), el motor que usan Lighthouse y las DevTools de Chrome, ejecutado con un navegador Chromium sin interfaz sobre cada página ya cargada con sus datos de MySQL. Se entró como visitante, como cliente (`marta.gil@ual.es`) y como administrador para revisar también las zonas privadas.
2. **Teclado:** recorrido con `Tab`, `Mayús+Tab`, `Intro` y `Esc` por menús, formularios, calendario de reservas, cesta y panel.
3. **Formularios:** envío con errores a propósito para comprobar que el error se ve, se anuncia y queda asociado a su campo.
4. **Móvil:** pantallas de 360 × 740 px, comprobando que ninguna página se desborda en horizontal.

Para repetir la revisión automática basta con abrir la página en Chrome → DevTools → *Lighthouse* → *Accesibilidad*, o instalar la extensión *axe DevTools*.

---

## 3. Medidas aplicadas, por principio de las WCAG

### 3.1 Perceptible

| Criterio | Qué hemos hecho | Dónde |
| :--- | :--- | :--- |
| 1.1.1 Contenido no textual (A) | Todas las imágenes tienen `alt` descriptivo (142 en las páginas públicas); las de los productos, miembros y certámenes reciben el nombre de la base de datos. Los iconos decorativos llevan `aria-hidden="true"`. | `visitante/*.html`, `js/catalog.js`, `js/main.js` |
| 1.3.1 Información y relaciones (A) | Encabezados `h1`→`h2`→`h3` en orden, tablas con `<th>`, cada campo de formulario dentro de su `<label>`, regiones `header`/`nav`/`main`/`footer`. | Todas las páginas |
| 1.3.5 Propósito de los campos (AA) | `autocomplete` en nombre, correo, teléfono y contraseña. | `Registro.html`, `AccesoContratacion.html`, `FormularioContratacion.html` |
| 1.4.1 Uso del color (A) | Los enlaces dentro de un texto van subrayados; los estados (pendiente, confirmado…) llevan texto, no solo color. | `css/componentes.css` |
| 1.4.3 Contraste mínimo (AA) | Texto con contraste ≥ 4,5:1. En esta revisión se corrigieron el verde de «En stock» (3,3 → 5:1), los días pasados del calendario (4,07 → 6:1), los números de la lista de canciones (1,6 → 5,3:1) y la etiqueta «Reproduciendo ahora» (3,2 → 10:1). | `css/componentes.css`, `js/audio-player.js`, `Repertorio.html` |
| 1.4.4 / 1.4.10 Tamaño del texto y adaptación (AA) | Diseño adaptable sin scroll horizontal a 360 px; tamaños en `rem`/`clamp()`. | `css/styles.css` |

### 3.2 Operable

| Criterio | Qué hemos hecho | Dónde |
| :--- | :--- | :--- |
| 2.1.1 Teclado (A) | Todo se maneja con teclado: menús desplegables, calendario (los días son `<button>`), reproductor, cesta y panel. Las zonas con scroll (letra de la canción) se pueden enfocar. | `js/main.js`, `js/calendar.js`, `Repertorio.html` |
| 2.1.2 Sin trampas de teclado (A) | Los diálogos (cookies, ampliación de fotos) se cierran con `Esc` o con su botón. | `js/main.js` |
| 2.3.3 Animación por interacción | Si el sistema pide «reducir movimiento», se desactivan animaciones y desplazamientos suaves (`prefers-reduced-motion`). | `css/componentes.css` |
| **2.4.1 Evitar bloques (A)** | **Nuevo:** enlace «Saltar al contenido principal», el primero al pulsar `Tab` en cada página; lleva el foco a `<main>`. | `js/main.js` (`addSkipLink`), `css/componentes.css` |
| 2.4.2 Título de página (A) | Cada página tiene un `<title>` propio. | Todas |
| 2.4.3 Orden del foco (A) | El orden del foco sigue el visual. | Todas |
| 2.4.4 Propósito de los enlaces (A) | Textos de enlace claros («Descargar factura (PDF)», «Ver detalle»…). | Todas |
| 2.4.7 Foco visible (AA) | **Reforzado:** contorno granate de 3 px en todo elemento enfocable con el teclado (dorado sobre fondos oscuros). | `css/componentes.css` |

### 3.3 Comprensible

| Criterio | Qué hemos hecho | Dónde |
| :--- | :--- | :--- |
| 3.1.1 / 3.1.2 Idioma (A/AA) | `<html lang="es">`, que pasa a `en` o `fr` al cambiar el idioma con el selector ES/EN/FR. | `js/main.js` (`TunaI18n`) |
| 3.2.2 Al introducir datos (A) | Ningún campo cambia de página por sí solo; las acciones van siempre con un botón. | Formularios |
| 3.3.1 Identificación de errores (A) | El campo con error se marca con `aria-invalid="true"` y debajo aparece el mensaje con `role="alert"`. **Nuevo:** el mensaje queda enlazado al campo con `aria-describedby`, así el lector de pantalla lo vuelve a leer al volver al campo. | `js/forms.js` (`TunaValidator`) |
| 3.3.2 Etiquetas o instrucciones (A) | Etiquetas visibles, ejemplos en los marcadores y casillas de privacidad con enlace a la política. | Formularios |
| 3.3.3 Sugerencias ante errores (AA) | Mensajes orientativos que dicen cómo corregir («La letra del DNI no es correcta, para ese número corresponde la Z», «Esa fecha supone una edad de 200 años…»). | `js/forms.js`, `app/Core/Validator.php` |
| 3.3.4 Prevención de errores (AA) | Paso de confirmación antes de pagar; confirmación antes de borrar en el panel. | `ConfirmacionPedido.html`, `js/admin.js` |

### 3.4 Robusto

| Criterio | Qué hemos hecho | Dónde |
| :--- | :--- | :--- |
| 4.1.2 Nombre, función y valor (A) | **Corregido:** 13 desplegables de filtros (panel y repertorio) no tenían nombre accesible; ahora llevan `aria-label` (traducido a EN/FR). El calendario usa `aria-label` por día y `aria-pressed` en el seleccionado. | `js/admin.js`, `admin/Pedidos.html`, `admin/Contratos.html`, `Repertorio.html`, `js/calendar.js` |
| 4.1.3 Mensajes de estado (AA) | Los avisos emergentes van en una zona `aria-live="polite"`; la ficha de producto del catálogo se anuncia sin mostrar un aviso flotante. | `js/main.js` (`showToast`), `js/catalog.js` |

---

## 4. Correcciones hechas en esta revisión

| # | Problema encontrado | Criterio | Corrección |
| :-: | :--- | :--- | :--- |
| 1 | Texto «En stock» verde #16a34a sobre blanco (3,29:1) | 1.4.3 | Verde #15803d (5:1) |
| 2 | Días pasados del calendario atenuados con `opacity` (4,07:1) | 1.4.3 | Gris #625c5e sobre #f6f3f3, sin opacidad |
| 3 | Números de la lista de canciones dorado claro sobre crema (1,59:1) | 1.4.3 | Dorado oscuro `c-gold-dark` |
| 4 | «Reproduciendo ahora» gris sobre negro (3,19:1) | 1.4.3 | Dorado claro sobre negro |
| 5 | Enlaces de la política de privacidad distinguibles solo por el color | 1.4.1 | Enlaces de texto subrayados |
| 6 | Letra de la canción con scroll, no enfocable | 2.1.1 | `tabindex="0"` y `aria-label` |
| 7 | 13 desplegables sin nombre accesible | 4.1.2 | `aria-label` |
| 8 | No había forma de saltarse el menú | 2.4.1 | Enlace de salto |
| 9 | Foco poco visible en campos de filtros | 2.4.7 | Contorno de 3 px |
| 10 | Mensaje de error no asociado a su campo | 3.3.1 | `aria-describedby` |
| 11 | Animaciones sin respetar «reducir movimiento» | 2.3.3 | `prefers-reduced-motion` |

---

## 5. Limitaciones conocidas

- Las herramientas automáticas solo detectan entre un 30 y un 40 % de los problemas posibles. La revisión manual se ha hecho con teclado y navegador, pero **no se ha probado con un lector de pantalla real** (NVDA, JAWS o VoiceOver). Es la siguiente prueba recomendable.
- Los vídeos incrustados de YouTube (`Videos.html`) dependen del reproductor de YouTube; no tenemos subtítulos propios (criterio 1.2.2).
- Las canciones del reproductor no tienen transcripción, aunque sí se muestra la letra (1.2.1).
- Algunos textos que llegan de la base de datos (descripciones de productos nuevos creadas desde el panel) no se traducen al cambiar de idioma.
