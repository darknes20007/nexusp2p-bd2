# CONTEXTO DEL PROYECTO — NexusP2P (Base de Datos II)

**Última actualización:** 26 de noviembre de 2026  
**Ubicación del proyecto:** `C:\Users\andre\.gemini\antigravity\scratch\p2p_lending`  
**URL local:** `http://localhost:3080`  
**Base de datos:** MariaDB 13.0 (`localhost:3306`, esquema `p2p_prestamos_bd2`, usuario DataGrip `datagrip`)  
**Pizarra E-R editable en Canva (Notación Chen):** https://www.canva.com/design/DAHcDa_P-N4/jS8-NuLLWPiZ2fpE23anPQ/edit

---

## 1. Estado Actual del Proyecto

El proyecto se encuentra **funcional, integrado en vivo con MariaDB 13.0 y listo para evaluación/defensa**:

* **Base de datos relacional (`p2p_prestamos_bd2`):** 14 tablas normalizadas con las 4 correcciones solicitadas por el profesor, 2 funciones almacenadas, 4 triggers, 2 procedimientos almacenados transaccionales (ACID con `COMMIT`/`ROLLBACK`) y 3 vistas SQL, pobladas con datos de demostración y consultas de evaluación.
* **Backend (`Node.js` + `Express` + `mysql2/promise` + `pdfkit`):** Conectado directamente a MariaDB, sirviendo la API REST, validación de canales bancarios, control de acceso exclusivo para `ADMIN` en reportes globales, operaciones transaccionales de cancelación/retiro y generación de comprobantes/estados de cuenta en PDF.
* **Frontend web (`HTML` + `CSS` + `JavaScript`):** Interfaz bancaria limpia y personal por sesión activa, con rutas visuales de dinero (`Origen ──▶ Destino`), alertas accionables en `Inicio`, guía rápida colapsable, modal de confirmación antes de mover fondos, filtros rápidos y botones de cancelación/retiro antes del desembolso.
* **Documentación y Diagrama E-R:** Diagrama Entidad-Relación en notación de Chen (14 entidades, 17 relaciones, PKs subrayadas y cardinalidades) disponible tanto en PDF vectorial local como en una Pizarra online editable de Canva con textos centrados.

---

## 2. Decisiones de Arquitectura Tomadas

1. **Lógica de negocio centralizada en MariaDB:**
   * **Funciones:** `fn_calcular_valor_prestamo` (tasa según `NIVEL_RIESGO`) y `fn_calcular_reparticion_inversor` (distribución proporcional a cada inversionista).
   * **Triggers:** Creación automática de billetera en `$0.00` al registrar usuario, cálculo automático de `saldo_anterior`/`saldo_posterior` en cada movimiento, bloqueo de auto-inversión y actualización automática del avance de fondeo hasta `FONDEADO_POR_APROBAR`.
   * **Procedimientos ACID:** `sp_aprobar_prestamo` (valida saldos de todos los inversionistas, desembolsa y genera cuotas; si falta saldo ejecuta `ROLLBACK` y retira al inversor) y `sp_pagar_cuota` (crea cabecera `PAGO` + renglones `DETALLE_PAGO` priorizando 1° Mora, 2° Interés, 3° Capital, liquida a inversionistas y cierra en `SALDADO`).
   * **Vistas:** `vw_solicitudes_pendientes`, `vw_historial_movimientos_bancarios` y `vw_reporte_general_plataforma`.

2. **Separación de roles y control de acceso (RBAC):**
   * Solo el rol `ADMIN` (`admin@nexusp2p.com`) puede ver la pestaña **Reportes y Actividad**, consultar `/api/historial-filtrado` y descargar los reportes globales `/api/pdf/resumen`.
   * Cada usuario común opera estrictamente sobre sus propias cuentas, billetera, préstamos e inversiones, y puede descargar su propio **Estado de Cuenta Personal en PDF** (`/api/pdf/mi-estado-cuenta`).

3. **Integridad financiera y prevención de errores de usuario:**
   * **Nivel de riesgo automático en registro:** Las cuentas nuevas inician obligatoriamente en **Nivel B (15%)** desde el servidor, sin permitir que el usuario elija su propia tasa.
   * **Validación por canal bancario:** Campos dinámicos y validación estricta para `Pago Móvil` (banco + celular + cédula), `Zelle` (correo), `Banesco` (20 dígitos iniciando en `0134`), `Binance Pay` y `Wire`.
   * **Confirmación previa:** Todas las operaciones que mueven dinero o liberan reservas requieren confirmación explícita en un modal con resumen de montos, ganancia neta y saldo resultante.
   * **Cancelación y retiro transaccional:** Antes del desembolso, el solicitante puede cancelar su solicitud (`CANCELADO`) y los inversionistas pueden retirar sus reservas (`RETIRADA`) liberando `saldo_comprometido` de forma atómica.

4. **Comunicación clara orientada al usuario final:**
   * Tanto la interfaz web como los PDFs (recibos, expedientes de préstamo, estado de cuenta personal y reporte global) traducen los estados y conceptos a lenguaje bancario natural en español, evitando jerga técnica o identificadores internos de base de datos.

---

## 3. Archivos del Proyecto Creados / Modificados

| Archivo | Rol en el proyecto |
| :--- | :--- |
| `sql/01_schema_and_logic.sql` | Esquema completo de 14 tablas, 2 funciones, 4 triggers, 2 procedimientos transaccionales y 3 vistas para MariaDB. |
| `sql/02_seed_and_evaluation_queries.sql` | Datos iniciales de demostración (usuarios, cuentas, préstamos, inversiones) y consultas SQL de evaluación. |
| `server.js` | Servidor Express conectado a MariaDB, API REST, RBAC de Admin, cancelación/retiro transaccional y generadores PDF (`pdfkit`). |
| `public/index.html` | Estructura de la app web: Login/Registro, Inicio con alertas y guía colapsable, Mi Billetera, Mis Préstamos, Invertir, Reportes (Admin) y modal de confirmación. |
| `public/app.js` | Lógica del cliente: estado de sesión, rutas visuales de dinero, alertas prioritarias, filtros en vivo, modal de confirmación y consumo de API. |
| `public/styles.css` | Sistema visual bancario claro, tarjetas, tablas responsivas, banners de alertas, barra de filtros y modal de confirmación. |
| `generate_chen_er_diagram.js` | Script Node (`pdfkit`) que genera el Diagrama E-R completo en notación de Chen (14 entidades). |
| `DIAGRAMA_ER_CHEN_P2P.pdf` | Lámina vectorial en alta resolución del Diagrama E-R (notación Chen), importada como Pizarra editable en Canva. |
| `DIAGRAMA_ENTIDAD_RELACION_P2P.pdf` | Versión alternativa del Diagrama E-R en formato relacional de tablas. |
| `GUIA_EXPLICATIVA_PROYECTO_BD2.pdf` | Guía de apoyo y chuleta técnica para la defensa del proyecto final. |

---

## 4. Próximos Pasos Pendientes

1. **Ajuste visual menor en la Pizarra de Canva (opcional, ~1 minuto):**
   * Corregir manualmente el espaciado mínimo de importación en los óvalos `porcentaje_participacion` e `id_prestatario` dentro de la Pizarra de Canva.
2. **Preparación para la defensa en clase:**
   * Tener abierto DataGrip conectado a `p2p_prestamos_bd2` (`datagrip` / `123456`) junto con `http://localhost:3080` para demostrar en vivo el flujo completo: registro → recarga → solicitud → fondeo → desembolso (`sp_aprobar_prestamo`) → simulación de mora → pago parcial/completo (`sp_pagar_cuota`) → cierre `SALDADO` → vistas y reportes desde `ADMIN`.
   * Tener presente para preguntas teóricas que las FKs secundarias de trazabilidad (`MOVIMIENTO_BILLETERA` hacia `PRESTAMO`/`PAGO`/`METODO_PAGO_USUARIO` y `PAGO` hacia `USUARIO`/`METODO_PAGO_USUARIO`) están declaradas en el modelo físico SQL aunque se omitieron líneas diagonales en la pizarra para conservar legibilidad.
3. **Endurecimiento futuro (solo si el proyecto pasa de demo académica a producción):**
   * Retirar el selector `Modo Demo` de la barra superior y reemplazar la sesión en `localStorage` por autenticación con tokens JWT o cookies `HttpOnly` validadas en cada endpoint del servidor.
