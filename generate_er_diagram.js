const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const outPath = path.join(__dirname, 'DIAGRAMA_ENTIDAD_RELACION_P2P.pdf');
const W = 1980;
const H = 1240;

const doc = new PDFDocument({ size: [W, H], margin: 0 });
const stream = fs.createWriteStream(outPath);
doc.pipe(stream);

// Fondo pizarra claro limpio
doc.rect(0, 0, W, H).fill('#f8fafc');

// Cuadrícula sutil técnica
doc.save();
doc.strokeColor('#e2e8f0').lineWidth(0.5);
for (let x = 0; x < W; x += 40) {
  doc.moveTo(x, 90).lineTo(x, H).stroke();
}
for (let y = 90; y < H; y += 40) {
  doc.moveTo(0, y).lineTo(W, y).stroke();
}
doc.restore();

// Encabezado superior
doc.rect(0, 0, W, 88).fill('#0f172a');
doc.fillColor('#38bdf8').font('Helvetica-Bold').fontSize(22)
  .text('MODELO ENTIDAD-RELACIÓN (E-R) · SISTEMA P2P DE PRÉSTAMOS, MORAS Y BILLETERA DIGITAL', 45, 22);
doc.fillColor('#cbd5e1').font('Helvetica').fontSize(13)
  .text('Base de Datos: p2p_prestamos_bd2 (14 Entidades en 3FN)  |  Incluye Roles, Métodos Oficiales de Plataforma, Billetera con Trazabilidad, Moras y Factura con Renglones', 45, 52);

// Leyenda arriba a la derecha
const legendItems = [
  { color: '#1e3a8a', label: 'Usuarios, Roles y Riesgo' },
  { color: '#065f46', label: 'Billetera y Métodos Plataforma' },
  { color: '#0369a1', label: 'Préstamos e Inversiones' },
  { color: '#7c2d12', label: 'Cuotas, Moras, Pagos y Renglones' }
];
let lx = 1270;
legendItems.forEach((it) => {
  doc.roundedRect(lx, 28, 14, 14, 3).fill(it.color);
  doc.fillColor('#f8fafc').font('Helvetica-Bold').fontSize(10.5).text(it.label, lx + 20, 30);
  lx += it.label.length * 6.1 + 36;
});

const HEADER_H = 30;
const ROW_H = 19;

const entities = {
  ROL: {
    x: 45, y: 125, w: 310, color: '#1e3a8a',
    cols: [
      ['PK', 'id_rol', 'INT AUTO_INC'],
      ['UQ', 'nombre_rol', 'VARCHAR(40)'],
      ['', 'descripcion', 'VARCHAR(200)']
    ]
  },
  NIVEL_RIESGO: {
    x: 45, y: 265, w: 310, color: '#1e3a8a',
    cols: [
      ['PK', 'id_riesgo', 'INT AUTO_INC'],
      ['UQ', 'nombre_nivel', 'VARCHAR(40)'],
      ['', 'tasa_interes_base', 'DECIMAL(5,2)'],
      ['', 'tasa_mora_diaria', 'DECIMAL(5,3)'],
      ['', 'limite_credito_max', 'DECIMAL(14,2)']
    ]
  },
  METODO_PAGO_PLATAFORMA: {
    x: 45, y: 465, w: 310, color: '#065f46',
    cols: [
      ['PK', 'id_metodo_plataforma', 'INT AUTO_INC'],
      ['', 'nombre_metodo', 'VARCHAR(80)'],
      ['', 'tipo_canal', 'ENUM(...)'],
      ['', 'proveedor_procesador', 'VARCHAR(80)'],
      ['', 'moneda', 'CHAR(3)'],
      ['', 'tasa_cambio_usd', 'DECIMAL(12,4)'],
      ['', 'comision_pasarela_pct', 'DECIMAL(5,2)'],
      ['', 'activo', 'TINYINT(1)']
    ]
  },

  USUARIO: {
    x: 430, y: 125, w: 325, color: '#1e3a8a',
    cols: [
      ['PK', 'id_usuario', 'INT AUTO_INC'],
      ['UQ', 'cedula_rif', 'VARCHAR(25)'],
      ['', 'nombre_completo', 'VARCHAR(120)'],
      ['UQ', 'email', 'VARCHAR(120)'],
      ['', 'password_hash', 'VARCHAR(128)'],
      ['FK', 'id_rol', 'INT'],
      ['FK', 'id_riesgo', 'INT'],
      ['', 'estado_kyc', 'ENUM(...)'],
      ['', 'fecha_registro', 'DATETIME']
    ]
  },
  METODO_PAGO_USUARIO: {
    x: 430, y: 455, w: 325, color: '#065f46',
    cols: [
      ['PK', 'id_metodo_usuario', 'INT AUTO_INC'],
      ['FK', 'id_usuario', 'INT'],
      ['FK', 'id_metodo_plataforma', 'INT'],
      ['', 'identificador_ct', 'VARCHAR(120)'],
      ['', 'titular_cuenta', 'VARCHAR(120)'],
      ['', 'es_predeterminado', 'TINYINT(1)'],
      ['', 'activo', 'TINYINT(1)'],
      ['', 'fecha_registro', 'DATETIME']
    ]
  },
  BILLETERA: {
    x: 430, y: 745, w: 325, color: '#065f46',
    cols: [
      ['PK', 'id_billetera', 'INT AUTO_INC'],
      ['FK', 'id_usuario (UNIQUE)', 'INT'],
      ['', 'saldo_disponible', 'DECIMAL(14,2)'],
      ['', 'saldo_comprometido', 'DECIMAL(14,2)'],
      ['', 'moneda', 'CHAR(3)'],
      ['', 'estado_billetera', 'ENUM(...)'],
      ['', 'fecha_actualizacion', 'DATETIME']
    ]
  },

  INVERSION_FONDEO: {
    x: 835, y: 125, w: 335, color: '#0369a1',
    cols: [
      ['PK', 'id_inversion', 'INT AUTO_INC'],
      ['FK', 'id_prestamo', 'INT'],
      ['FK', 'id_inversionista', 'INT'],
      ['', 'monto_invertido', 'DECIMAL(14,2)'],
      ['', 'porcentaje_participacion', 'DECIMAL(7,4)'],
      ['', 'capital_recuperado', 'DECIMAL(14,2)'],
      ['', 'interes_recibido_acum', 'DECIMAL(14,2)'],
      ['', 'mora_recibida_acum', 'DECIMAL(14,2)'],
      ['', 'estado_inversion', 'ENUM(...)'],
      ['', 'fecha_inversion', 'DATETIME']
    ]
  },
  PRESTAMO: {
    x: 835, y: 425, w: 335, color: '#0369a1',
    cols: [
      ['PK', 'id_prestamo', 'INT AUTO_INC'],
      ['FK', 'id_prestatario', 'INT'],
      ['', 'proposito', 'VARCHAR(200)'],
      ['', 'monto_solicitado', 'DECIMAL(14,2)'],
      ['', 'monto_fondeado', 'DECIMAL(14,2)'],
      ['', 'tasa_aplicada', 'DECIMAL(5,2)'],
      ['', 'comision_porcentaje', 'DECIMAL(5,2)'],
      ['', 'plazo_cuotas', 'INT'],
      ['', 'monto_total_intereses', 'DECIMAL(14,2)'],
      ['', 'monto_total_prestamo', 'DECIMAL(14,2)'],
      ['', 'saldo_pendiente_prestamo', 'DECIMAL(14,2)'],
      ['', 'estado_prestamo', 'ENUM(...)'],
      ['', 'fecha_solicitud', 'DATETIME'],
      ['', 'fecha_aprobacion', 'DATETIME'],
      ['', 'fecha_saldado', 'DATETIME']
    ]
  },
  MOVIMIENTO_BILLETERA: {
    x: 835, y: 825, w: 335, color: '#065f46',
    cols: [
      ['PK', 'id_movimiento', 'INT AUTO_INC'],
      ['FK', 'id_billetera', 'INT'],
      ['', 'tipo_movimiento', 'ENUM(CRED/DEB)'],
      ['', 'categoria', 'ENUM(...)'],
      ['', 'monto', 'DECIMAL(14,2)'],
      ['', 'saldo_anterior', 'DECIMAL(14,2)'],
      ['', 'saldo_posterior', 'DECIMAL(14,2)'],
      ['FK', 'id_metodo_usuario', 'INT NULL'],
      ['FK', 'id_prestamo', 'INT NULL'],
      ['FK', 'id_pago', 'INT NULL'],
      ['', 'referencia_movimiento', 'VARCHAR(80)'],
      ['', 'descripcion', 'VARCHAR(240)'],
      ['', 'fecha_movimiento', 'DATETIME']
    ]
  },

  LIQUIDACION_INVERSOR: {
    x: 1250, y: 125, w: 320, color: '#7c2d12',
    cols: [
      ['PK', 'id_liquidacion', 'INT AUTO_INC'],
      ['FK', 'id_pago', 'INT'],
      ['FK', 'id_inversion', 'INT'],
      ['', 'capital_recibido', 'DECIMAL(14,2)'],
      ['', 'interes_recibido', 'DECIMAL(14,2)'],
      ['', 'mora_recibida', 'DECIMAL(14,2)'],
      ['', 'comision_retenida', 'DECIMAL(14,2)'],
      ['', 'monto_neto_acreditado', 'DECIMAL(14,2)'],
      ['', 'fecha_liquidacion', 'DATETIME']
    ]
  },
  PAGO: {
    x: 1250, y: 445, w: 320, color: '#7c2d12',
    cols: [
      ['PK', 'id_pago', 'INT AUTO_INC'],
      ['FK', 'id_prestamo', 'INT'],
      ['FK', 'id_usuario_pagador', 'INT'],
      ['FK', 'id_metodo_usuario', 'INT NULL'],
      ['', 'monto_total_pagado', 'DECIMAL(14,2)'],
      ['UQ', 'referencia_tx', 'VARCHAR(80)'],
      ['', 'tipo_abono', 'ENUM(...)'],
      ['', 'estado_verif', 'ENUM(...)'],
      ['', 'fecha_pago', 'DATETIME']
    ]
  },
  CUOTA: {
    x: 1250, y: 760, w: 320, color: '#7c2d12',
    cols: [
      ['PK', 'id_cuota', 'INT AUTO_INC'],
      ['FK', 'id_prestamo', 'INT'],
      ['', 'num_cuota', 'INT'],
      ['', 'fecha_vencimiento', 'DATE'],
      ['', 'capital_cuota', 'DECIMAL(14,2)'],
      ['', 'interes_cuota', 'DECIMAL(14,2)'],
      ['', 'monto_total_cuota', 'DECIMAL(14,2)'],
      ['', 'monto_abonado_cuota', 'DECIMAL(14,2)'],
      ['', 'estado_cuota', 'ENUM(...)']
    ]
  },

  DETALLE_PAGO: {
    x: 1635, y: 445, w: 305, color: '#7c2d12',
    cols: [
      ['PK', 'id_detalle_pago', 'INT AUTO_INC'],
      ['FK', 'id_pago', 'INT'],
      ['', 'nro_renglon', 'INT'],
      ['', 'tipo_renglon', 'ENUM(MORA/CUOTA)'],
      ['FK', 'id_cuota', 'INT'],
      ['FK', 'id_mora', 'INT NULL'],
      ['', 'monto_renglon', 'DECIMAL(14,2)'],
      ['', 'descripcion_renglon', 'VARCHAR(200)']
    ]
  },
  MORA_PENALIZACION: {
    x: 1635, y: 760, w: 305, color: '#7c2d12',
    cols: [
      ['PK', 'id_mora', 'INT AUTO_INC'],
      ['FK', 'id_cuota', 'INT'],
      ['', 'dias_atraso', 'INT'],
      ['', 'tasa_mora_diaria_aplicada', 'DECIMAL(5,3)'],
      ['', 'monto_mora_generada', 'DECIMAL(14,2)'],
      ['', 'monto_mora_pagada', 'DECIMAL(14,2)'],
      ['', 'estado_mora', 'ENUM(...)'],
      ['', 'motivo_penalizacion', 'VARCHAR(180)'],
      ['', 'fecha_generacion', 'DATETIME']
    ]
  }
};

Object.values(entities).forEach((e) => {
  e.h = HEADER_H + e.cols.length * ROW_H + 8;
});

function drawOrthogonalRelation(points, cardStart, cardEnd, verb, color = '#475569') {
  doc.save();
  doc.strokeColor(color).lineWidth(1.8);
  doc.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    doc.lineTo(points[i][0], points[i][1]);
  }
  doc.stroke();

  // Puntos de anclaje
  const p0 = points[0];
  const pLast = points[points.length - 1];
  doc.circle(p0[0], p0[1], 3.5).fill('#0f172a');
  doc.circle(pLast[0], pLast[1], 3.5).fill(color);

  // Cardinalidades
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a');
  doc.text(cardStart, p0[0] + (points[1][0] >= p0[0] ? 6 : -18), p0[1] - 13);
  doc.text(cardEnd, pLast[0] + (pLast[0] >= points[points.length - 2][0] ? -22 : 6), pLast[1] - 13);

  // Etiqueta de verbo en el tramo central
  if (verb) {
    const midIdx = Math.floor((points.length - 1) / 2);
    const mx = (points[midIdx][0] + points[midIdx + 1][0]) / 2;
    const my = (points[midIdx][1] + points[midIdx + 1][1]) / 2;
    const bw = verb.length * 5.6 + 14;
    doc.roundedRect(mx - bw / 2, my - 9, bw, 17, 4).fillAndStroke('#ffffff', '#cbd5e1');
    doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(8.5).text(verb, mx - bw / 2, my - 5, { width: bw, align: 'center' });
  }
  doc.restore();
}

const E = entities;

// Dibujar conectores de relaciones primero (debajo de las cajas)
// 1. ROL (1:N) -> USUARIO
drawOrthogonalRelation([[E.ROL.x + E.ROL.w, E.ROL.y + 48], [E.USUARIO.x, E.ROL.y + 48]], '1', 'N', 'asigna', '#1e3a8a');

// 2. NIVEL_RIESGO (1:N) -> USUARIO
drawOrthogonalRelation([[E.NIVEL_RIESGO.x + E.NIVEL_RIESGO.w, E.NIVEL_RIESGO.y + 35], [392, E.NIVEL_RIESGO.y + 35], [392, E.USUARIO.y + 165], [E.USUARIO.x, E.USUARIO.y + 165]], '1', 'N', 'clasifica', '#1e3a8a');

// 3. METODO_PAGO_PLATAFORMA (1:N) -> METODO_PAGO_USUARIO
drawOrthogonalRelation([[E.METODO_PAGO_PLATAFORMA.x + E.METODO_PAGO_PLATAFORMA.w, E.METODO_PAGO_PLATAFORMA.y + 65], [E.METODO_PAGO_USUARIO.x, E.METODO_PAGO_PLATAFORMA.y + 65]], '1', 'N', 'habilita', '#065f46');

// 4. USUARIO (1:N) -> METODO_PAGO_USUARIO
drawOrthogonalRelation([[E.USUARIO.x + 160, E.USUARIO.y + E.USUARIO.h], [E.METODO_PAGO_USUARIO.x + 160, E.METODO_PAGO_USUARIO.y]], '1', '0..N', 'vincula', '#065f46');

// 5. USUARIO (1:1) -> BILLETERA (por canal izquierdo limpio)
drawOrthogonalRelation([[E.USUARIO.x, E.USUARIO.y + 195], [405, E.USUARIO.y + 195], [405, E.BILLETERA.y + 45], [E.BILLETERA.x, E.BILLETERA.y + 45]], '1', '1', 'posee', '#065f46');

// 6. BILLETERA (1:N) -> MOVIMIENTO_BILLETERA
drawOrthogonalRelation([[E.BILLETERA.x + E.BILLETERA.w, E.BILLETERA.y + 115], [E.MOVIMIENTO_BILLETERA.x, E.BILLETERA.y + 115]], '1', '0..N', 'registra', '#065f46');

// 7. USUARIO (1:N) -> INVERSION_FONDEO
drawOrthogonalRelation([[E.USUARIO.x + E.USUARIO.w, E.USUARIO.y + 65], [E.INVERSION_FONDEO.x, E.USUARIO.y + 65]], '1', '0..N', 'invierte', '#0369a1');

// 8. USUARIO (1:N) -> PRESTAMO
drawOrthogonalRelation([[E.USUARIO.x + E.USUARIO.w, E.USUARIO.y + 145], [795, E.USUARIO.y + 145], [795, E.PRESTAMO.y + 55], [E.PRESTAMO.x, E.PRESTAMO.y + 55]], '1', '0..N', 'solicita', '#0369a1');

// 9. PRESTAMO (1:N) -> INVERSION_FONDEO
drawOrthogonalRelation([[E.PRESTAMO.x + 165, E.PRESTAMO.y], [E.INVERSION_FONDEO.x + 165, E.INVERSION_FONDEO.h + E.INVERSION_FONDEO.y]], '1', '1..N', 'fondea', '#0369a1');

// 10. PRESTAMO (1:N) -> MOVIMIENTO_BILLETERA
drawOrthogonalRelation([[E.PRESTAMO.x + 165, E.PRESTAMO.y + E.PRESTAMO.h], [E.MOVIMIENTO_BILLETERA.x + 165, E.MOVIMIENTO_BILLETERA.y]], '1', '0..N', 'traza', '#065f46');

// 11. INVERSION_FONDEO (1:N) -> LIQUIDACION_INVERSOR
drawOrthogonalRelation([[E.INVERSION_FONDEO.x + E.INVERSION_FONDEO.w, E.INVERSION_FONDEO.y + 75], [E.LIQUIDACION_INVERSOR.x, E.INVERSION_FONDEO.y + 75]], '1', '0..N', 'recibe', '#7c2d12');

// 12. PRESTAMO (1:N) -> PAGO
drawOrthogonalRelation([[E.PRESTAMO.x + E.PRESTAMO.w, E.PRESTAMO.y + 95], [E.PAGO.x, E.PRESTAMO.y + 95]], '1', '0..N', 'factura', '#7c2d12');

// 13. PRESTAMO (1:N) -> CUOTA
drawOrthogonalRelation([[E.PRESTAMO.x + E.PRESTAMO.w, E.PRESTAMO.y + 240], [1210, E.PRESTAMO.y + 240], [1210, E.CUOTA.y + 55], [E.CUOTA.x, E.CUOTA.y + 55]], '1', '1..N', 'programa', '#7c2d12');

// 14. PAGO (1:N) -> LIQUIDACION_INVERSOR
drawOrthogonalRelation([[E.PAGO.x + 160, E.PAGO.y], [E.LIQUIDACION_INVERSOR.x + 160, E.LIQUIDACION_INVERSOR.y + E.LIQUIDACION_INVERSOR.h]], '1', '1..N', 'reparte', '#7c2d12');

// 15. PAGO (1:N) -> DETALLE_PAGO
drawOrthogonalRelation([[E.PAGO.x + E.PAGO.w, E.PAGO.y + 70], [E.DETALLE_PAGO.x, E.PAGO.y + 70]], '1', '1..N', 'renglones', '#7c2d12');

// 16. CUOTA (1:N) -> MORA_PENALIZACION
drawOrthogonalRelation([[E.CUOTA.x + E.CUOTA.w, E.CUOTA.y + 95], [E.MORA_PENALIZACION.x, E.CUOTA.y + 95]], '1', '0..N', 'penaliza', '#7c2d12');

// 17. CUOTA (1:N) -> DETALLE_PAGO
drawOrthogonalRelation([[E.CUOTA.x + E.CUOTA.w, E.CUOTA.y + 35], [1602, E.CUOTA.y + 35], [1602, E.DETALLE_PAGO.y + 135], [E.DETALLE_PAGO.x, E.DETALLE_PAGO.y + 135]], '1', '0..N', 'amortiza', '#7c2d12');

// 18. MORA_PENALIZACION (1:N) -> DETALLE_PAGO
drawOrthogonalRelation([[E.MORA_PENALIZACION.x + 155, E.MORA_PENALIZACION.y], [E.DETALLE_PAGO.x + 155, E.DETALLE_PAGO.y + E.DETALLE_PAGO.h]], '0..1', '0..N', 'imputa mora', '#7c2d12');

// Dibujar cada Entidad
Object.entries(entities).forEach(([name, e]) => {
  // Sombra suave
  doc.roundedRect(e.x + 3, e.y + 4, e.w, e.h, 7).fill('#cbd5e1');
  // Cuerpo blanco
  doc.roundedRect(e.x, e.y, e.w, e.h, 7).fillAndStroke('#ffffff', '#94a3b8');
  // Cabecera coloreada
  doc.save();
  doc.roundedRect(e.x, e.y, e.w, HEADER_H, 7).clip();
  doc.rect(e.x, e.y, e.w, HEADER_H).fill(e.color);
  doc.restore();
  doc.rect(e.x, e.y + HEADER_H - 6, e.w, 6).fill(e.color);

  // Nombre de la tabla
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11)
    .text(name, e.x + 10, e.y + 9, { width: e.w - 20, align: 'center' });

  // Columnas
  let cy = e.y + HEADER_H + 5;
  e.cols.forEach(([keyType, colName, dataType], idx) => {
    if (idx % 2 === 1) {
      doc.rect(e.x + 1, cy - 2, e.w - 2, ROW_H).fill('#f8fafc');
    }
    if (keyType) {
      const badgeBg = keyType === 'PK' ? '#fef3c7' : keyType === 'FK' ? '#dbeafe' : '#f1f5f9';
      const badgeFg = keyType === 'PK' ? '#b45309' : keyType === 'FK' ? '#1d4ed8' : '#475569';
      doc.roundedRect(e.x + 8, cy, 24, 14, 3).fill(badgeBg);
      doc.fillColor(badgeFg).font('Helvetica-Bold').fontSize(7.5)
        .text(keyType, e.x + 8, cy + 3, { width: 24, align: 'center' });
    }
    doc.fillColor('#0f172a').font(keyType === 'PK' ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.2)
      .text(colName, e.x + 38, cy + 2);
    doc.fillColor('#64748b').font('Helvetica').fontSize(8.2)
      .text(dataType, e.x + e.w - 115, cy + 2.5, { width: 106, align: 'right' });
    cy += ROW_H;
  });
});

// Pie de página con resumen de objetos de BD II
doc.rect(0, H - 44, W, 44).fill('#0f172a');
doc.fillColor('#94a3b8').font('Helvetica').fontSize(10.5)
  .text('Objetos Programables Integrados:  Vistas: vw_solicitudes_pendientes, vw_historial_movimientos_bancarios, vw_reporte_general_plataforma   |   Funciones: fn_calcular_valor_prestamo(), fn_calcular_reparticion_inversor()   |   Procedimientos TCL: sp_aprobar_prestamo(), sp_pagar_cuota()', 45, H - 27);

doc.end();
stream.on('finish', () => {
  console.log('ER Diagram PDF generated:', outPath, 'bytes:', fs.statSync(outPath).size);
});
