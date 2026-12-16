# Informe Completo del Proyecto — Evaluación Final (XAMPP + PHP MVC + MySQL)

> [!IMPORTANT]
> Para la defensa hay una versión corta, punto por punto, en [`Explicacion_Rubrica.md`](Explicacion_Rubrica.md), y el informe de accesibilidad en [`Informe_Accesibilidad_WCAG.md`](Informe_Accesibilidad_WCAG.md). Este documento está pensado como **guía de estudio y defensa oral** para entender exactamente qué hace cada archivo, cómo viajan los datos desde el navegador hasta MySQL y dónde está implementado cada punto de la rúbrica.

---

## 1. Visión General: ¿Cómo funciona ahora la web?

Antes, el prototipo guardaba todo únicamente en `localStorage` del navegador. Ahora, la aplicación funciona con una **arquitectura cliente-servidor real sobre XAMPP (Apache + PHP 8.2 + MySQL/MariaDB)** siguiendo el patrón **Modelo-Vista-Controlador (MVC)**:

```mermaid
flowchart LR
    subgraph Navegador["Navegador Web (Vistas + JS)"]
        HTML["Páginas HTML\n(visitante / cliente / admin)"]
        JS["Módulos JS\n(db.js, forms.js, cart.js, admin.js, main.js)"]
    end

    subgraph ApachePHP["Servidor Apache + PHP 8.2 (XAMPP)"]
        FC["Front Controller\nprototipo/api.php"]
        RT["Router MVC\napp/Core/Router.php"]
        SEC["Seguridad & Filtros\nSecurity.php + Validator.php"]
        CTRL["Controladores\napp/Controllers/*Controller.php"]
        MDL["Modelos PDO\napp/Models/*Model.php"]
    end

    subgraph MySQL["Servidor MySQL / MariaDB"]
        DB[("Base de Datos 'tuna'\n31 tablas + 9 vistas + triggers")]
    end

    HTML --> JS
    JS <-->|"AJAX fetch (JSON / XML)\n+ Cookies + Token CSRF"| FC
    FC --> RT --> SEC --> CTRL --> MDL
    MDL <-->|"Sentencias Preparadas PDO\n+ Transacciones ACID"| DB
```

### El ciclo completo de una página en 3 pasos:
1. **Arranque (`Bootstrap`):** Cada página HTML carga primero `<script src="../api.php?controller=bootstrap&action=state"></script>`. PHP inicia la sesión segura (`TUNA_SESSID`), genera el token anti-CSRF, consulta **MySQL** y entrega al navegador el catálogo actualizado, miembros, certámenes, usuario en sesión e idioma activo.
2. **Interacción sin recargas (`AJAX`):** Cuando un usuario inicia sesión, filtra canciones, compra en el carrito o un administrador crea/edita/borra un producto, [`prototipo/js/db.js`](../prototipo/js/db.js) envía una petición asíncrona `fetch()` a [`prototipo/api.php`](../prototipo/api.php).
3. **Persistencia en MySQL:** El controlador PHP valida y filtra los datos, verifica permisos/CSRF, llama al Modelo `PDO` correspondiente y escribe en la base de datos `tuna` (visible al instante desde `phpMyAdmin`).

---

## 2. Mapa de Archivos Creados y Modificados

### A. Configuración, Despliegue y Base de Datos
| Archivo | Qué hace exactamente |
| :--- | :--- |
| [`database/mysql/tuna_xampp.sql`](../database/mysql/tuna_xampp.sql) | Esquema relacional completo compatible tanto con **MariaDB 10.4 (XAMPP)** como con **MySQL 8.0**. Contiene **31 tablas, 9 vistas y triggers** (incluyendo las nuevas tablas `pagos`, `facturas`, `intentos_login`, `auditoria_seguridad` y `consentimientos_cookies`). |
| [`app/Config/Database.php`](../app/Config/Database.php) | Conexión Singleton mediante `PDO` nativo (`utf8mb4`). Si detecta que la base de datos `tuna` aún no existe en tu XAMPP, **la crea y puebla automáticamente** leyendo `tuna_xampp.sql`. |
| [`install.php`](../install.php) y [`app/Views/install/status.php`](../app/Views/install/status.php) | Panel visual de diagnóstico en `http://localhost/tuna/install.php`: muestra si estás conectado a MySQL, cuántos registros hay en cada tabla, permite configurar contraseña de `root` si la tuvieras y restaurar los datos semilla con un clic. |
| [`desplegar_en_xampp.bat`](../desplegar_en_xampp.bat) | Script de Windows que copia/sincroniza automáticamente la web en `C:\xampp\htdocs\tuna`. |
| [`.htaccess`](../.htaccess) y [`index.php`](../index.php) | Configuración de seguridad para Apache (impide listar carpetas, bloquea la descarga directa de `.sql`/`.db` e inyecta cabeceras de seguridad) y entrada principal del portal. |

### B. Núcleo MVC en PHP (`app/Core/`)
| Archivo | Responsabilidad en la arquitectura MVC |
| :--- | :--- |
| [`app/Core/Autoloader.php`](../app/Core/Autoloader.php) | Carga automática PSR-4 de clases del espacio de nombres `App\*` sin `require` manuales. |
| [`app/Core/Router.php`](../app/Core/Router.php) | Recibe `?controller=X&action=Y` desde `api.php` e invoca el método exacto del controlador. |
| [`app/Core/Controller.php`](../app/Core/Controller.php) | Clase padre de todos los controladores: respuestas `json()`, `xmlResponse()`, `render()`, verificación de sesión (`requireAuth()`), rol de administrador (`requireAdmin()`) y CSRF (`requirePostAndCsrf()`). |
| [`app/Core/Model.php`](../app/Core/Model.php) | Clase padre de todos los modelos: inyecta la instancia `PDO` conectada a MySQL (`$this->db`). |
| [`app/Core/Security.php`](../app/Core/Security.php) | Centraliza sesiones seguras, tokens CSRF, Bcrypt, limpieza XSS, cabeceras CSP, bloqueo por fuerza bruta y auditoría en MySQL. |
| [`app/Core/Validator.php`](../app/Core/Validator.php) | Filtra y valida todos los datos recibidos en el servidor devolviendo errores orientativos campo por campo. |

### C. Modelos (`app/Models/`) y Controladores (`app/Controllers/`)
| Dominio | Modelo (`SQL / PDO`) | Controlador (`HTTP / Reglas`) | Tablas de MySQL que gestiona |
| :--- | :--- | :--- | :--- |
| **Usuarios y Acceso** | [`UserModel.php`](../app/Models/UserModel.php) | [`AuthController.php`](../app/Controllers/AuthController.php) | `usuarios`, `intentos_login`, `v_clientes` |
| **Catálogo y Tienda** | [`ProductModel.php`](../app/Models/ProductModel.php) | [`ProductController.php`](../app/Controllers/ProductController.php) | `productos`, `producto_opciones`, `categorias_producto` |
| **Pedidos y Pagos** | [`OrderModel.php`](../app/Models/OrderModel.php) | [`OrderController.php`](../app/Controllers/OrderController.php) | `pedidos`, `pedido_lineas`, `pagos`, `facturas`, `devoluciones`, `devolucion_lineas` |
| **Contrataciones** | [`ContractModel.php`](../app/Models/ContractModel.php) | [`ContractController.php`](../app/Controllers/ContractController.php) | `contratos`, `tipos_evento` |
| **Miembros y Únete** | [`MemberModel.php`](../app/Models/MemberModel.php) | [`MemberController.php`](../app/Controllers/MemberController.php) | `miembros`, `instrumentos`, `solicitudes_ingreso` |
| **Certámenes** | [`ContestModel.php`](../app/Models/ContestModel.php) | [`ContestController.php`](../app/Controllers/ContestController.php) | `certamenes` |
| **Cancionero XML/JSON** | [`SongModel.php`](../app/Models/SongModel.php) | [`SongController.php`](../app/Controllers/SongController.php) | `canciones`, `generos`, `albumes`, `v_repertorio` |
| **Privacidad, Cookies e Idioma** | [`PrivacyModel.php`](../app/Models/PrivacyModel.php) | [`PrivacyController.php`](../app/Controllers/PrivacyController.php) | `consentimientos_cookies`, `auditoria_seguridad` |

---

## 3. Explicación Punto por Punto según la Rúbrica de Evaluación (55 / 55 pts)

### 3.1. Filtros de entrada en formularios y mensajes orientativos (5 pts)
Se ha programado una **validación en doble barrera** para que ningún dato erróneo llegue a MySQL y el usuario siempre sepa cómo corregirlo:
1. **En el navegador ([`prototipo/js/forms.js`](../prototipo/js/forms.js) — objeto `TunaValidator`):** Al perder el foco (`blur`) o enviar un formulario, si un campo falla se marca en rojo (`.input-invalid`) y aparece justo debajo un mensaje `.field-error-hint` explicativo:
   - *Email:* exige formato `usuario@dominio.ext`.
   - *Teléfono:* exige 9 dígitos españoles comenzando por `6`, `7`, `8` o `9`.
   - *Código Postal:* valida el rango real de provincias españolas (`01000` a `52999`).
   - *Tarjeta de crédito:* comprueba matemáticamente el **algoritmo de Luhn** sobre los 16 dígitos (en la demo viene precargada `4111 1111 1111 1111`; si cambias un dígito verás saltar el aviso orientativo).
   - *Fechas de contratación:* impide contratar actuaciones en fechas pasadas.
   - *Contraseñas:* exige longitud mínima + combinación de letras y números, verificando coincidencia al repetirla.
2. **En el servidor PHP ([`app/Core/Validator.php`](../app/Core/Validator.php)):** Aunque alguien desactivase JavaScript, PHP vuelve a filtrar cada campo con `filter_var`, expresiones regulares Unicode y rangos numéricos, devolviendo HTTP `422 Unprocessable Entity` con el mapa exacto `errors: { campo: "mensaje" }`.

---

### 3.2. Panel de Administrador: Alta, Modificación, Borrado y Listado Multicriterio (10 pts)
En [`prototipo/js/admin.js`](../prototipo/js/admin.js) todas las pantallas de `prototipo/admin/` operan directamente contra MySQL (y cualquier cambio se refleja al instante en la parte pública):
- **Productos** ([`ProductoNuevo.html`](../prototipo/admin/ProductoNuevo.html) y [`ProductosGestion.html`](../prototipo/admin/ProductosGestion.html)):
  - **Alta** en `productos` + `producto_opciones`.
  - **Modificación** de nombre, precio, stock y descripción en el panel derecho.
  - **Borrado** con cuadro de confirmación de seguridad.
  - **Listado bajo múltiples criterios simultáneos:** buscador por texto + selector de categoría + filtro de disponibilidad (*Con stock / Stock bajo 1–5 / Agotados*) + ordenación (*Precio asc/desc, Stock asc/desc, Nombre A-Z*).
- **Miembros** ([`MiembroNuevo.html`](../prototipo/admin/MiembroNuevo.html) y [`MiembrosGestion.html`](../prototipo/admin/MiembrosGestion.html)): Alta, edición, baja y filtrado combinado por nombre, instrumento y antigüedad.
- **Certámenes** ([`CertamenNuevo.html`](../prototipo/admin/CertamenNuevo.html) y [`CertamenesGestion.html`](../prototipo/admin/CertamenesGestion.html)): Alta, edición, eliminación y filtrado por búsqueda, sede/ciudad y orden cronológico.
- **Pedidos, Contratos y Cartera de Clientes:** Filtrado combinado por estado, método de pago, búsqueda y ordenación por importe o actividad, cambio de estado y borrado.

---

### 3.3. Los 8 Elementos de Seguridad Implementados (mínimo exigido: 5) (5 pts)

> [!TIP]
> Si el profesor pregunta en la defensa *"¿Qué 5 elementos de seguridad habéis metido?"*, tienes **8 medidas reales y demostrables en código** para responder con solvencia:

1. **Prevención de Inyección SQL (SQLi):** En [`app/Config/Database.php`](../app/Config/Database.php) está forzado `PDO::ATTR_EMULATE_PREPARES => false`, y todos los modelos usan `$this->db->prepare(...)` con parámetros enlazados.
2. **Hashing Criptográfico Bcrypt de Contraseñas:** En [`app/Core/Security.php`](../app/Core/Security.php) se usa `password_hash($plain, PASSWORD_BCRYPT)` con sal aleatoria automática (`$2y$10$...`). Nunca se guarda texto plano en `usuarios`.
3. **Protección contra XSS (Cross-Site Scripting):** Limpieza de etiquetas `<script>` y atributos `on*=` en `Security.php`, más escape sistemático con `htmlspecialchars(..., ENT_QUOTES, 'UTF-8')` en PHP y `TunaApp.format.esc()` en JS.
4. **Tokens Anti-CSRF (Cross-Site Request Forgery):** Cada sesión genera un token de 64 caracteres hexadecimales con `random_bytes(32)` y [`app/Core/Controller.php`](../app/Core/Controller.php) bloquea con `HTTP 403` cualquier `POST` sin cabecera `X-CSRF-Token` verificada mediante `hash_equals()`.
5. **Blindaje de Sesiones y Expiración por Inactividad:** Cookie de sesión `TUNA_SESSID` con `HttpOnly=true`, `SameSite=Lax`, `session.use_strict_mode=1`, regeneración de ID tras login (`session_regenerate_id(true)` contra *Session Fixation*) y caducidad automática tras **15 minutos de inactividad**.
6. **Control de Acceso Basado en Roles (RBAC):** Aunque alguien intente llamar a `api.php?controller=product&action=delete` manualmente, `requireAdmin()` en el servidor comprueba `$_SESSION['user']['rol'] === 'admin'` y rechaza la petición (`HTTP 401/403`).
7. **Protección contra Fuerza Bruta (Rate Limiting en BD):** La tabla `intentos_login` contabiliza fallos por correo e IP; al llegar a **5 intentos fallidos** en 5 minutos, bloquea temporalmente el acceso e informa del tiempo de espera restante.
8. **Seguridad en Explotación Apache + Auditoría:** El fichero [`.htaccess`](../.htaccess) desactiva el listado de directorios (`Options -Indexes`), impide descargar `.sql`/`.db`/`db.local.php`, añade cabeceras `Content-Security-Policy`, `X-Frame-Options: SAMEORIGIN` (anti-*Clickjacking*) y `X-Content-Type-Options: nosniff`. Además, toda acción crítica queda registrada en la tabla `auditoria_seguridad` (visible en la portada del Panel Admin).

---

### 3.4. Las 5 Mejoras de Valor Añadido (25 pts)

#### 1) Pago del Carrito y Anotación Multi-Tabla en MySQL (5 pts)
Al pulsar **«Formalizar y Pagar Pedido»** en el Paso 4 ([`ConfirmacionPedido.html`](../prototipo/visitante/ConfirmacionPedido.html)), [`OrderModel.php`](../app/Models/OrderModel.php) ejecuta una **transacción ACID (`beginTransaction` → `commit` / `rollBack`)** que impacta en **6 tablas relacionadas**:

```mermaid
sequenceDiagram
    participant C as Cliente (ConfirmacionPedido.html)
    participant OC as OrderController.php
    participant OM as OrderModel.php (PDO Transaction)
    participant DB as MySQL (Base de datos 'tuna')

    C->>OC: POST api.php?controller=order&action=checkout
    OC->>OC: Verifica CSRF + Valida Dirección y Pago (Luhn/Bizum/IBAN)
    OC->>OM: createCheckoutTransaction()
    OM->>DB: START TRANSACTION
    OM->>DB: 1. SELECT stock FOR UPDATE en producto_opciones
    OM->>DB: 2. INSERT INTO pedidos (genera PED-2026-XXX)
    OM->>DB: 3. INSERT INTO pedido_lineas (Trigger descuenta stock real)
    OM->>DB: 4. INSERT INTO pagos (TXN-2026-XXXXX + tarjeta enmascarada **** 1111)
    OM->>DB: 5. INSERT INTO facturas (FAC-2026-XXXX + Base Imponible + IVA 21%)
    OM->>DB: 6. UPDATE usuarios (dirección habitual) + INSERT auditoria_seguridad
    OM->>DB: COMMIT
    OM-->>C: Devuelve Pedido + Nº Factura + Ref. Pasarela → Paso 5 (ReciboPedido.html)
```

> [!NOTE]
> Por seguridad bancaria (estándar PCI-DSS), jamás se guarda el número completo de la tarjeta ni el CVV en MySQL: en la tabla `pagos` solo se almacena la máscara `**** **** **** 1111` y la referencia única de transacción (`TXN-2026-...`), que puedes ver tanto en el recibo del cliente como en `admin/PedidoDetalle.html`.

#### 2) Diseño Responsive Adaptable (5 pts)
En [`prototipo/css/styles.css`](../prototipo/css/styles.css) y [`prototipo/js/main.js`](../prototipo/js/main.js):
- En pantallas `<= 980px` aparece automáticamente el botón hamburguesa `☰` en la cabecera principal y el botón `Menú` en la barra lateral de administración.
- Los paneles maestro-detalle (`ProductosGestion`, `MiembrosGestion`, `CertamenesGestion`, `Miembros`, `Certámenes`, `Checkout`) pasan de dos columnas horizontales a apilado vertical limpio.
- Todas las tablas quedan envueltas en `.table-responsive-wrap` para permitir desplazamiento táctil sin romper el ancho de pantalla en móviles (`360px`).

#### 3) Web Multi-idioma (`ES | EN | FR`) (5 pts)
En la barra superior de todas las páginas verás el selector **`ES | EN | FR`** gestionado por `TunaI18n` en [`prototipo/js/main.js`](../prototipo/js/main.js):
- Traduce al vuelo menús, desplegables, botones, cabeceras del pie de página y paneles de administración sin recargar la pantalla.
- Comunica la elección a [`PrivacyController.php`](../app/Controllers/PrivacyController.php), fijando la cookie HTTP `tuna_lang` durante 1 año y actualizando `<html lang="...">`.

#### 4) Cookies y Política de Privacidad para todos los datos personales (5 pts)
- **Banner y Modal de Cookies (`TunaCookieUI`):** Permite elegir *«Aceptar todas»*, *«Solo necesarias»* o *«Configurar»* (técnicas, personalización/idioma y estadísticas). Al guardar, PHP emite `setcookie('tuna_cookie_consent', ...)` y guarda evidencia anonimizada (hash SHA-256 de IP) en la tabla MySQL `consentimientos_cookies`. Puedes reabrir la configuración en cualquier momento desde el enlace **«Configurar Cookies»** del pie de página.
- **Página legal completa:** [`PoliticaPrivacidad.html`](../prototipo/visitante/PoliticaPrivacidad.html) detalla el responsable del tratamiento, derechos ARCO/RGPD y una tabla desglosada con **todos los formularios que recogen datos personales** (Registro, Checkout/Envíos, Contrataciones, Únete y Seguridad), exigiendo además marcar su casilla de aceptación en cada formulario.

#### 5) Solución con AJAX y XML / JSON (5 pts)
- **AJAX + XML real desde MySQL:** En [`Repertorio.html`](../prototipo/visitante/Repertorio.html), al escribir en el buscador o elegir un género musical, JavaScript invoca de forma asíncrona `api.php?controller=song&action=xml`. [`SongModel.php`](../app/Models/SongModel.php) construye un documento XML con `DOMDocument` desde MySQL (`Content-Type: application/xml`) y el navegador lo procesa con `DOMParser` para actualizar la tabla sin recargar. Además incluye botón **«Descargar XML»**.
- **AJAX + JSON y Exportación Admin:** Todas las operaciones de catálogo, login, carrito y administración usan JSON asíncrono, y en las vistas de administración dispones de botones directos para exportar Productos y Pedidos en **XML** (`exportXml`) y Contratos/Certámenes en **JSON**.

---

## 4. Guía Rápida para Probarlo y Demostrarlo en Clase

1. **Publicar en XAMPP:** Haz doble clic en [`desplegar_en_xampp.bat`](../desplegar_en_xampp.bat) (copia el proyecto a `C:\xampp\htdocs\tuna`).
2. **Encender servicios:** Abre **XAMPP Control Panel** e inicia **Apache** y **MySQL**.
   - *Detalle importante en tu PC:* Tienes instalado también el servicio de Windows `MySQL80` ocupando el puerto `3306` con contraseña. Tienes dos opciones muy cómodas:
     - **Opción A:** Abrir `http://localhost/tuna/install.php` e introducir ahí la contraseña de `root` de tu MySQL 8.0 (pulsa *Guardar conexión* y listo).
     - **Opción B:** Detener el servicio `MySQL80` en el Administrador de Tareas → Pestaña *Servicios*, e iniciar el MySQL propio de XAMPP (usuario `root`, contraseña vacía).
3. **Verificación visual rápida antes de exponer:**
   - Entra en `http://localhost/tuna/install.php` → verás el sello verde **`CONECTADO A MYSQL`** y el contador en vivo de cada tabla.
   - Pulsa **Ir al Portal Web →** (`http://localhost/tuna/`):
     - Prueba el **banner de Cookies** abajo y el selector **`ES | EN | FR`** arriba a la derecha.
     - Entra en *Cancionero → Nuestro repertorio* para enseñar la carga **AJAX + XML** en tiempo real.
     - Añade una capa a la cesta y completa los 5 pasos del **Checkout** (cliente demo: `marta.gil@ual.es` / `cliente123`), comprobando en el recibo el número de factura `FAC-2026-...` y referencia `TXN-2026-...`.
     - Entra como **Administrador** (`admin@derechoual.es` / `admin123`) para enseñar el **CRUD multicriterio**, el descuento de stock tras la compra y la tabla de **Auditoría de Seguridad** en vivo.
