const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const mysql = require('mysql2/promise');
const PDFDocument = require('pdfkit');

const app = express();
const PORT = process.env.PORT || 3080;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function hashPassword(pw) {
  return crypto.createHash('sha256').update(String(pw || '')).digest('hex');
}

function validarCedulaRif(raw) {
  const limpio = String(raw || '').trim().toUpperCase();
  return /^[VEJGP]-\d{6,10}$/.test(limpio) ? limpio : null;
}

// =====================================================================================
// CONEXIÓN A MARIADB / MYSQL (LOCAL O NUBE: RAILWAY / RENDER / AIVEN)
// Todas las Vistas, Funciones, Triggers y Procedimientos Almacenados corren en la BD.
// =====================================================================================
function buildDbConfig() {
  const urlStr = process.env.DATABASE_URL || process.env.MYSQL_URL || process.env.MYSQL_PUBLIC_URL;
  const base = {
    waitForConnections: true,
    connectionLimit: 10,
    decimalNumbers: true,
    dateStrings: true
  };
  if (urlStr) {
    const u = new URL(urlStr);
    const cfg = {
      ...base,
      host: u.hostname,
      port: Number(u.port || 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.replace(/^\//, '')
    };
    if (process.env.DB_SSL === 'true' || u.searchParams.get('ssl-mode') === 'REQUIRED' || u.searchParams.get('ssl') === 'true') {
      cfg.ssl = { rejectUnauthorized: false };
    }
    return cfg;
  }
  const cfg = {
    ...base,
    host: process.env.MYSQLHOST || process.env.DB_HOST || 'localhost',
    port: Number(process.env.MYSQLPORT || process.env.DB_PORT || 3306),
    user: process.env.MYSQLUSER || process.env.DB_USER || 'datagrip',
    password: process.env.MYSQLPASSWORD || process.env.DB_PASSWORD || '123456',
    database: process.env.MYSQLDATABASE || process.env.DB_NAME || 'p2p_prestamos_bd2'
  };
  if (process.env.DB_SSL === 'true') {
    cfg.ssl = { rejectUnauthorized: false };
  }
  return cfg;
}

const DB_CONFIG = buildDbConfig();
const pool = mysql.createPool(DB_CONFIG);

// Parser ligero de scripts SQL con DELIMITER $$ para auto-inicializar una BD vacía en la nube
function parseSqlStatements(rawSql) {
  const lines = rawSql.replace(/\r\n/g, '\n').split('\n');
  let delimiter = ';';
  let buf = '';
  const stmts = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    const delimMatch = trimmed.match(/^DELIMITER\s+(\S+)$/i);
    if (delimMatch) {
      delimiter = delimMatch[1];
      continue;
    }
    buf += line + '\n';
    if (trimmed.endsWith(delimiter)) {
      const idx = buf.lastIndexOf(delimiter);
      const stmt = buf.slice(0, idx).trim();
      buf = '';
      if (stmt) stmts.push(stmt);
    }
  }
  if (buf.trim()) stmts.push(buf.trim());
  return stmts;
}

async function bootstrapDatabaseIfNeeded() {
  for (let intento = 1; intento <= 5; intento++) {
    try {
      const [tables] = await pool.query("SHOW TABLES LIKE 'USUARIO'");
      if (tables.length > 0) {
        return; // La base de datos ya está poblada
      }
      console.log('Base de datos vacía detectada. Ejecutando esquema y datos iniciales automáticamente...');
      const schemaSql = fs.readFileSync(path.join(__dirname, 'sql', '01_schema_and_logic.sql'), 'utf8');
      const seedRaw = fs.readFileSync(path.join(__dirname, 'sql', '02_seed_and_evaluation_queries.sql'), 'utf8');
      const seedOnly = seedRaw.split('-- 7. CONSULTAS PREESCRITAS')[0];

      const conn = await pool.getConnection();
      try {
        for (const stmt of parseSqlStatements(schemaSql)) {
          if (/^(DROP|CREATE)\s+DATABASE\b/i.test(stmt) || /^USE\s+/i.test(stmt)) continue;
          await conn.query(stmt);
        }
        for (const stmt of parseSqlStatements(seedOnly)) {
          if (/^USE\s+/i.test(stmt)) continue;
          await conn.query(stmt);
        }
        console.log('Base de datos inicializada con las 14 tablas, triggers, procedimientos, vistas y cuentas demo.');
      } finally {
        conn.release();
      }
      return;
    } catch (err) {
      console.warn(`Intento ${intento}/5 de conexión/inicialización BD: ${err.message}`);
      if (intento < 5) await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

// =====================================================================================
// ENDPOINTS DE AUTENTICACIÓN (LOGIN / REGISTRO / CUENTAS DEMO)
// =====================================================================================

app.get('/api/auth/cuentas-demo', async (req, res) => {
  try {
    // Solo expone las 4 cuentas oficiales de demostración cuya clave es '123456' (sin filtrar saldos privados ni usuarios reales)
    const demoHash = hashPassword('123456');
    const [cuentas] = await pool.query(`
      SELECT u.id_usuario, u.nombre_completo, u.email, r.nombre_rol, nr.nombre_nivel
        FROM USUARIO u
        INNER JOIN ROL r ON u.id_rol = r.id_rol
        INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
       WHERE u.id_usuario IN (1, 2, 4, 5)
         AND u.password_hash = ?
       ORDER BY u.id_usuario
    `, [demoHash]);
    res.json({ cuentas });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { identificador, password } = req.body;
    if (!identificador || !password) {
      return res.status(400).json({ error: 'Ingrese su correo o cédula/RIF y contraseña.' });
    }
    const ident = String(identificador).trim();
    const [rows] = await pool.query(`
      SELECT u.id_usuario, u.cedula_rif, u.nombre_completo, u.email, u.password_hash,
             u.id_rol, u.id_riesgo, u.estado_kyc, u.fecha_registro,
             r.nombre_rol, nr.nombre_nivel, nr.tasa_interes_base, nr.tasa_mora_diaria,
             b.id_billetera, b.saldo_disponible, b.moneda
        FROM USUARIO u
        INNER JOIN ROL r ON u.id_rol = r.id_rol
        INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
        INNER JOIN BILLETERA b ON b.id_usuario = u.id_usuario
       WHERE LOWER(u.email) = LOWER(?) OR UPPER(u.cedula_rif) = UPPER(?)
       LIMIT 1
    `, [ident, ident]);

    const row = rows[0];
    if (!row || row.password_hash !== hashPassword(password)) {
      return res.status(401).json({ error: 'Credenciales incorrectas. Verifique su correo/cédula y contraseña.' });
    }

    const { password_hash, ...usuario } = row;
    const token = crypto.randomBytes(24).toString('hex');
    res.json({ ok: true, token, usuario });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { cedulaRif, nombreCompleto, email, password, idRol = 4 } = req.body;
    // Nivel de riesgo inicial asignado automáticamente por la plataforma (Nivel B - Riesgo Moderado)
    const idRiesgoInicial = 2;
    if (!cedulaRif || !nombreCompleto || !email || !password) {
      return res.status(400).json({ error: 'Complete todos los campos obligatorios para registrarse.' });
    }
    const cedulaValida = validarCedulaRif(cedulaRif);
    if (!cedulaValida) {
      return res.status(400).json({
        error: 'Formato de documento inválido. Selecciona el tipo (V, E, J, G o P) e ingresa solo números (6 a 10 dígitos), por ejemplo: V-29100200.'
      });
    }
    if (String(password).length < 4) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 4 caracteres.' });
    }

    if (Number(idRol) === 1) {
      return res.status(403).json({ error: 'No está permitido registrar cuentas de Administrador desde el formulario público.' });
    }

    const [existe] = await pool.query(
      `SELECT id_usuario FROM USUARIO WHERE LOWER(email) = LOWER(?) OR UPPER(cedula_rif) = UPPER(?)`,
      [email.trim(), cedulaValida]
    );
    if (existe.length > 0) {
      return res.status(400).json({ error: 'Ya existe un usuario registrado con ese correo o cédula/RIF.' });
    }

    // Al insertar en USUARIO, el trigger trg_crear_billetera_usuario de MariaDB crea su billetera en $0.00
    const [info] = await pool.query(
      `INSERT INTO USUARIO (cedula_rif, nombre_completo, email, password_hash, id_rol, id_riesgo, estado_kyc)
       VALUES (?, ?, ?, ?, ?, ?, 'VERIFICADO')`,
      [cedulaValida, nombreCompleto.trim(), email.trim().toLowerCase(), hashPassword(password), Number(idRol), idRiesgoInicial]
    );

    const [rows] = await pool.query(`
      SELECT u.id_usuario, u.cedula_rif, u.nombre_completo, u.email,
             u.id_rol, u.id_riesgo, u.estado_kyc, u.fecha_registro,
             r.nombre_rol, nr.nombre_nivel, nr.tasa_interes_base, nr.tasa_mora_diaria,
             b.id_billetera, b.saldo_disponible, b.moneda
        FROM USUARIO u
        INNER JOIN ROL r ON u.id_rol = r.id_rol
        INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
        INNER JOIN BILLETERA b ON b.id_usuario = u.id_usuario
       WHERE u.id_usuario = ?
    `, [info.insertId]);

    const usuario = rows[0];
    const token = crypto.randomBytes(24).toString('hex');
    res.json({
      ok: true,
      token,
      usuario,
      message: `¡Bienvenido/a! Tu cuenta fue creada y tu billetera digital ya está activa en $0.00.`
    });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

// =====================================================================================
// ENDPOINTS REST API CONECTADOS DIRECTO A MARIADB
// =====================================================================================

app.get('/api/estado-general', async (req, res) => {
  try {
    const [usuarios] = await pool.query(`
      SELECT u.id_usuario, u.cedula_rif, u.nombre_completo, u.email, u.id_rol, u.id_riesgo, u.estado_kyc, u.fecha_registro,
             r.nombre_rol, nr.nombre_nivel, nr.tasa_interes_base, nr.tasa_mora_diaria,
             b.id_billetera, b.saldo_disponible, b.moneda,
             COALESCE((
               SELECT ROUND(SUM(inv.monto_invertido), 2)
                 FROM INVERSION_FONDEO inv
                WHERE inv.id_inversionista = u.id_usuario
                  AND inv.estado_inversion = 'COMPROMETIDA'
             ), 0.00) AS saldo_comprometido_calc
        FROM USUARIO u
        INNER JOIN ROL r ON u.id_rol = r.id_rol
        INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
        INNER JOIN BILLETERA b ON b.id_usuario = u.id_usuario
       ORDER BY u.id_usuario
    `);

    const [roles] = await pool.query('SELECT * FROM ROL ORDER BY id_rol');
    const [nivelesRiesgo] = await pool.query('SELECT * FROM NIVEL_RIESGO ORDER BY id_riesgo');
    const [metodosPlataforma] = await pool.query('SELECT * FROM METODO_PAGO_PLATAFORMA ORDER BY id_metodo_plataforma');
    const [metodosUsuario] = await pool.query(`
      SELECT mpu.*, u.nombre_completo AS usuario,
             mpp.nombre_metodo, mpp.tipo_canal, mpp.moneda, mpp.proveedor_procesador,
             mpp.tasa_cambio_usd, mpp.comision_pasarela_pct
        FROM METODO_PAGO_USUARIO mpu
        INNER JOIN USUARIO u ON mpu.id_usuario = u.id_usuario
        INNER JOIN METODO_PAGO_PLATAFORMA mpp ON mpu.id_metodo_plataforma = mpp.id_metodo_plataforma
       WHERE mpu.activo = 1
       ORDER BY mpu.id_metodo_usuario DESC
    `);

    const [prestamos] = await pool.query(`
      SELECT p.*, u.nombre_completo AS nombre_prestatario, u.cedula_rif, nr.nombre_nivel, nr.tasa_mora_diaria
        FROM PRESTAMO p
        INNER JOIN USUARIO u ON p.id_prestatario = u.id_usuario
        INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
       ORDER BY p.id_prestamo DESC
    `);

    const [inversiones] = await pool.query(`
      SELECT i.*, u.nombre_completo AS nombre_inversionista, u.cedula_rif,
             p.proposito, p.monto_solicitado, p.estado_prestamo, b.saldo_disponible AS saldo_actual_inversor
        FROM INVERSION_FONDEO i
        INNER JOIN USUARIO u ON i.id_inversionista = u.id_usuario
        INNER JOIN PRESTAMO p ON i.id_prestamo = p.id_prestamo
        INNER JOIN BILLETERA b ON b.id_usuario = i.id_inversionista
       ORDER BY i.id_inversion DESC
    `);

    const [cuotas] = await pool.query(`
      SELECT c.*, p.proposito, u.nombre_completo AS nombre_prestatario,
             COALESCE((
               SELECT ROUND(SUM(mp.monto_mora_generada - mp.monto_mora_pagada), 2)
                 FROM MORA_PENALIZACION mp
                WHERE mp.id_cuota = c.id_cuota AND mp.estado_mora IN ('PENDIENTE', 'PARCIAL')
             ), 0.00) AS mora_pendiente,
             COALESCE((
               SELECT ROUND(SUM(mp.monto_mora_generada), 2)
                 FROM MORA_PENALIZACION mp
                WHERE mp.id_cuota = c.id_cuota
             ), 0.00) AS mora_total_generada
        FROM CUOTA c
        INNER JOIN PRESTAMO p ON c.id_prestamo = p.id_prestamo
        INNER JOIN USUARIO u ON p.id_prestatario = u.id_usuario
       ORDER BY c.id_prestamo, c.num_cuota
    `);

    const [moras] = await pool.query(`
      SELECT mp.*, c.id_prestamo, c.num_cuota, u.nombre_completo AS prestatario
        FROM MORA_PENALIZACION mp
        INNER JOIN CUOTA c ON mp.id_cuota = c.id_cuota
        INNER JOIN PRESTAMO p ON c.id_prestamo = p.id_prestamo
        INNER JOIN USUARIO u ON p.id_prestatario = u.id_usuario
       ORDER BY mp.id_mora DESC
    `);

    const [pagos] = await pool.query(`
      SELECT pg.*, u.nombre_completo AS pagador, p.proposito,
             COALESCE(mpp.nombre_metodo, 'Billetera Digital P2P') AS nombre_metodo
        FROM PAGO pg
        INNER JOIN USUARIO u ON pg.id_usuario_pagador = u.id_usuario
        INNER JOIN PRESTAMO p ON pg.id_prestamo = p.id_prestamo
        LEFT JOIN METODO_PAGO_USUARIO mpu ON pg.id_metodo_usuario = mpu.id_metodo_usuario
        LEFT JOIN METODO_PAGO_PLATAFORMA mpp ON mpu.id_metodo_plataforma = mpp.id_metodo_plataforma
       ORDER BY pg.id_pago DESC
    `);

    const [detallesPago] = await pool.query(`
      SELECT dp.*, c.num_cuota
        FROM DETALLE_PAGO dp
        INNER JOIN CUOTA c ON dp.id_cuota = c.id_cuota
       ORDER BY dp.id_pago DESC, dp.nro_renglon ASC
    `);

    const [liquidaciones] = await pool.query(`
      SELECT li.*, i.id_prestamo, i.porcentaje_participacion, u.nombre_completo AS nombre_inversionista,
             pg.referencia_tx, pg.fecha_pago
        FROM LIQUIDACION_INVERSOR li
        INNER JOIN INVERSION_FONDEO i ON li.id_inversion = i.id_inversion
        INNER JOIN USUARIO u ON i.id_inversionista = u.id_usuario
        INNER JOIN PAGO pg ON li.id_pago = pg.id_pago
       ORDER BY li.id_liquidacion DESC
    `);

    // Las 3 Vistas Evaluadas en MariaDB
    const [vistaSolicitudesPendientes] = await pool.query('SELECT * FROM vw_solicitudes_pendientes ORDER BY id_prestamo DESC');
    const [vistaHistorialMovimientos] = await pool.query('SELECT * FROM vw_historial_movimientos_bancarios ORDER BY id_movimiento DESC');
    const [vistaReporteGeneral] = await pool.query('SELECT * FROM vw_reporte_general_plataforma ORDER BY id_prestamo DESC');

    res.json({
      usuarios,
      roles,
      nivelesRiesgo,
      metodosPlataforma,
      metodosUsuario,
      prestamos,
      inversiones,
      cuotas,
      moras,
      pagos,
      detallesPago,
      liquidaciones,
      vistas: {
        vw_solicitudes_pendientes: vistaSolicitudesPendientes,
        vw_historial_movimientos_bancarios: vistaHistorialMovimientos,
        vw_reporte_general_plataforma: vistaReporteGeneral
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.sqlMessage || err.message });
  }
});

// 1. Cargar saldo o retirar en Billetera (el trigger trg_actualizar_billetera_por_movimiento en MariaDB calcula saldos y actualiza BILLETERA)
app.post('/api/billetera/recargar', async (req, res) => {
  try {
    const { idUsuario, monto, idMetodoUsuario, tipoOperacion = 'CREDITO', referencia, descripcion } = req.body;
    const [bRows] = await pool.query('SELECT * FROM BILLETERA WHERE id_usuario = ?', [idUsuario]);
    const billetera = bRows[0];
    if (!billetera) return res.status(404).json({ error: 'Billetera del usuario no encontrada.' });

    const montoNum = Number(monto);
    if (!montoNum || montoNum <= 0) return res.status(400).json({ error: 'El monto debe ser mayor a $0.00.' });

    if (!idMetodoUsuario) {
      return res.status(400).json({ error: 'Debes seleccionar una cuenta bancaria/digital tuya para indicar de dónde sale o a dónde va el dinero.' });
    }

    const [mRows] = await pool.query(`
      SELECT mpu.id_usuario, mpu.identificador_ct, mpp.nombre_metodo, mpp.moneda, mpp.tasa_cambio_usd
        FROM METODO_PAGO_USUARIO mpu
        INNER JOIN METODO_PAGO_PLATAFORMA mpp ON mpu.id_metodo_plataforma = mpp.id_metodo_plataforma
       WHERE mpu.id_metodo_usuario = ?
    `, [idMetodoUsuario]);
    const metodo = mRows[0];
    if (!metodo || Number(metodo.id_usuario) !== Number(idUsuario)) {
      return res.status(400).json({ error: 'La cuenta seleccionada no pertenece al usuario activo.' });
    }

    const tipoMov = tipoOperacion === 'DEBITO' ? 'DEBITO' : 'CREDITO';
    const cat = tipoMov === 'DEBITO' ? 'RETIRO_SALDO' : 'RECARGA_SALDO';
    const ref = referencia || `WAL-${Date.now().toString().slice(-6)}`;
    const equivTexto = metodo.moneda !== 'USD'
      ? ` (Equiv. ${(montoNum * Number(metodo.tasa_cambio_usd)).toFixed(2)} ${metodo.moneda} a tasa ${Number(metodo.tasa_cambio_usd).toFixed(2)})`
      : '';
    const descDefault = tipoMov === 'DEBITO'
      ? `Retiro desde Billetera hacia ${metodo.nombre_metodo} [${metodo.identificador_ct}]${equivTexto}`
      : `Recarga hacia Billetera desde ${metodo.nombre_metodo} [${metodo.identificador_ct}]${equivTexto}`;
    const desc = descripcion && descripcion.trim() ? descripcion.trim() : descDefault;

    const [info] = await pool.query(`
      INSERT INTO MOVIMIENTO_BILLETERA (
        id_billetera, tipo_movimiento, categoria, monto, saldo_anterior, saldo_posterior,
        id_metodo_usuario, referencia_movimiento, descripcion
      ) VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?)
    `, [billetera.id_billetera, tipoMov, cat, montoNum, Number(idMetodoUsuario), ref, desc]);

    res.json({
      ok: true,
      idMovimiento: info.insertId,
      message: tipoMov === 'CREDITO'
        ? `+$${montoNum.toFixed(2)} USD acreditados en tu billetera desde tu cuenta ${metodo.nombre_metodo}.`
        : `-$${montoNum.toFixed(2)} USD retirados de tu billetera hacia tu cuenta ${metodo.nombre_metodo}.`
    });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

// 2. Registrar método de pago del usuario basado obligatoriamente en METODO_PAGO_PLATAFORMA y validando formato según canal
app.post('/api/metodos-usuario', async (req, res) => {
  try {
    const { idUsuario, idMetodoPlataforma, identificadorCt, titularCuenta } = req.body;
    const [mpRows] = await pool.query('SELECT * FROM METODO_PAGO_PLATAFORMA WHERE id_metodo_plataforma = ? AND activo = 1', [idMetodoPlataforma]);
    const mp = mpRows[0];
    if (!mp) {
      return res.status(400).json({
        error: 'Método rechazado: El usuario solo puede registrar métodos de pago soportados y activos en la plataforma.'
      });
    }

    const idLimpio = String(identificadorCt || '').trim();
    if (!idLimpio) {
      return res.status(400).json({ error: 'Completa los datos requeridos del método de pago.' });
    }

    // Validación estricta según el tipo de método oficial de la plataforma
    if (mp.tipo_canal === 'PAGO_MOVIL') {
      if (idLimpio.includes('@') || !/04(12|14|24|16|26)/.test(idLimpio)) {
        return res.status(400).json({
          error: 'Para Pago Móvil debes ingresar un teléfono celular válido (0412, 0414, 0424, 0416 o 0426) y tu cédula/RIF, no un correo electrónico.'
        });
      }
      if (!/\b[VEJGP]-\d{6,10}\b/i.test(idLimpio)) {
        return res.status(400).json({
          error: 'Para Pago Móvil debes ingresar un documento válido (V, E, J, G o P seguido de 6 a 10 dígitos numéricos).'
        });
      }
    } else if (mp.nombre_metodo.toLowerCase().includes('zelle')) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(idLimpio)) {
        return res.status(400).json({
          error: 'Para Zelle debes ingresar un correo electrónico válido (ejemplo: usuario@gmail.com).'
        });
      }
    } else if (mp.nombre_metodo.toLowerCase().includes('banesco')) {
      const soloDigitos = idLimpio.replace(/\D/g, '');
      if (soloDigitos.length !== 20 || !soloDigitos.startsWith('0134')) {
        return res.status(400).json({
          error: 'La cuenta bancaria Banesco debe tener exactamente 20 dígitos numéricos y comenzar en 0134.'
        });
      }
    } else if (mp.nombre_metodo.toLowerCase().includes('wire')) {
      if (idLimpio.includes('@') || idLimpio.length < 8) {
        return res.status(400).json({
          error: 'Para Wire Internacional ingresa el código SWIFT/ABA y tu número de cuenta bancaria.'
        });
      }
    }

    const [info] = await pool.query(`
      INSERT INTO METODO_PAGO_USUARIO (id_usuario, id_metodo_plataforma, identificador_ct, titular_cuenta, es_predeterminado)
      VALUES (?, ?, ?, ?, 0)
    `, [idUsuario, idMetodoPlataforma, idLimpio, titularCuenta]);

    res.json({ ok: true, idMetodoUsuario: info.insertId, message: `Cuenta de ${mp.nombre_metodo} (${mp.moneda}) guardada correctamente.` });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

app.delete('/api/metodos-usuario/:id', async (req, res) => {
  try {
    const idMetodo = Number(req.params.id);
    await pool.query('UPDATE METODO_PAGO_USUARIO SET activo = 0 WHERE id_metodo_usuario = ?', [idMetodo]);
    res.json({ ok: true, message: 'Cuenta desvinculada de tu perfil.' });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

// 3. Crear solicitud de préstamo (ejecutando la función almacenada fn_calcular_valor_prestamo en MariaDB)
app.post('/api/prestamos', async (req, res) => {
  try {
    const { idPrestatario, proposito, montoSolicitado, plazoCuotas, comisionPorcentaje = 5.0 } = req.body;
    const monto = Number(montoSolicitado);
    const plazo = Number(plazoCuotas);
    if (!idPrestatario || !proposito || monto <= 0 || plazo <= 0) {
      return res.status(400).json({ error: 'Complete todos los campos de la solicitud con valores válidos.' });
    }

    const [calcRows] = await pool.query(`
      SELECT nr.tasa_interes_base,
             fn_calcular_valor_prestamo(?, ?, ?) AS valor_total
        FROM USUARIO u
        INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
       WHERE u.id_usuario = ?
    `, [monto, idPrestatario, plazo, idPrestatario]);

    const calc = calcRows[0];
    if (!calc) return res.status(404).json({ error: 'Usuario solicitante no encontrado.' });

    const valorTotal = Number(calc.valor_total);
    const intereses = Math.round((valorTotal - monto) * 100) / 100;

    const [info] = await pool.query(`
      INSERT INTO PRESTAMO (
        id_prestatario, proposito, monto_solicitado, monto_fondeado,
        tasa_aplicada, comision_porcentaje, plazo_cuotas,
        monto_total_intereses, monto_total_prestamo, saldo_pendiente_prestamo, estado_prestamo
      ) VALUES (?, ?, ?, 0.00, ?, ?, ?, ?, ?, ?, 'PENDIENTE_FONDEO')
    `, [idPrestatario, proposito, monto, calc.tasa_interes_base, Number(comisionPorcentaje), plazo, intereses, valorTotal, valorTotal]);

    res.json({
      ok: true,
      idPrestamo: info.insertId,
      message: `¡Tu solicitud por $${monto.toFixed(2)} fue publicada! Total a devolver con intereses (${calc.tasa_interes_base}%): $${valorTotal.toFixed(2)}.`
    });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

// 4. Cargar inversionista a una solicitud
app.post('/api/inversiones', async (req, res) => {
  try {
    const { idPrestamo, idInversionista, montoInvertido } = req.body;
    const monto = Math.round(Number(montoInvertido) * 100) / 100;

    const [pRows] = await pool.query(`
      SELECT p.id_prestatario, p.proposito, u.nombre_completo
        FROM PRESTAMO p
        INNER JOIN USUARIO u ON p.id_prestatario = u.id_usuario
       WHERE p.id_prestamo = ?
    `, [idPrestamo]);
    if (pRows[0] && Number(pRows[0].id_prestatario) === Number(idInversionista)) {
      return res.status(400).json({
        error: 'No puedes invertir tu dinero en tu propia solicitud de préstamo.'
      });
    }

    const [bRows] = await pool.query('SELECT saldo_disponible FROM BILLETERA WHERE id_usuario = ?', [idInversionista]);
    const billeteraInv = bRows[0];
    if (!billeteraInv || Number(billeteraInv.saldo_disponible) < monto) {
      return res.status(400).json({
        error: `No tienes suficiente saldo disponible ($${billeteraInv ? Number(billeteraInv.saldo_disponible).toFixed(2) : '0.00'}) para aportar $${monto.toFixed(2)}.`
      });
    }

    const [info] = await pool.query(`
      INSERT INTO INVERSION_FONDEO (id_prestamo, id_inversionista, monto_invertido, porcentaje_participacion)
      VALUES (?, ?, ?, 0)
    `, [idPrestamo, idInversionista, monto]);

    const nombreSol = pRows[0] ? String(pRows[0].nombre_completo).split(' (')[0] : 'el solicitante';
    res.json({
      ok: true,
      idInversion: info.insertId,
      message: `¡Listo! Aportaste $${monto.toFixed(2)} USD para financiar la solicitud de ${nombreSol}.`
    });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

// 5. Aprobar préstamo y entregar fondos
app.post('/api/prestamos/:id/aprobar', async (req, res) => {
  try {
    const idPrestamo = Number(req.params.id);
    const [pRows] = await pool.query(`
      SELECT p.monto_solicitado, p.proposito, u.nombre_completo
        FROM PRESTAMO p
        INNER JOIN USUARIO u ON p.id_prestatario = u.id_usuario
       WHERE p.id_prestamo = ?
    `, [idPrestamo]);
    await pool.query('CALL sp_aprobar_prestamo(?)', [idPrestamo]);
    const sol = pRows[0] ? String(pRows[0].nombre_completo).split(' (')[0] : 'el solicitante';
    const montoTxt = pRows[0] ? `$${Number(pRows[0].monto_solicitado).toFixed(2)} USD` : 'los fondos';
    res.json({
      ok: true,
      message: `¡Préstamo desembolsado! Se transfirieron ${montoTxt} desde los inversionistas hacia la billetera de ${sol} y se activaron las cuotas.`
    });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

// 5B. Cancelar una solicitud de préstamo antes del desembolso (libera saldos comprometidos)
app.post('/api/prestamos/:id/cancelar', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const idPrestamo = Number(req.params.id);
    const idUsuario = Number(req.body.idUsuario || 0);
    await conn.beginTransaction();

    const [pRows] = await conn.query('SELECT * FROM PRESTAMO WHERE id_prestamo = ? FOR UPDATE', [idPrestamo]);
    const prestamo = pRows[0];
    if (!prestamo) {
      await conn.rollback();
      return res.status(404).json({ error: 'Solicitud de préstamo no encontrada.' });
    }
    const esAdmin = await verificarEsAdmin(idUsuario);
    if (!esAdmin && Number(prestamo.id_prestatario) !== idUsuario) {
      await conn.rollback();
      return res.status(403).json({ error: 'Solo el titular de la solicitud puede cancelarla.' });
    }
    if (!['PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR'].includes(prestamo.estado_prestamo)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Solo se pueden cancelar solicitudes que aún no han sido desembolsadas.' });
    }

    const [invs] = await conn.query(
      `SELECT id_inversion, id_inversionista, monto_invertido
         FROM INVERSION_FONDEO
        WHERE id_prestamo = ? AND estado_inversion = 'COMPROMETIDA' FOR UPDATE`,
      [idPrestamo]
    );

    for (const inv of invs) {
      await conn.query(
        `UPDATE BILLETERA
            SET saldo_comprometido = GREATEST(0.00, saldo_comprometido - ?)
          WHERE id_usuario = ?`,
        [Number(inv.monto_invertido), inv.id_inversionista]
      );
      await conn.query(
        `UPDATE INVERSION_FONDEO SET estado_inversion = 'RETIRADA' WHERE id_inversion = ?`,
        [inv.id_inversion]
      );
    }

    await conn.query(
      `UPDATE PRESTAMO
          SET estado_prestamo = 'CANCELADO',
              monto_fondeado = 0.00,
              saldo_pendiente_prestamo = 0.00
        WHERE id_prestamo = ?`,
      [idPrestamo]
    );

    await conn.commit();
    res.json({
      ok: true,
      message: `Tu solicitud para «${prestamo.proposito}» fue cancelada${invs.length > 0 ? ` y se liberaron las reservas de ${invs.length} inversionista(s)` : ''}.`
    });
  } catch (err) {
    await conn.rollback();
    res.status(400).json({ error: err.sqlMessage || err.message });
  } finally {
    conn.release();
  }
});

// 5C. Retirar una inversión comprometida antes del desembolso del préstamo
app.post('/api/inversiones/:id/retirar', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const idInversion = Number(req.params.id);
    const idUsuario = Number(req.body.idUsuario || 0);
    await conn.beginTransaction();

    const [rows] = await conn.query(`
      SELECT i.*, p.estado_prestamo, p.proposito
        FROM INVERSION_FONDEO i
        INNER JOIN PRESTAMO p ON i.id_prestamo = p.id_prestamo
       WHERE i.id_inversion = ? FOR UPDATE
    `, [idInversion]);
    const inv = rows[0];
    if (!inv) {
      await conn.rollback();
      return res.status(404).json({ error: 'Inversión no encontrada.' });
    }
    const esAdmin = await verificarEsAdmin(idUsuario);
    if (!esAdmin && Number(inv.id_inversionista) !== idUsuario) {
      await conn.rollback();
      return res.status(403).json({ error: 'Solo el titular de la inversión puede retirarla.' });
    }
    if (inv.estado_inversion !== 'COMPROMETIDA' || !['PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR'].includes(inv.estado_prestamo)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Solo puedes retirar reservas antes de que el préstamo sea desembolsado.' });
    }

    await conn.query(`UPDATE INVERSION_FONDEO SET estado_inversion = 'RETIRADA' WHERE id_inversion = ?`, [idInversion]);
    await conn.query(
      `UPDATE BILLETERA
          SET saldo_comprometido = GREATEST(0.00, saldo_comprometido - ?)
        WHERE id_usuario = ?`,
      [Number(inv.monto_invertido), inv.id_inversionista]
    );

    const [sumRows] = await conn.query(
      `SELECT COALESCE(SUM(monto_invertido), 0.00) AS total_fondeado
         FROM INVERSION_FONDEO
        WHERE id_prestamo = ? AND estado_inversion = 'COMPROMETIDA'`,
      [inv.id_prestamo]
    );
    const nuevoFondeado = Number(sumRows[0].total_fondeado || 0);
    await conn.query(
      `UPDATE PRESTAMO
          SET monto_fondeado = ?,
              estado_prestamo = 'PENDIENTE_FONDEO'
        WHERE id_prestamo = ?`,
      [nuevoFondeado, inv.id_prestamo]
    );

    await conn.commit();
    res.json({
      ok: true,
      message: `Reserva de $${Number(inv.monto_invertido).toFixed(2)} USD liberada de la solicitud «${inv.proposito}». Tu saldo queda disponible.`
    });
  } catch (err) {
    await conn.rollback();
    res.status(400).json({ error: err.sqlMessage || err.message });
  } finally {
    conn.release();
  }
});

// 6. Generar Mora / Penalización sobre una cuota (acumula si ya hay una mora pendiente en la misma cuota)
app.post('/api/cuotas/:id/mora', async (req, res) => {
  try {
    const idCuota = Number(req.params.id);
    const { diasAtraso = 5, motivo } = req.body;
    const [cRows] = await pool.query(`
      SELECT c.*, nr.tasa_mora_diaria
        FROM CUOTA c
        INNER JOIN PRESTAMO p ON c.id_prestamo = p.id_prestamo
        INNER JOIN USUARIO u ON p.id_prestatario = u.id_usuario
        INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
       WHERE c.id_cuota = ?
    `, [idCuota]);

    const cuota = cRows[0];
    if (!cuota) return res.status(404).json({ error: 'Cuota no encontrada.' });
    if (cuota.estado_cuota === 'PAGADA') return res.status(400).json({ error: 'No se puede aplicar mora a una cuota ya pagada.' });

    const dias = Number(diasAtraso);
    const tasaDiaria = Number(cuota.tasa_mora_diaria);
    const deudaBase = Number(cuota.monto_total_cuota) - Number(cuota.monto_abonado_cuota);
    const montoMoraExtra = Math.max(1.0, Math.round(deudaBase * (tasaDiaria / 100.0) * dias * 100) / 100);

    const [existente] = await pool.query(`
      SELECT * FROM MORA_PENALIZACION
       WHERE id_cuota = ? AND estado_mora IN ('PENDIENTE', 'PARCIAL')
       ORDER BY id_mora DESC LIMIT 1
    `, [idCuota]);

    let idMoraFinal;
    if (existente[0]) {
      const mAct = existente[0];
      const nuevosDias = Number(mAct.dias_atraso) + dias;
      const nuevoTotalMora = Math.round((Number(mAct.monto_mora_generada) + montoMoraExtra) * 100) / 100;
      await pool.query(`
        UPDATE MORA_PENALIZACION
           SET dias_atraso = ?,
               monto_mora_generada = ?,
               motivo_penalizacion = ?
         WHERE id_mora = ?
      `, [nuevosDias, nuevoTotalMora, `Recargo acumulado por ${nuevosDias} días de atraso en la Cuota ${cuota.num_cuota}`, mAct.id_mora]);
      idMoraFinal = mAct.id_mora;
    } else {
      const [info] = await pool.query(`
        INSERT INTO MORA_PENALIZACION (
          id_cuota, dias_atraso, tasa_mora_diaria_aplicada,
          monto_mora_generada, monto_mora_pagada, estado_mora, motivo_penalizacion
        ) VALUES (?, ?, ?, ?, 0.00, 'PENDIENTE', ?)
      `, [
        idCuota,
        dias,
        tasaDiaria,
        montoMoraExtra,
        motivo || `Recargo por ${dias} días de atraso en la Cuota ${cuota.num_cuota}`
      ]);
      idMoraFinal = info.insertId;
    }

    await pool.query(`UPDATE CUOTA SET estado_cuota = 'VENCIDA' WHERE id_cuota = ? AND estado_cuota IN ('PENDIENTE', 'PARCIAL')`, [idCuota]);
    await pool.query(`UPDATE PRESTAMO SET estado_prestamo = 'EN_MORA' WHERE id_prestamo = ? AND estado_prestamo = 'APROBADO'`, [cuota.id_prestamo]);

    res.json({
      ok: true,
      idMora: idMoraFinal,
      message: `Se aplicó un recargo por atraso de $${montoMoraExtra.toFixed(2)} sobre tu Cuota ${cuota.num_cuota}. Al pagarlo, tu préstamo volverá a estar al día.`
    });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

// 7. Pagar cuota ejecutando directamente CALL sp_pagar_cuota(?, ?, ?, ?) en MariaDB
app.post('/api/cuotas/:id/pagar', async (req, res) => {
  try {
    const idCuota = Number(req.params.id);
    const { montoAbono, idMetodoUsuario, referenciaTx } = req.body;

    if (idMetodoUsuario) {
      const [checkRows] = await pool.query(`
        SELECT p.id_prestatario, mpu.id_usuario
          FROM CUOTA c
          INNER JOIN PRESTAMO p ON c.id_prestamo = p.id_prestamo
          INNER JOIN METODO_PAGO_USUARIO mpu ON mpu.id_metodo_usuario = ?
         WHERE c.id_cuota = ?
      `, [Number(idMetodoUsuario), idCuota]);
      if (!checkRows[0] || Number(checkRows[0].id_prestatario) !== Number(checkRows[0].id_usuario)) {
        return res.status(400).json({ error: 'El método de pago seleccionado no pertenece al titular del préstamo.' });
      }
    }

    const refFinal = referenciaTx || `OP-${Date.now().toString().slice(-6)}`;
    await pool.query('CALL sp_pagar_cuota(?, ?, ?, ?)', [
      idCuota,
      Number(montoAbono),
      idMetodoUsuario ? Number(idMetodoUsuario) : null,
      refFinal
    ]);

    res.json({
      ok: true,
      message: `Pago ($${Number(montoAbono).toFixed(2)} USD) descontado de tu billetera y repartido proporcionalmente a las billeteras de tus inversionistas.`
    });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

async function verificarEsAdmin(uid) {
  if (!uid) return false;
  const [rows] = await pool.query(`
    SELECT r.nombre_rol
      FROM USUARIO u
      INNER JOIN ROL r ON u.id_rol = r.id_rol
     WHERE u.id_usuario = ?
     LIMIT 1
  `, [Number(uid)]);
  return rows[0] && rows[0].nombre_rol === 'ADMIN';
}

// 8. Historial filtrado con cláusulas WHERE en MariaDB (Exclusivo para ADMIN)
app.get('/api/historial-filtrado', async (req, res) => {
  try {
    const { uid = '', minMonto = 0, fechaDesde = '', fechaHasta = '', idUsuario = '', estado = '' } = req.query;
    if (!(await verificarEsAdmin(uid))) {
      return res.status(403).json({ error: 'Acceso restringido: Solo el usuario Administrador puede ver reportes y actividad global.' });
    }
    const minM = Number(minMonto) || 0;

    let sqlPrestamos = `SELECT * FROM vw_reporte_general_plataforma WHERE monto_solicitado >= ?`;
    const paramsP = [minM];
    if (idUsuario) { sqlPrestamos += ` AND id_prestatario = ?`; paramsP.push(Number(idUsuario)); }
    if (estado) { sqlPrestamos += ` AND estado_prestamo = ?`; paramsP.push(estado); }
    if (fechaDesde) { sqlPrestamos += ` AND DATE(fecha_solicitud) >= ?`; paramsP.push(fechaDesde); }
    if (fechaHasta) { sqlPrestamos += ` AND DATE(fecha_solicitud) <= ?`; paramsP.push(fechaHasta); }
    sqlPrestamos += ` ORDER BY id_prestamo DESC`;

    let sqlInversiones = `
      SELECT i.*, u.nombre_completo AS nombre_inversionista, p.proposito, p.estado_prestamo
        FROM INVERSION_FONDEO i
        INNER JOIN USUARIO u ON i.id_inversionista = u.id_usuario
        INNER JOIN PRESTAMO p ON i.id_prestamo = p.id_prestamo
       WHERE i.monto_invertido >= ?
    `;
    const paramsI = [minM];
    if (idUsuario) { sqlInversiones += ` AND i.id_inversionista = ?`; paramsI.push(Number(idUsuario)); }
    if (estado) { sqlInversiones += ` AND i.estado_inversion = ?`; paramsI.push(estado); }
    if (fechaDesde) { sqlInversiones += ` AND DATE(i.fecha_inversion) >= ?`; paramsI.push(fechaDesde); }
    if (fechaHasta) { sqlInversiones += ` AND DATE(i.fecha_inversion) <= ?`; paramsI.push(fechaHasta); }
    sqlInversiones += ` ORDER BY i.id_inversion DESC`;

    let sqlMovimientos = `SELECT * FROM vw_historial_movimientos_bancarios WHERE monto >= ?`;
    const paramsM = [minM];
    if (idUsuario) { sqlMovimientos += ` AND id_usuario = ?`; paramsM.push(Number(idUsuario)); }
    if (fechaDesde) { sqlMovimientos += ` AND DATE(fecha_movimiento) >= ?`; paramsM.push(fechaDesde); }
    if (fechaHasta) { sqlMovimientos += ` AND DATE(fecha_movimiento) <= ?`; paramsM.push(fechaHasta); }
    sqlMovimientos += ` ORDER BY id_movimiento DESC`;

    let sqlPagosRealizados = `
      SELECT pg.*, u.nombre_completo AS pagador, p.proposito
        FROM PAGO pg
        INNER JOIN USUARIO u ON pg.id_usuario_pagador = u.id_usuario
        INNER JOIN PRESTAMO p ON pg.id_prestamo = p.id_prestamo
       WHERE pg.monto_total_pagado >= ?
    `;
    const paramsPR = [minM];
    if (idUsuario) { sqlPagosRealizados += ` AND pg.id_usuario_pagador = ?`; paramsPR.push(Number(idUsuario)); }
    if (fechaDesde) { sqlPagosRealizados += ` AND DATE(pg.fecha_pago) >= ?`; paramsPR.push(fechaDesde); }
    if (fechaHasta) { sqlPagosRealizados += ` AND DATE(pg.fecha_pago) <= ?`; paramsPR.push(fechaHasta); }
    sqlPagosRealizados += ` ORDER BY pg.id_pago DESC`;

    let sqlPagosRecibidos = `
      SELECT li.*, i.id_prestamo, i.id_inversionista, i.porcentaje_participacion,
             u.nombre_completo AS inversionista, pg.referencia_tx, p.proposito
        FROM LIQUIDACION_INVERSOR li
        INNER JOIN INVERSION_FONDEO i ON li.id_inversion = i.id_inversion
        INNER JOIN USUARIO u ON i.id_inversionista = u.id_usuario
        INNER JOIN PAGO pg ON li.id_pago = pg.id_pago
        INNER JOIN PRESTAMO p ON i.id_prestamo = p.id_prestamo
       WHERE li.monto_neto_acreditado >= ?
    `;
    const paramsRec = [minM];
    if (idUsuario) { sqlPagosRecibidos += ` AND i.id_inversionista = ?`; paramsRec.push(Number(idUsuario)); }
    if (fechaDesde) { sqlPagosRecibidos += ` AND DATE(li.fecha_liquidacion) >= ?`; paramsRec.push(fechaDesde); }
    if (fechaHasta) { sqlPagosRecibidos += ` AND DATE(li.fecha_liquidacion) <= ?`; paramsRec.push(fechaHasta); }
    sqlPagosRecibidos += ` ORDER BY li.id_liquidacion DESC`;

    const [prestamos] = await pool.query(sqlPrestamos, paramsP);
    const [inversiones] = await pool.query(sqlInversiones, paramsI);
    const [movimientos] = await pool.query(sqlMovimientos, paramsM);
    const [pagosRealizados] = await pool.query(sqlPagosRealizados, paramsPR);
    const [pagosRecibidos] = await pool.query(sqlPagosRecibidos, paramsRec);

    res.json({ prestamos, inversiones, movimientos, pagosRealizados, pagosRecibidos });
  } catch (err) {
    res.status(400).json({ error: err.sqlMessage || err.message });
  }
});

// =====================================================================================
// 9. GENERACIÓN DE REPORTES PDF CON LENGUAJE BANCARIO CLARO (CERO JERGA DE BASE DE DATOS)
// =====================================================================================

function cleanPersonName(name) {
  return String(name || '').split(' (')[0];
}

function fmtPdfMoney(val) {
  return '$' + Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' USD';
}

function fmtPdfDate(raw) {
  if (!raw) return '—';
  const s = String(raw).replace('T', ' ').replace('.000Z', '');
  const parts = s.split(' ');
  const d = parts[0].split('-');
  if (d.length !== 3) return s;
  return parts[1] ? `${d[2]}/${d[1]}/${d[0]} ${parts[1].slice(0, 5)}` : `${d[2]}/${d[1]}/${d[0]}`;
}

function humanEstadoPdf(est) {
  const m = {
    PENDIENTE_FONDEO: 'Recaudando fondos de inversionistas',
    FONDEADO_POR_APROBAR: '100% financiado (Listo para desembolsar)',
    APROBADO: 'Al día (En curso de pagos)',
    EN_MORA: 'Con atraso pendiente',
    SALDADO: 'Totalmente pagado (Saldado)',
    COMPROMETIDA: 'Monto reservado',
    ACTIVA: 'Activa generando rendimientos',
    SALDADA: 'Finalizada (100% recuperada)',
    RETIRADA: 'Cancelada por saldo insuficiente',
    PENDIENTE: 'Por vencer',
    PARCIAL: 'Con abono parcial',
    PAGADA: 'Pagada',
    VENCIDA: 'Vencida con recargo por atraso',
    PAGO_COMPLETO: 'Pago de cuota completa',
    ABONO_PARCIAL: 'Abono parcial',
    VERIFICADO: 'Verificado'
  };
  return m[est] || est;
}

function humanRolPdf(rol) {
  const m = {
    ADMIN: 'Administrador',
    MIXTO: 'Solicitante e Inversionista',
    PRESTATARIO: 'Solicitante de préstamos',
    INVERSIONISTA: 'Inversionista'
  };
  return m[rol] || rol;
}

function humanCategoriaPdf(cat) {
  const m = {
    RECARGA_SALDO: 'Recarga de saldo desde cuenta bancaria',
    RETIRO_SALDO: 'Retiro de fondos hacia cuenta bancaria',
    FONDEO_PRESTAMO: 'Aporte entregado para financiar un préstamo',
    DESEMBOLSO_PRESTAMO: 'Dinero acreditado por préstamo aprobado',
    PAGO_CUOTA_PRESTAMO: 'Pago de cuota de préstamo',
    PAGO_MORA_PRESTAMO: 'Pago de recargo por atraso (mora)',
    RENDIMIENTO_INVERSION: 'Ganancia recibida por inversión',
    COMISION_PLATAFORMA: 'Comisión operativa de plataforma'
  };
  return m[cat] || cat;
}

function humanRenglonPdf(tipo) {
  const m = {
    MORA: 'Recargo por atraso (mora)',
    CUOTA_INTERES: 'Intereses de la cuota',
    CUOTA_CAPITAL: 'Abono al capital del préstamo'
  };
  return m[tipo] || tipo;
}

function drawPdfHeader(doc, title, subtitle) {
  doc.rect(40, 35, 532, 68).fill('#0f172a');
  doc.fillColor('#38bdf8').fontSize(15).font('Helvetica-Bold').text('NEXUSP2P · BILLETERA DIGITAL Y PRÉSTAMOS', 56, 48);
  doc.fillColor('#ffffff').fontSize(12).font('Helvetica-Bold').text(title, 56, 68);
  doc.fillColor('#cbd5e1').fontSize(9).font('Helvetica').text(subtitle, 56, 85);
  doc.fillColor('#0f172a');
  doc.y = 120;
}

function drawSummaryBox(doc, lines) {
  const startY = doc.y;
  const boxHeight = lines.length * 18 + 18;
  doc.roundedRect(40, startY, 532, boxHeight, 6).fillAndStroke('#f8fafc', '#cbd5e1');
  let currY = startY + 10;
  lines.forEach(([label, val, isBold]) => {
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#475569').text(`${label}: `, 54, currY, { continued: true });
    doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').fillColor('#0f172a').text(String(val));
    currY += 18;
  });
  doc.y = startY + boxHeight + 14;
}

app.get('/api/pdf/prestamo/:id', async (req, res) => {
  try {
    const idPrestamo = Number(req.params.id);
    const [pRows] = await pool.query(`SELECT * FROM vw_reporte_general_plataforma WHERE id_prestamo = ?`, [idPrestamo]);
    const prestamo = pRows[0];
    if (!prestamo) return res.status(404).send('Préstamo no encontrado');

    const [inversores] = await pool.query(`
      SELECT i.*, u.nombre_completo, u.cedula_rif, u.email
        FROM INVERSION_FONDEO i
        INNER JOIN USUARIO u ON i.id_inversionista = u.id_usuario
       WHERE i.id_prestamo = ? AND i.estado_inversion <> 'RETIRADA'
    `, [idPrestamo]);

    const [cuotas] = await pool.query(`
      SELECT c.*,
             COALESCE((SELECT SUM(mp.monto_mora_generada) FROM MORA_PENALIZACION mp WHERE mp.id_cuota = c.id_cuota), 0) AS mora_gen,
             COALESCE((SELECT SUM(mp.monto_mora_pagada) FROM MORA_PENALIZACION mp WHERE mp.id_cuota = c.id_cuota), 0) AS mora_pag
        FROM CUOTA c
       WHERE c.id_prestamo = ?
       ORDER BY c.num_cuota
    `, [idPrestamo]);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Estado_Prestamo_${cleanPersonName(prestamo.prestatario).replace(/\s+/g, '_')}.pdf"`);

    const doc = new PDFDocument({ margin: 40, size: 'LETTER' });
    doc.pipe(res);

    drawPdfHeader(
      doc,
      `EXPEDIENTE DE PRÉSTAMO: «${prestamo.proposito.toUpperCase()}»`,
      `Folio N° P-${String(prestamo.id_prestamo).padStart(4, '0')}  ·  Situación actual: ${humanEstadoPdf(prestamo.estado_prestamo)}`
    );

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text('1. Resumen del Solicitante y Condiciones del Crédito');
    doc.moveDown(0.4);
    drawSummaryBox(doc, [
      ['Titular solicitante', `${cleanPersonName(prestamo.prestatario)} (${prestamo.cedula_prestatario})`, true],
      ['Motivo del préstamo', prestamo.proposito, false],
      ['Categoría e interés aplicado', `${prestamo.clasificacion_riesgo}  ·  ${prestamo.tasa_aplicada}% de interés`, false],
      ['Capital solicitado y financiado', `${fmtPdfMoney(prestamo.monto_solicitado)} (Reunido: ${fmtPdfMoney(prestamo.monto_fondeado)})`, false],
      ['Total a devolver (Capital + Intereses)', `${fmtPdfMoney(prestamo.monto_total_prestamo)} en ${prestamo.plazo_cuotas} cuotas mensuales`, true],
      ['Monto ya pagado / Saldo por pagar', `Pagado: ${fmtPdfMoney(prestamo.total_pagado_acumulado)}   ·   Por pagar: ${fmtPdfMoney(prestamo.saldo_pendiente_prestamo)}`, true]
    ]);

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text(`2. Personas que Financiaron este Préstamo (${inversores.length})`);
    doc.moveDown(0.4);
    if (inversores.length === 0) {
      doc.fontSize(9.5).font('Helvetica').fillColor('#475569').text('Este préstamo aún está esperando aportes de inversionistas.');
      doc.moveDown(0.8);
    } else {
      inversores.forEach((inv, idx) => {
        doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#0f172a')
          .text(`${idx + 1}. ${cleanPersonName(inv.nombre_completo)} (${inv.cedula_rif})  —  ${humanEstadoPdf(inv.estado_inversion)}`);
        doc.fontSize(9).font('Helvetica').fillColor('#334155')
          .text(`   Aportó: ${fmtPdfMoney(inv.monto_invertido)} (${Number(inv.porcentaje_participacion).toFixed(1)}% del préstamo)  ·  Capital ya recuperado: ${fmtPdfMoney(inv.capital_recuperado)}  ·  Ganancia cobrada: ${fmtPdfMoney(Number(inv.interes_recibido_acum) + Number(inv.mora_recibida_acum))}`);
        doc.moveDown(0.35);
      });
      doc.moveDown(0.5);
    }

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text('3. Plan de Cuotas Mensuales');
    doc.moveDown(0.4);
    if (cuotas.length === 0) {
      doc.fontSize(9.5).font('Helvetica').fillColor('#475569').text('Las cuotas mensuales se activarán en cuanto se complete el financiamiento y se entregue el dinero.');
    } else {
      cuotas.forEach((c) => {
        const textoMora = Number(c.mora_gen) > 0
          ? `  ·  Recargo por atraso: ${fmtPdfMoney(c.mora_gen)} (Pagado: ${fmtPdfMoney(c.mora_pag)})`
          : '';
        doc.fontSize(9.2).font('Helvetica-Bold').fillColor('#0f172a')
          .text(`Cuota ${c.num_cuota} (Vence el ${fmtPdfDate(c.fecha_vencimiento)})  —  ${humanEstadoPdf(c.estado_cuota)}`);
        doc.fontSize(8.9).font('Helvetica').fillColor('#334155')
          .text(`   Valor de la cuota: ${fmtPdfMoney(c.monto_total_cuota)}  ·  Abonado hasta hoy: ${fmtPdfMoney(c.monto_abonado_cuota)}${textoMora}`);
        doc.moveDown(0.3);
      });
    }

    doc.end();
  } catch (err) {
    res.status(500).send(err.message);
  }
});

// Estado de cuenta personal en PDF (disponible para cada usuario sobre su propia billetera)
app.get('/api/pdf/mi-estado-cuenta', async (req, res) => {
  try {
    const uid = Number(req.query.uid || 0);
    const tipoFiltro = String(req.query.tipo || '').toUpperCase();
    if (!uid) return res.status(400).send('Usuario requerido.');

    const [uRows] = await pool.query(`
      SELECT u.id_usuario, u.nombre_completo, u.cedula_rif, u.email,
             r.nombre_rol, nr.nombre_nivel, nr.tasa_interes_base,
             b.id_billetera, b.saldo_disponible, b.moneda,
             COALESCE((
               SELECT ROUND(SUM(inv.monto_invertido), 2)
                 FROM INVERSION_FONDEO inv
                WHERE inv.id_inversionista = u.id_usuario AND inv.estado_inversion = 'COMPROMETIDA'
             ), 0.00) AS saldo_comprometido_calc
        FROM USUARIO u
        INNER JOIN ROL r ON u.id_rol = r.id_rol
        INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
        INNER JOIN BILLETERA b ON b.id_usuario = u.id_usuario
       WHERE u.id_usuario = ?
    `, [uid]);
    const usr = uRows[0];
    if (!usr) return res.status(404).send('Usuario no encontrado.');

    const params = [uid];
    let where = 'WHERE id_usuario = ?';
    if (tipoFiltro === 'CREDITO' || tipoFiltro === 'DEBITO') {
      where += ' AND tipo_movimiento = ?';
      params.push(tipoFiltro);
    }

    const [movs] = await pool.query(
      `SELECT * FROM vw_historial_movimientos_bancarios ${where} ORDER BY id_movimiento DESC`,
      params
    );

    const totalEntradas = movs
      .filter((m) => m.tipo_movimiento === 'CREDITO')
      .reduce((acc, m) => acc + Number(m.monto || 0), 0);
    const totalSalidas = movs
      .filter((m) => m.tipo_movimiento === 'DEBITO')
      .reduce((acc, m) => acc + Number(m.monto || 0), 0);

    const doc = new PDFDocument({ margin: 45, size: 'LETTER' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Estado_de_Cuenta_${cleanPersonName(usr.nombre_completo).replace(/\s+/g, '_')}.pdf"`);
    doc.pipe(res);

    drawPdfHeader(
      doc,
      'Estado de Cuenta Personal',
      `${cleanPersonName(usr.nombre_completo)} (${usr.cedula_rif})  ·  Emitido el ${fmtPdfDate(new Date().toISOString())}`
    );

    drawSummaryBox(doc, [
      ['Titular de la billetera', `${cleanPersonName(usr.nombre_completo)} (${usr.email})`, false],
      ['Perfil crediticio', `${usr.nombre_nivel} (Tasa ${usr.tasa_interes_base}%)`, false],
      ['Saldo disponible hoy', fmtPdfMoney(usr.saldo_disponible), true],
      ['Saldo reservado en inversiones', fmtPdfMoney(usr.saldo_comprometido_calc), false],
      ['Total entradas en este extracto', `+${fmtPdfMoney(totalEntradas)}`, false],
      ['Total salidas en este extracto', `-${fmtPdfMoney(totalSalidas)}`, false]
    ]);

    doc.moveDown(0.5);
    const subTituloFiltro = tipoFiltro === 'CREDITO' ? 'Solo Entradas' : tipoFiltro === 'DEBITO' ? 'Solo Salidas' : 'Todos los movimientos';
    doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a')
      .text(`Detalle de Movimientos (${movs.length} · ${subTituloFiltro})`);
    doc.moveDown(0.35);

    if (movs.length === 0) {
      doc.fontSize(9.5).font('Helvetica').fillColor('#64748b').text('No hay movimientos registrados para este criterio.');
    } else {
      movs.forEach((m) => {
        if (doc.y > 700) doc.addPage();
        const signo = m.tipo_movimiento === 'CREDITO' ? '+' : '-';
        const tipoTexto = m.tipo_movimiento === 'CREDITO' ? 'Entrada de dinero' : 'Salida de dinero';
        doc.fontSize(9.2).font('Helvetica-Bold').fillColor('#0f172a')
          .text(`• ${fmtPdfDate(m.fecha_movimiento)}  |  ${tipoTexto}: ${signo}${fmtPdfMoney(m.monto)}  (${m.metodo_plataforma})`);
        doc.fontSize(8.6).font('Helvetica').fillColor('#334155')
          .text(`   ${m.descripcion}  ·  Saldo: ${fmtPdfMoney(m.saldo_anterior)} -> ${fmtPdfMoney(m.saldo_posterior)}`);
        doc.moveDown(0.28);
      });
    }

    doc.end();
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get('/api/pdf/comprobante/:tipo/:id', async (req, res) => {
  try {
    const { tipo, id } = req.params;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Recibo_NexusP2P_${String(id).padStart(4, '0')}.pdf"`);

    const doc = new PDFDocument({ margin: 40, size: 'LETTER' });
    doc.pipe(res);

    if (tipo === 'movimiento') {
      const [mRows] = await pool.query(`SELECT * FROM vw_historial_movimientos_bancarios WHERE id_movimiento = ?`, [Number(id)]);
      const mov = mRows[0];
      if (!mov) {
        doc.text('Comprobante no encontrado.');
        doc.end();
        return;
      }

      const esEntrada = mov.tipo_movimiento === 'CREDITO';
      const cuentaHumana = String(mov.cuenta_origen_destino || '').startsWith('WALLET-')
        ? `Billetera Digital de ${cleanPersonName(mov.usuario)}`
        : `${mov.metodo_plataforma} (${mov.cuenta_origen_destino})`;

      drawPdfHeader(
        doc,
        'COMPROBANTE DE OPERACIÓN EN BILLETERA DIGITAL',
        `Operación N° ${String(mov.id_movimiento).padStart(6, '0')}  ·  Fecha y hora: ${fmtPdfDate(mov.fecha_movimiento)}`
      );

      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text('Resumen del Movimiento de Dinero');
      doc.moveDown(0.4);

      drawSummaryBox(doc, [
        ['Titular de la cuenta', `${cleanPersonName(mov.usuario)} (${mov.cedula_rif})`, true],
        ['Perfil en NexusP2P', humanRolPdf(mov.rol_usuario), false],
        ['Tipo de movimiento', esEntrada ? 'Entrada de dinero a tu billetera (+ Abono)' : 'Salida de dinero desde tu billetera (- Cargo)', true],
        ['Motivo de la operación', humanCategoriaPdf(mov.categoria), false],
        ['Canal utilizado', cuentaHumana, false]
      ]);

      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text('Impacto en tu Saldo');
      doc.moveDown(0.4);

      drawSummaryBox(doc, [
        ['Monto de la operación', (esEntrada ? '+' : '-') + fmtPdfMoney(mov.monto), true],
        ['Saldo antes de la operación', fmtPdfMoney(mov.saldo_anterior), false],
        ['Saldo disponible después', fmtPdfMoney(mov.saldo_posterior), true],
        ['Detalle registrado', mov.descripcion, false]
      ]);
    } else {
      const [pgRows] = await pool.query(`
        SELECT pg.*, u.nombre_completo AS pagador, u.cedula_rif, p.proposito,
               COALESCE(mpp.nombre_metodo, 'Billetera Digital NexusP2P') AS nombre_metodo
          FROM PAGO pg
          INNER JOIN USUARIO u ON pg.id_usuario_pagador = u.id_usuario
          INNER JOIN PRESTAMO p ON pg.id_prestamo = p.id_prestamo
          LEFT JOIN METODO_PAGO_USUARIO mpu ON pg.id_metodo_usuario = mpu.id_metodo_usuario
          LEFT JOIN METODO_PAGO_PLATAFORMA mpp ON mpu.id_metodo_plataforma = mpp.id_metodo_plataforma
         WHERE pg.id_pago = ?
      `, [Number(id)]);
      const pago = pgRows[0];

      if (!pago) {
        doc.text('Recibo de pago no encontrado.');
        doc.end();
        return;
      }

      const [renglones] = await pool.query(`
        SELECT dp.*, c.num_cuota
          FROM DETALLE_PAGO dp
          INNER JOIN CUOTA c ON dp.id_cuota = c.id_cuota
         WHERE dp.id_pago = ?
         ORDER BY dp.nro_renglon
      `, [Number(id)]);

      const [liquidaciones] = await pool.query(`
        SELECT li.*, u.nombre_completo AS inversionista, i.porcentaje_participacion
          FROM LIQUIDACION_INVERSOR li
          INNER JOIN INVERSION_FONDEO i ON li.id_inversion = i.id_inversion
          INNER JOIN USUARIO u ON i.id_inversionista = u.id_usuario
         WHERE li.id_pago = ?
      `, [Number(id)]);

      drawPdfHeader(
        doc,
        'FACTURA / RECIBO DE PAGO DE PRÉSTAMO',
        `Recibo N° ${String(pago.id_pago).padStart(6, '0')}  ·  Fecha: ${fmtPdfDate(pago.fecha_pago)}  ·  ${humanEstadoPdf(pago.tipo_abono)}`
      );

      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text('1. Datos del Pago Realizado');
      doc.moveDown(0.4);
      drawSummaryBox(doc, [
        ['Pagado por', `${cleanPersonName(pago.pagador)} (${pago.cedula_rif})`, true],
        ['Préstamo al que abona', `«${pago.proposito}»`, false],
        ['Modalidad y medio de pago', `${humanEstadoPdf(pago.tipo_abono)} desde ${pago.nombre_metodo}`, false],
        ['Total pagado en este recibo', fmtPdfMoney(pago.monto_total_pagado), true]
      ]);

      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text('2. Desglose de tu Pago (A qué se destinó cada parte)');
      doc.moveDown(0.4);
      renglones.forEach((r) => {
        doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#0f172a')
          .text(`• ${humanRenglonPdf(r.tipo_renglon)} (Cuota ${r.num_cuota}): ${fmtPdfMoney(r.monto_renglon)}`);
        doc.fontSize(8.8).font('Helvetica').fillColor('#475569')
          .text(`   ${r.descripcion_renglon}`);
        doc.moveDown(0.25);
      });

      doc.moveDown(0.6);
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text('3. Repartición Automática a los Inversionistas del Préstamo');
      doc.moveDown(0.4);
      liquidaciones.forEach((l) => {
        const moraTxt = Number(l.mora_recibida) > 0 ? ` + Mora ${fmtPdfMoney(l.mora_recibida)}` : '';
        doc.fontSize(9.3).font('Helvetica-Bold').fillColor('#0f172a')
          .text(`• ${cleanPersonName(l.inversionista)} (Participación del ${Number(l.porcentaje_participacion).toFixed(1)}%)  —  Recibió neto: ${fmtPdfMoney(l.monto_neto_acreditado)}`);
        doc.fontSize(8.7).font('Helvetica').fillColor('#475569')
          .text(`   Capital devuelto: ${fmtPdfMoney(l.capital_recibido)} + Interés: ${fmtPdfMoney(l.interes_recibido)}${moraTxt} - Comisión plataforma: ${fmtPdfMoney(l.comision_retenida)}`);
        doc.moveDown(0.3);
      });
    }

    doc.end();
  } catch (err) {
    res.status(500).send(err.message);
  }
});



app.get('/api/pdf/resumen', async (req, res) => {
  try {
    const { uid = '', seccion = 'todos', minMonto = 0 } = req.query;
    if (!(await verificarEsAdmin(uid))) {
      return res.status(403).send('Acceso restringido: Solo el usuario Administrador puede descargar reportes globales de la plataforma.');
    }
    const minM = Number(minMonto) || 0;

    const titulosSeccion = {
      todos: 'RESUMEN GENERAL COMPLETO',
      prestamos: 'REPORTE DE PRÉSTAMOS',
      inversiones: 'REPORTE DE INVERSIONES',
      pagos: 'REPORTE DE PAGOS RECIBIDOS',
      comisiones: 'REPORTE DE INTERESES Y COMISIONES'
    };

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Reporte_NexusP2P_${seccion}.pdf"`);

    const doc = new PDFDocument({ margin: 40, size: 'LETTER' });
    doc.pipe(res);

    drawPdfHeader(
      doc,
      titulosSeccion[seccion] || 'REPORTE EJECUTIVO DE OPERACIONES',
      `Emitido el ${fmtPdfDate(new Date().toISOString())}  ·  ${minM > 0 ? `Operaciones desde ${fmtPdfMoney(minM)}` : 'Incluye todas las operaciones registradas'}`
    );

    const incluir = (s) => seccion === 'todos' || seccion === s;

    if (incluir('prestamos')) {
      const [prestamos] = await pool.query(`SELECT * FROM vw_reporte_general_plataforma WHERE monto_solicitado >= ? ORDER BY id_prestamo DESC`, [minM]);
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text(`Préstamos Registrados (${prestamos.length})`);
      doc.moveDown(0.35);
      prestamos.forEach((p) => {
        doc.fontSize(9.2).font('Helvetica-Bold').fillColor('#0f172a')
          .text(`• «${p.proposito}» — Solicitado por ${cleanPersonName(p.prestatario)}  (${humanEstadoPdf(p.estado_prestamo)})`);
        doc.fontSize(8.8).font('Helvetica').fillColor('#334155')
          .text(`   Capital: ${fmtPdfMoney(p.monto_solicitado)}  ·  Tasa: ${p.tasa_aplicada}%  ·  Total con interés: ${fmtPdfMoney(p.monto_total_prestamo)}  ·  Por pagar: ${fmtPdfMoney(p.saldo_pendiente_prestamo)}`);
        doc.moveDown(0.3);
      });
      doc.moveDown(0.7);
    }

    if (incluir('inversiones')) {
      const [inversiones] = await pool.query(`
        SELECT i.*, u.nombre_completo AS inversionista, p.proposito, u_sol.nombre_completo AS prestatario
          FROM INVERSION_FONDEO i
          INNER JOIN USUARIO u ON i.id_inversionista = u.id_usuario
          INNER JOIN PRESTAMO p ON i.id_prestamo = p.id_prestamo
          INNER JOIN USUARIO u_sol ON p.id_prestatario = u_sol.id_usuario
         WHERE i.monto_invertido >= ?
         ORDER BY i.id_inversion DESC
      `, [minM]);
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text(`Inversiones Realizadas (${inversiones.length})`);
      doc.moveDown(0.35);
      inversiones.forEach((i) => {
        doc.fontSize(9.2).font('Helvetica-Bold').fillColor('#0f172a')
          .text(`• ${cleanPersonName(i.inversionista)} invirtió ${fmtPdfMoney(i.monto_invertido)} (${Number(i.porcentaje_participacion).toFixed(1)}%) en «${i.proposito}» de ${cleanPersonName(i.prestatario)}`);
        doc.fontSize(8.8).font('Helvetica').fillColor('#334155')
          .text(`   Estado: ${humanEstadoPdf(i.estado_inversion)}  ·  Capital recuperado: ${fmtPdfMoney(i.capital_recuperado)}  ·  Ganancia neta cobrada: ${fmtPdfMoney(i.interes_recibido_acum)}`);
        doc.moveDown(0.3);
      });
      doc.moveDown(0.7);
    }

    if (incluir('pagos')) {
      const [pagos] = await pool.query(`
        SELECT pg.*, u.nombre_completo AS pagador, p.proposito
          FROM PAGO pg
          INNER JOIN USUARIO u ON pg.id_usuario_pagador = u.id_usuario
          INNER JOIN PRESTAMO p ON pg.id_prestamo = p.id_prestamo
         WHERE pg.monto_total_pagado >= ?
         ORDER BY pg.id_pago DESC
      `, [minM]);
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text(`Pagos y Abonos Recibidos (${pagos.length})`);
      doc.moveDown(0.35);
      pagos.forEach((pg) => {
        doc.fontSize(9.2).font('Helvetica-Bold').fillColor('#0f172a')
          .text(`• ${cleanPersonName(pg.pagador)} pagó ${fmtPdfMoney(pg.monto_total_pagado)} en «${pg.proposito}» (${humanEstadoPdf(pg.tipo_abono)})`);
        doc.fontSize(8.8).font('Helvetica').fillColor('#334155')
          .text(`   Fecha: ${fmtPdfDate(pg.fecha_pago)}  ·  Comprobante: ${pg.referencia_tx}`);
        doc.moveDown(0.3);
      });
      doc.moveDown(0.7);
    }

    if (incluir('comisiones')) {
      const [comisiones] = await pool.query(`SELECT * FROM vw_reporte_general_plataforma WHERE monto_solicitado >= ? ORDER BY id_prestamo DESC`, [minM]);
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0f172a').text('Ingresos por Intereses y Comisiones de Plataforma');
      doc.moveDown(0.35);
      let totalIntereses = 0;
      let totalComisionEsperada = 0;
      let totalComisionReal = 0;
      comisiones.forEach((c) => {
        totalIntereses += Number(c.monto_total_intereses);
        totalComisionEsperada += Number(c.comision_esperada_plataforma);
        totalComisionReal += Number(c.comisiones_cobradas_reales);
        doc.fontSize(9).font('Helvetica').fillColor('#1e293b')
          .text(`• «${c.proposito}» (${cleanPersonName(c.prestatario)} · Tasa ${c.tasa_aplicada}%): Interés total ${fmtPdfMoney(c.monto_total_intereses)}  ·  Comisión proyectada (${c.comision_porcentaje}%): ${fmtPdfMoney(c.comision_esperada_plataforma)}  ·  Comisión ya cobrada: ${fmtPdfMoney(c.comisiones_cobradas_reales)}`);
        doc.moveDown(0.25);
      });
      doc.moveDown(0.4);
      drawSummaryBox(doc, [
        ['Total de intereses generados en préstamos', fmtPdfMoney(totalIntereses), false],
        ['Comisiones totales proyectadas para la plataforma', fmtPdfMoney(totalComisionEsperada), false],
        ['Comisiones reales ya cobradas hasta hoy', fmtPdfMoney(totalComisionReal), true]
      ]);
    }

    doc.end();
  } catch (err) {
    res.status(500).send(err.message);
  }
});



function generarGuiaExplicativaPDF(outputStream) {
  const doc = new PDFDocument({ margin: 45, size: 'LETTER' });
  doc.pipe(outputStream);

  const ensureSpace = (minSpace = 100) => {
    if (doc.y > 720 - minSpace) {
      doc.addPage();
    }
  };

  const sectionTitle = (num, title) => {
    ensureSpace(120);
    doc.moveDown(0.7);
    doc.fontSize(12.5).font('Helvetica-Bold').fillColor('#0284c7').text(`${num}. ${title}`);
    doc.moveDown(0.25);
  };

  const bulletItem = (boldPrefix, bodyText) => {
    ensureSpace(55);
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#0f172a').text(`• ${boldPrefix}: `, { continued: true });
    doc.font('Helvetica').fillColor('#334155').text(bodyText);
    doc.moveDown(0.28);
  };

  doc.rect(45, 35, 522, 72).fill('#0f172a');
  doc.fillColor('#38bdf8').fontSize(15).font('Helvetica-Bold').text('GUIA COMPLETA DEL PROYECTO FINAL - BASE DE DATOS II (20%)', 60, 48);
  doc.fillColor('#ffffff').fontSize(11).font('Helvetica-Bold').text('Que se construyo, como funciona el sistema y chuleta para defenderlo', 60, 68);
  doc.fillColor('#94a3b8').fontSize(9).font('Helvetica').text('Sistema P2P de Prestamos, Inversiones, Moras y Billetera Digital | MariaDB 13 + Web', 60, 85);
  doc.y = 122;

  doc.fontSize(9.8).font('Helvetica').fillColor('#1e293b').text(
    'Este documento explica en lenguaje directo todo lo que se implemento en el proyecto: las 4 correcciones que pidio el profesor sobre tu diagrama del Corte 1, el paso a paso de como opera la plataforma web conectada directamente a MariaDB (DataGrip), y exactamente donde estan las Vistas, Funciones, Triggers y Procedimientos Transaccionales.'
  );

  sectionTitle('1', 'EL FLUJO COMPLETO EN SIMPLE (DE PRINCIPIO A FIN)');
  bulletItem('Paso 1 - Inicio de Sesion y Roles', 'Al abrir http://localhost:3080 aparece la pantalla de Login y Registro. Cada usuario tiene un rol (ADMIN, PRESTATARIO, INVERSIONISTA o MIXTO) y un nivel de riesgo (Nivel A 10%, B 15%, C 22%). Todas las cuentas demo usan la clave "123456".');
  bulletItem('Paso 2 - Billetera Digital y Metodos de la Plataforma', 'Cuando se crea un usuario en la web o en MariaDB, el trigger trg_crear_billetera_usuario le crea su Billetera Digital en $0.00. Para recargar dinero, el usuario vincula un metodo oficial de METODO_PAGO_PLATAFORMA.');
  bulletItem('Paso 3 - Solicitar un Prestamo', 'Un solicitante pide dinero indicando proposito, monto y cuotas. La funcion SQL fn_calcular_valor_prestamo() calcula dinamicamente cuanto debe pagar en total segun su Nivel de Riesgo.');
  bulletItem('Paso 4 - Fondeo con Inversionistas', 'Varios inversionistas aportan dinero a la solicitud. El Trigger trg_after_insert_inversion actualiza automaticamente monto_fondeado y, al llegar al 100%, cambia el estado del prestamo a FONDEADO_POR_APROBAR.');
  bulletItem('Paso 5 - Aprobacion Transaccional (ACID + Rollback)', 'El boton Aprobar ejecuta CALL sp_aprobar_prestamo() en MariaDB. Inicia una transaccion, valida el saldo de cada inversionista, les debita el dinero, se lo acredita al solicitante y genera las cuotas. Si falta saldo, hace ROLLBACK completo y retira al inversionista.');
  bulletItem('Paso 6 - Pago de Cuotas, Moras y Reparticion', 'Al pagar (completo o abono parcial), CALL sp_pagar_cuota() crea una factura (PAGO) con renglones (DETALLE_PAGO): primero paga la mora (id_mora) y luego el interes/capital de la cuota (id_cuota). Despues usa fn_calcular_reparticion_inversor() para acreditar la ganancia proporcional a cada inversionista.');
  bulletItem('Paso 7 - Cierre Automatico (SALDADO)', 'Cuando todas las cuotas y moras llegan a $0 pendiente, el sistema marca el prestamo como SALDADO y las inversiones como SALDADA.');

  sectionTitle('2', 'LAS 4 CORRECCIONES DEL PROFESOR APLICADAS AL DIAGRAMA E-R');
  bulletItem('Correccion 1 (Moras + Factura/Renglones)', 'Se agrego MORA_PENALIZACION y se dividio el pago en PAGO (cabecera) y DETALLE_PAGO (renglones que pegan con id_mora o con id_cuota).');
  bulletItem('Correccion 2 (Roles y Metodos de la Plataforma)', 'Se creo ROL y se separo METODO_PAGO_PLATAFORMA (monedas y procesadores oficiales) de METODO_PAGO_USUARIO.');
  bulletItem('Correccion 3 (Billetera Digital y Trazabilidad)', 'Se implemento BILLETERA y MOVIMIENTO_BILLETERA, registrando cada CREDITO y DEBITO con saldo_anterior y saldo_posterior.');
  bulletItem('Correccion 4 (Status Saldado)', 'Estados explicitos en PRESTAMO (PENDIENTE_FONDEO, FONDEADO_POR_APROBAR, APROBADO, EN_MORA, SALDADO) e INVERSION_FONDEO (COMPROMETIDA, ACTIVA, SALDADA, RETIRADA).');

  sectionTitle('3', 'CHULETA PARA LA DEFENSA - LOS 14 PUNTOS DE BASE DE DATOS');
  bulletItem('Vista 1 (vw_solicitudes_pendientes)', 'Muestra solicitudes pendientes por aprobar o donde falten inversionistas por cubrir.');
  bulletItem('Vista 2 (vw_historial_movimientos_bancarios)', 'Muestra el historial completo de debitos y creditos de billetera.');
  bulletItem('Vista 3 (vw_reporte_general_plataforma)', 'Consolida prestamos, intereses, pagos, moras y comisiones, filtrable por WHERE.');
  bulletItem('Funciones (fn_calcular_valor_prestamo y fn_calcular_reparticion_inversor)', 'Calculan valor del prestamo por riesgo y reparticion proporcional a cada inversionista.');
  bulletItem('Triggers y Procedimientos TCL', 'trg_crear_billetera_usuario, trg_actualizar_billetera_por_movimiento, trg_before_insert_inversion, trg_after_insert_inversion, sp_aprobar_prestamo y sp_pagar_cuota corriendo directo en MariaDB 13.');

  doc.end();
}

app.get('/api/pdf/guia-proyecto', (req, res) => {
  try {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="Guia_Explicativa_Proyecto_BD2.pdf"');
    generarGuiaExplicativaPDF(res);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

try {
  const guiaDiskPath = path.join(__dirname, 'GUIA_EXPLICATIVA_PROYECTO_BD2.pdf');
  const writeStream = fs.createWriteStream(guiaDiskPath);
  generarGuiaExplicativaPDF(writeStream);
} catch (e) {
  console.error('No se pudo escribir copia en disco de la guía PDF:', e.message);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor P2P Lending BD2 ejecutándose en http://localhost:${PORT} (BD: ${DB_CONFIG.host}:${DB_CONFIG.port}/${DB_CONFIG.database})`);
  bootstrapDatabaseIfNeeded().catch((e) => console.error('Error en auto-inicialización BD:', e.message));
});
