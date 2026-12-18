# Cómo hemos implementado cada punto de la rúbrica

Chuleta para la defensa: una explicación corta por cada criterio de la *Evaluación final* y dónde enseñarlo. El informe largo con diagramas está en [`Informe_Evaluacion_Final.md`](Informe_Evaluacion_Final.md) y el de accesibilidad en [`Informe_Accesibilidad_WCAG.md`](Informe_Accesibilidad_WCAG.md).

**Cuentas de prueba:** cliente `marta.gil@ual.es` / `cliente123` · administrador `admin@derechoual.es` / `admin123`

---

## Programación de aspectos fundamentales

### MVC (obligatorio, no puntúa)
Todas las peticiones entran por `prototipo/api.php` → `app/Core/Router.php`, que llama al **controlador** (`app/Controllers/*Controller.php`). El controlador valida y comprueba permisos, el **modelo** (`app/Models/*Model.php`) habla con MySQL mediante PDO y la **vista** son las páginas HTML de `prototipo/`, que piden y pintan los datos en JSON o XML.

### Filtros de entrada y mensajes de error orientativos (5 pts)
Doble barrera:
- **En el navegador** (`prototipo/js/forms.js`, `TunaValidator`): al salir de un campo o al enviar, el campo se marca en rojo y debajo sale un mensaje que dice cómo corregirlo. DNI con letra de control, teléfono, código postal, tarjeta con algoritmo de Luhn, contraseña con letras y números, fechas.
- **En el servidor** (`app/Core/Validator.php`): repite todas las comprobaciones aunque se desactive JavaScript y devuelve el error de cada campo (HTTP 422).
- **Valores exagerados:** cada número y fecha tiene un rango realista, en el navegador (`min`/`max` de los campos, `TunaInputLimits` en `main.js`) y en el servidor:

| Campo | Rango permitido |
| :--- | :--- |
| Fecha de nacimiento | entre 14 y 120 años (con 200 años: «Esa fecha supone una edad de 200 años, que no es realista») |
| Fecha de contratación | de hoy a 2 años vista, y no puede estar ya reservada |
| Asistentes / horas / tunos | 1–5000 / 1–8 / 3–25 |
| Unidades por artículo en la cesta | 1–10 |
| Precio / stock de producto | 0,50–5000 € / 0–10 000 |
| Año de ingreso de un miembro | 1993 (fundación) – año que viene |
| Fecha de certamen o actuación | 1993 – 2 años vista; hora entre 00:00 y 23:59 |
| Contadores de la portada | número entero, con «+» opcional (máx. 500 galardones, 100 álbumes) |

**Demostrar:** en `Registro.html` poner nacimiento en 1826 → sale el aviso. En el catálogo pedir 50 unidades → aviso de máximo 10.

### Panel de administración: alta, modificación, borrado y listado por varios criterios (10 pts)
`prototipo/js/admin.js` + controladores con `requireAdmin()`. Todo se guarda en MySQL.

| Sección | Alta | Modificación | Borrado | Listado y filtros |
| :--- | :-: | :-: | :-: | :--- |
| Productos | ✓ | ✓ | ✓ | texto + categoría + stock + 5 órdenes + exportar XML |
| Miembros | ✓ (con foto) | ✓ | ✓ | texto + instrumento + antigüedad |
| Actuaciones de la portada | ✓ | ✓ | ✓ | por fecha |
| Textos de la portada | — | ✓ | — | — |
| Pedidos | (los crea el cliente) | cambio de estado | ✓ | texto + estado + método de pago + orden + exportar XML |
| Contratos | (los crea el cliente o vía cesta) | aceptar / rechazar / cambio de estado | ✓ | texto + estado + orden; calendario interactivo |
| Clientes | (se registran ellos) | — | baja (borrado lógico) | texto + orden; ficha con sus pedidos y contratos |

Además: estadísticas con gráficas en `admin/index.html` y registro de auditoría.

### Al menos 5 elementos de seguridad (5 pts)
Tenemos 11:
1. **Inyección SQL:** sentencias preparadas PDO con `ATTR_EMULATE_PREPARES = false` (`app/Config/Database.php`).
2. **Contraseñas con bcrypt:** `password_hash()` / `password_verify()` (`Security.php`).
3. **XSS:** limpieza de entrada (`Security::clean`) y escape de salida (`htmlspecialchars` en PHP, `TunaApp.format.esc` en JS).
4. **CSRF:** token aleatorio de 64 caracteres por sesión, comprobado con `hash_equals()` en cada POST.
5. **Sesión segura:** cookie `HttpOnly` y `SameSite`, `session_regenerate_id()` al iniciar sesión y cierre tras 15 min de inactividad.
6. **Control de acceso por roles:** `requireAdmin()` en el servidor; el cliente no puede llamar a acciones de administración aunque escriba la URL.
7. **Fuerza bruta:** bloqueo tras 5 intentos fallidos en 5 minutos (tabla `intentos_login`).
8. **Apache (`.htaccess`):** sin listado de carpetas, se bloquea la descarga de `.sql`, `.db`, `.eml` y `db.local.php`; cabeceras `X-Frame-Options`, `nosniff` y `Referrer-Policy`.
9. **Auditoría y correo:** cada acción importante queda en `auditoria_seguridad`, y el `Mailer` rechaza saltos de línea en destinatario y asunto (inyección de cabeceras).
10. **Antispam:** como mucho 3 reservas pendientes por correo, 8 solicitudes de reserva y 10 compras sin cuenta al día por IP, para que nadie bloquee el calendario ni agote el stock con peticiones falsas.
11. **Errores sin fugas:** los fallos internos de MySQL solo se detallan en local (XAMPP); a los demás se les muestra un mensaje genérico y el detalle va al registro de errores.

---

## Programación de valor añadido (se valoran 5 de las 8)

Las **8 están implementadas**. Proponemos que se valoren estas cinco, que son las más completas y fáciles de demostrar:

### ★ 1. Pago del carrito y anotación en la base de datos (5 pts)
Cesta (admite productos de la tienda y contrataciones de actuaciones como un artículo más) → identificación → dirección → pago (pasarela interactiva con tarjeta Luhn + comprobación de caducidad + autorización 3D Secure, Bizum o transferencia) → confirmación → recibo. Al pagar, `OrderModel::createCheckoutTransaction()` abre **una transacción** y escribe en `pedidos`, `pedido_lineas` (un trigger descuenta el stock), `contratos` (si hay contrataciones en la cesta), `pagos`, `facturas`, `usuarios` y `auditoria_seguridad`. Si algo falla, se deshace todo.

### ★ 2. Factura en PDF a partir de la base de datos y envío por correo (5 pts)
`app/Core/InvoicePdf.php` construye la factura con los datos de MySQL (emisor, DNI y dirección fiscal del cliente, líneas, base imponible, IVA 21 %, envío y forma de pago) usando nuestro generador `SimplePdf.php`, sin librerías externas.
- **Al pagar**, el correo de confirmación lleva la factura **adjunta en PDF** (`Mailer::send` con adjuntos MIME).
- Se puede **descargar** desde el recibo, el área de cliente y el panel, y **reenviar por correo** con el botón «Enviar factura por correo».
- En XAMPP, sin servidor de correo, el mensaje se guarda en `storage/correo/*.eml`: se abre con Outlook o Thunderbird y se ve el PDF adjunto.

### ★ 3. Reserva de una cita para un servicio (5 pts)
Calendario de disponibilidad (`prototipo/js/calendar.js`) en `Contratacion.html` y en el formulario: muestra los días reservados, pendientes y con actuación. Al pulsar un día libre se va al formulario con la fecha puesta; si no hay sesión, se pide **una sola vez** y después se vuelve al formulario (si ya había sesión, se salta directamente). El cliente puede **añadir la contratación a la cesta** (calculando el presupuesto en vivo y tramitándola junto a otros artículos) o enviarla directamente. El servidor **impide reservar dos veces la misma fecha** (`ContractModel::isDateBooked`) y envía un correo de confirmación. El administrador puede **aceptar o rechazar** directamente desde el listado o la ficha del contrato.

### ★ 4. Accesibilidad según WAI (5 pts)
WCAG 2.1 AA: **0 fallos** en la revisión automática (axe-core) de 22 páginas, enlace «Saltar al contenido», foco visible, errores asociados a su campo, contrastes corregidos y diálogos que se cierran con `Esc`. Detalle en [`Informe_Accesibilidad_WCAG.md`](Informe_Accesibilidad_WCAG.md).

### ★ 5. AJAX con XML / JSON (5 pts)
Todo el intercambio con el servidor es AJAX (`fetch`) con JSON (`prototipo/js/db.js`). Con XML: exportación dinámica de catálogo de productos (`api.php?controller=product&action=exportXml`) y de pedidos (`api.php?controller=order&action=exportXml`) generados en PHP con `DOMDocument` desde el panel de administración.

### Las otras tres (también hechas)
- **Responsive:** menú hamburguesa, paneles que se apilan y tablas con scroll; ninguna página se desborda a 360 px.
- **Multiidioma:** selector ES / EN / FR en todas las páginas (`prototipo/js/i18n.js`), guardado en la cookie `tuna_lang`.
- **Cookies y política de privacidad:** banner con «Aceptar todas / Solo necesarias / Configurar», consentimiento guardado en `consentimientos_cookies` y `PoliticaPrivacidad.html` con todos los formularios que recogen datos.

---

## Arreglos de esta revisión (16/12/2026)

- **Login y registro rotos:** el código nuevo usaba las columnas `dni`, `fecha_nacimiento` y `cliente_dni`, que no estaban en la base de datos. Se han añadido al esquema y una **migración automática** las crea en las bases de datos ya instaladas.
- **Error «FUNCTION … does not exist»:** si a la base de datos le faltan las funciones o triggers (por una importación a medias), ahora se recrean solos al arrancar, sin perder datos.
- **Formulario «Únete» daba error 500:** cogía el prefijo telefónico (+34) como instrumento. Corregido en el navegador y validado en el servidor.
- **Doble inicio de sesión al contratar:** ahora el login está en la misma página de acceso a la contratación, se conserva la fecha elegida y, con la sesión ya iniciada, se va directo al formulario.
- **«Ver detalle» en el catálogo** ya no muestra el aviso emergente.
- **Panel:** botones nuevos para eliminar pedidos y dar de baja clientes; avisos de error cuando un borrado falla.

## Revisión de seguridad y funcionamiento a fondo (16/12/2026)

Se atacó la web en local (accesos sin permiso, CSRF, inyección SQL, XSS en todos los campos, precios manipulados, fuerza bruta, fijación de sesión) y se recorrieron todas las páginas en los tres idiomas y en móvil, tableta y escritorio. Se corrigió:

- **Fuga de datos:** un cliente que intentaba cambiar la dirección de un pedido ajeno recibía los datos personales del otro cliente. Ahora se rechaza, y la dirección solo se cambia mientras el pedido está pendiente o en preparación.
- **Sesión perdida tras registrarse:** una validación en segundo plano simultánea machacaba la cookie de sesión nueva.
- **Clics perdidos** en formularios: el aviso del último campo desplazaba el botón al pulsarlo (por ejemplo, en «Cambiar contraseña» no pasaba nada).
- **Tallas inexistentes** se cambiaban en silencio por otra; ahora se avisa.
- **Devoluciones:** motivo, longitud del comentario y artículos validados en el servidor (antes salía un error SQL).
- **Bloqueo por fuerza bruta:** 5 fallos por cuenta y 20 por IP. Antes, 5 errores de cualquiera bloqueaban a toda una red compartida (por ejemplo, la clase durante la defensa).
- **Cerrar sesión** solo por POST.
- **Felicitaciones de cumpleaños:** una vez al día y sin duplicados, en vez de una consulta en cada visita.
- **Traducciones** del calendario y del registro; meses y días de la semana correctos en EN/FR.
- **Móvil:** el detalle de pedido del panel, Spotify, Historia y Vídeos se cortaban por la derecha.
