# Memoria Técnica — Evaluación Final (XAMPP + PHP MVC + MySQL)

**Proyecto:** Portal Oficial de la Tuna de la Facultad de Derecho de Almería  
**Rama:** `evaluacion-final`  
**Stack de Explotación:** Apache + PHP 8.2 (XAMPP) · MySQL 8 / MariaDB 10.4 (`PDO` nativo) · HTML5 / CSS3 / JavaScript ES6 (AJAX Fetch + XML `DOMParser`)

---

## 1. Arquitectura MVC Implementada (Obligatorio)

El proyecto se ha estructurado siguiendo estrictamente el patrón **Modelo-Vista-Controlador (MVC)**:

- **Modelos (`app/Models/` + `database/mysql/tuna_xampp.sql`):**
  - `Database.php`: Conexión Singleton `PDO` (`utf8mb4`, `ATTR_EMULATE_PREPARES => false`) con autoinstalador de esquema SQL.
  - `UserModel.php`, `ProductModel.php`, `OrderModel.php`, `ContractModel.php`, `MemberModel.php`, `ContestModel.php`, `SongModel.php`, `PrivacyModel.php`.
- **Controladores (`app/Controllers/` + `app/Core/`):**
  - Front Controller `prototipo/api.php` → `Router.php`.
  - `BootstrapController.php`, `AuthController.php`, `ProductController.php`, `OrderController.php`, `ContractController.php`, `MemberController.php`, `ContestController.php`, `SongController.php`, `PrivacyController.php`.
  - Núcleo transversal: `Controller.php`, `Security.php`, `Validator.php`.
- **Vistas (`app/Views/` y `prototipo/`):**
  - Vistas servidor PHP (`app/Views/install/status.php`, `app/Views/privacy/policy.php`) y vistas modulares cliente/administración/visitante en `prototipo/`, sincronizadas con controladores JS (`db.js`, `main.js`, `forms.js`, `cart.js`, `admin.js`, `cliente.js`, `catalog.js`).

---

## 2. Aspectos Fundamentales Evaluables

### 2.1. Filtros de entrada en formularios y mensajes orientativos (10/10)
Validación en **doble capa** (cliente en `TunaValidator` [`prototipo/js/forms.js`] y servidor en `App\Core\Validator` [`app/Core/Validator.php`]):
- Validación de formato de email, teléfonos españoles de 9 dígitos (`6/7/8/9`), códigos postales (`01000–52999`), contraseñas fuertes (letras + dígitos), algoritmo de **Luhn** en tarjetas bancarias, formato IBAN español, fechas futuras en contrataciones y rangos numéricos en stock/precios/años.
- Mensajes de error inline (`.field-error-hint`) justo debajo de cada campo indicando exactamente cómo corregir el dato introducido.

### 2.2. Operaciones completas de Administración y filtrado multicriterio (10/10)
Conectadas en tiempo real a MySQL desde `prototipo/admin/`:
- **Productos (`ProductoNuevo.html`, `ProductosGestion.html`):** Alta, edición, baja lógica y listado multicriterio (texto, categoría, disponibilidad de stock y ordenación por precio/stock/nombre).
- **Miembros (`MiembroNuevo.html`, `MiembrosGestion.html`):** Alta, edición, baja y filtrado por nombre, instrumento y antigüedad.
- **Certámenes (`CertamenNuevo.html`, `CertamenesGestion.html`):** Alta, edición, eliminación y filtrado por texto, ciudad sede y orden cronológico.
- **Pedidos, Contratos y Clientes:** Filtrado multicriterio por estado, método de pago, búsqueda textual e importe/actividad, cambio de estado y borrado.

### 2.3. Elementos de Seguridad incluidos (8 implementados — mínimo exigido: 5) (10/10)
1. **Prevención de Inyección SQL (SQLi):** Consultas parametrizadas `PDO` reales (`ATTR_EMULATE_PREPARES => false`) en el 100 % de los modelos.
2. **Contraseñas cifradas con Bcrypt:** `password_hash(..., PASSWORD_BCRYPT)` y `password_verify()` en PHP (`$2y$10$...`).
3. **Protección Anti-XSS:** Sanitización de entradas (`Security::clean`) y escape sistemático de salidas (`htmlspecialchars` en PHP y `TunaApp.format.esc` en JS).
4. **Tokens Anti-CSRF:** Generación criptográfica `random_bytes(32)` en sesión y validación con `hash_equals()` en todas las peticiones `POST`.
5. **Seguridad de Sesiones:** Cookie `TUNA_SESSID` con `HttpOnly`, `SameSite=Lax`, `use_strict_mode=1`, `session_regenerate_id(true)` tras login (anti *Session Fixation*) y cierre automático tras **15 minutos de inactividad**.
6. **Control de Acceso Basado en Roles (RBAC):** Verificación en servidor (`requireAuth` / `requireAdmin`) y guardia de rutas en cliente.
7. **Protección contra Fuerza Bruta (Rate Limiting):** Registro en tabla MySQL `intentos_login` con bloqueo temporal automático tras 5 intentos fallidos.
8. **Seguridad en Explotación Apache (`.htaccess`) y Auditoría:** `Options -Indexes`, bloqueo de acceso directo a `.sql`/`.db`/`db.local.php`, cabeceras `Content-Security-Policy`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff` y registro en tabla MySQL `auditoria_seguridad`.

---

## 3. Programación de Valor Añadido (5 Tareas Evaluables)

1. **Diseño RESPONSIVE (10/10):** Menú hamburguesa móvil en cabecera pública/cliente y panel lateral plegable en administración, tablas con desplazamiento horizontal táctil (`.table-responsive-wrap`) y adaptación automática de rejillas y paneles maestro-detalle a móvil (`<=680px`), tablet (`<=980px`) y escritorio.
2. **Pago del carrito y anotación en las diferentes tablas de MySQL (10/10):** Transacción ACID en `OrderModel::createCheckoutTransaction()` que actualiza e inserta de forma atómica en:
   - `pedidos` (cabecera y datos de entrega)
   - `pedido_lineas` (artículos, tallas e importes)
   - `producto_opciones` (descuento automático de stock vía trigger `trg_pl_stock`)
   - `pagos` (método Tarjeta/Bizum/Transferencia, referencia de pasarela y medio enmascarado)
   - `facturas` (numeración correlativa `FAC-2026-XXXX`, base imponible e IVA 21 %)
   - `usuarios` y `auditoria_seguridad`.
3. **Web Multi-idioma (10/10):** Selector interactivo **ES · EN · FR** en cabecera con traducción instantánea del interfaz y persistencia mediante cookie HTTP `tuna_lang` gestionada en PHP y cliente.
4. **Cookies y Política de Privacidad RGPD (10/10):** Banner inferior y modal configurable de cookies (`setcookie()` en PHP + trazabilidad anonimizada en tabla MySQL `consentimientos_cookies`), vista completa `prototipo/visitante/PoliticaPrivacidad.html` cubriendo todos los formularios de datos personales y casilla obligatoria verificada en cliente y servidor.
5. **Solución con AJAX y XML / JSON (10/10):**
   - Peticiones asíncronas `fetch()` JSON para catálogo, carrito, checkout, login y CRUD de administración sin recarga de página.
   - Generación dinámica de **XML** desde MySQL (`SongController::xml` con `DOMDocument`) consumido por AJAX y parseado con `DOMParser` en `Repertorio.html`, además de exportación en vivo a **XML** y **JSON** en el panel de administración.

---

## 4. Puesta en Marcha en XAMPP

1. Ejecuta `desplegar_en_xampp.bat` (o copia la carpeta del repositorio en `C:\xampp\htdocs\tuna`).
2. En **XAMPP Control Panel**, inicia **Apache** y **MySQL**.
   - *Nota:* Si en tu equipo Windows está corriendo el servicio `MySQL80` en el puerto `3306` con contraseña propia, puedes detener `MySQL80` para usar MariaDB de XAMPP sin clave, o bien introducir tu contraseña de `root` directamente en `http://localhost/tuna/install.php`.
3. Accede a `http://localhost/tuna/install.php` para verificar que las **31 tablas y 9 vistas** de `tuna` están conectadas (se autoinstalan automáticamente en el primer acceso si no existen) y pulsa **Ir al Portal Web**.
   - **Cuenta Cliente:** `marta.gil@ual.es` / `cliente123`
   - **Cuenta Administrador:** `admin@derechoual.es` / `admin123`
