const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

const OUT_PDF = path.join(__dirname, 'DIAGRAMA_ER_CHEN_P2P.pdf');

// Whiteboard landscape proportions matching Canva reference (DAHY3Q5_KQ4)
const W = 3300;
const H = 2000;

const doc = new PDFDocument({
  size: [W, H],
  margin: 0,
  info: {
    Title: 'Diagrama Entidad-Relacion (Chen) - Base de Datos P2P BD2',
    Author: 'NexusP2P - Base de Datos II',
  },
});

doc.pipe(fs.createWriteStream(OUT_PDF));

// Palette matched pixel-for-pixel to reference Canva whiteboard
const COLORS = {
  bg: '#FFFFFF',
  entityFill: '#1B388B',      // Deep navy blue entity rectangles
  entityText: '#FFFFFF',
  diamondFill: '#9BF6C6',     // Mint green relationship diamonds
  diamondText: '#0F172A',
  relLine: '#5A6577',         // Charcoal gray entity-relationship connectors
  attrLine: '#5CE1E6',        // Bright cyan/turquoise attribute connectors
  attrFill: '#FFFFFF',
  attrStroke: '#CBD5E1',
  attrText: '#1E293B',
  cardText: '#0F172A',
  titleText: '#0F172A',
  subText: '#475569',
};

// Background
doc.rect(0, 0, W, H).fill(COLORS.bg);

// Subtle top-left title & legend (clean, unobtrusive)
doc.font('Helvetica-Bold').fontSize(26).fillColor(COLORS.titleText)
  .text('DIAGRAMA ENTIDAD-RELACIÓN (NOTACIÓN CHEN) — BASE DE DATOS P2P (p2p_prestamos_bd2)', 60, 42);
doc.font('Helvetica').fontSize(15).fillColor(COLORS.subText)
  .text('14 Entidades • Claves Primarias subrayadas • Cardinalidades (1, N, 0,N, 1,N)', 60, 76);

// Legend top-right
(function drawLegend() {
  const lx = W - 760;
  const ly = 48;
  // Entity sample
  doc.rect(lx, ly, 86, 28).fill(COLORS.entityFill);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#FFFFFF').text('ENTIDAD', lx, ly + 8, { width: 86, align: 'center' });
  // Diamond sample
  const dx = lx + 150;
  const dy = ly + 14;
  doc.save().moveTo(dx, dy - 18).lineTo(dx + 34, dy).lineTo(dx, dy + 18).lineTo(dx - 34, dy).closePath().fill(COLORS.diamondFill).restore();
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.diamondText).text('Relación', dx - 30, dy - 5, { width: 60, align: 'center' });
  // Attribute sample
  const ax = lx + 270;
  doc.save().lineWidth(1.3).ellipse(ax, dy, 48, 14).fillAndStroke(COLORS.attrFill, COLORS.attrStroke).restore();
  doc.font('Helvetica').fontSize(10).fillColor(COLORS.attrText).text('atributo', ax - 44, dy - 5, { width: 88, align: 'center' });
  // PK sample
  const px = lx + 400;
  doc.save().lineWidth(1.3).ellipse(px, dy, 54, 14).fillAndStroke(COLORS.attrFill, COLORS.attrStroke).restore();
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.attrText).text('id_pk', px - 48, dy - 5, { width: 96, align: 'center', underline: true });
  doc.font('Helvetica').fontSize(12).fillColor(COLORS.subText).text('= Clave Primaria (PK)', px + 62, dy - 6);
})();

// =========================================================================
// HELPERS: Rounded orthogonal paths, Entities, Diamonds, Attributes
// =========================================================================

function drawRoundedPath(pts, color, lineWidth = 2.6, radius = 14) {
  if (pts.length < 2) return;
  doc.save();
  doc.strokeColor(color).lineWidth(lineWidth).lineJoin('round').lineCap('round');
  doc.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const v1x = p0[0] - p1[0];
    const v1y = p0[1] - p1[1];
    const v2x = p2[0] - p1[0];
    const v2y = p2[1] - p1[1];
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    const r = Math.min(radius, len1 / 2, len2 / 2);
    if (r < 1) {
      doc.lineTo(p1[0], p1[1]);
      continue;
    }
    const startX = p1[0] + (v1x / len1) * r;
    const startY = p1[1] + (v1y / len1) * r;
    const endX = p1[0] + (v2x / len2) * r;
    const endY = p1[1] + (v2y / len2) * r;
    doc.lineTo(startX, startY);
    doc.quadraticCurveTo(p1[0], p1[1], endX, endY);
  }
  const last = pts[pts.length - 1];
  doc.lineTo(last[0], last[1]);
  doc.stroke();
  doc.restore();
}

function drawCardinality(x, y, text, isRole = false) {
  doc.save();
  if (isRole) {
    // Small white pill behind role label so it reads cleanly over any line
    const tw = doc.font('Helvetica-Oblique').fontSize(12).widthOfString(text) + 12;
    doc.rect(x - tw / 2, y - 9, tw, 18).fill('#FFFFFF');
    doc.font('Helvetica-Oblique').fontSize(12).fillColor('#334155')
      .text(text, x - tw / 2, y - 6, { width: tw, align: 'center' });
  } else {
    const tw = doc.font('Helvetica-Bold').fontSize(13).widthOfString(text) + 8;
    doc.rect(x - tw / 2, y - 9, tw, 18).fill('#FFFFFF');
    doc.font('Helvetica-Bold').fontSize(13).fillColor(COLORS.cardText)
      .text(text, x - tw / 2, y - 6, { width: tw, align: 'center' });
  }
  doc.restore();
}

// Entities registry
const ENTITIES = {
  ROL: { x: 260, y: 310, w: 170, h: 54 },
  NIVEL_RIESGO: { x: 260, y: 820, w: 195, h: 54 },
  METODO_PAGO_PLATAFORMA: { x: 280, y: 1560, w: 265, h: 54 },

  BILLETERA: { x: 960, y: 310, w: 185, h: 54 },
  USUARIO: { x: 960, y: 820, w: 185, h: 54 },
  METODO_PAGO_USUARIO: { x: 960, y: 1560, w: 245, h: 54 },

  MOVIMIENTO_BILLETERA: { x: 1720, y: 260, w: 255, h: 54 },
  INVERSION_FONDEO: { x: 1720, y: 780, w: 225, h: 54 },
  PRESTAMO: { x: 1720, y: 1360, w: 190, h: 54 },

  LIQUIDACION_INVERSOR: { x: 2460, y: 420, w: 245, h: 54 },
  CUOTA: { x: 2420, y: 1360, w: 175, h: 54 },
  MORA_PENALIZACION: { x: 2420, y: 1770, w: 235, h: 54 },

  PAGO: { x: 2960, y: 820, w: 170, h: 54 },
  DETALLE_PAGO: { x: 2960, y: 1480, w: 195, h: 54 },
};

// Diamonds registry
const DIAMONDS = {
  Asigna: { x: 610, y: 490, label: 'Asigna', rx: 56, ry: 44 },
  Clasifica: { x: 610, y: 820, label: 'Clasifica', rx: 60, ry: 44 },
  Posee: { x: 960, y: 555, label: 'Posee', rx: 54, ry: 42 },
  Registra: { x: 1340, y: 285, label: 'Registra', rx: 58, ry: 44 },
  Afilia: { x: 960, y: 1185, label: 'Afilia', rx: 54, ry: 42 },
  Habilita: { x: 625, y: 1560, label: 'Habilita', rx: 58, ry: 44 },

  Invierte: { x: 1340, y: 780, label: 'Invierte', rx: 58, ry: 44 },
  Solicita: { x: 1340, y: 1135, label: 'Solicita', rx: 58, ry: 44 },
  Fondea: { x: 1720, y: 1065, label: 'Fondea', rx: 58, ry: 44 },

  Programa: { x: 2070, y: 1360, label: 'Programa', rx: 62, ry: 44 },
  Genera: { x: 2420, y: 1565, label: 'Genera', rx: 56, ry: 42 },

  Liquida: { x: 2090, y: 420, label: 'Recibe', rx: 56, ry: 42 },
  Origina: { x: 2770, y: 600, label: 'Origina', rx: 58, ry: 44 },
  Paga: { x: 2360, y: 985, label: 'Recibe\npago', rx: 60, ry: 46 },

  Desglosa: { x: 2960, y: 1150, label: 'Desglosa', rx: 62, ry: 44 },
  Amortiza: { x: 2710, y: 1360, label: 'Se amortiza', rx: 66, ry: 44 },
  Cancela: { x: 2710, y: 1725, label: 'Cancela', rx: 58, ry: 42 },
};

// =========================================================================
// 1. ATTRIBUTES DEFINITION (explicitly positioned around each entity to avoid ALL collisions)
// Format: { entity, label, pk?, dx, dy, side }
// =========================================================================

const ATTRIBUTES = [
  // ROL (x:260, y:310)
  { e: 'ROL', label: 'id_rol', pk: true, dx: -115, dy: -85, side: 'top' },
  { e: 'ROL', label: 'nombre_rol', dx: 95, dy: -85, side: 'top' },
  { e: 'ROL', label: 'descripcion', dx: -135, dy: 85, side: 'bottom' },

  // NIVEL_RIESGO (x:260, y:820)
  { e: 'NIVEL_RIESGO', label: 'id_riesgo', pk: true, dx: -115, dy: -88, side: 'top' },
  { e: 'NIVEL_RIESGO', label: 'nombre_nivel', dx: 100, dy: -88, side: 'top' },
  { e: 'NIVEL_RIESGO', label: 'tasa_interes_base', dx: -135, dy: 85, side: 'bottom' },
  { e: 'NIVEL_RIESGO', label: 'tasa_mora_diaria', dx: 95, dy: 85, side: 'bottom' },
  { e: 'NIVEL_RIESGO', label: 'limite_credito_max', dx: -20, dy: 140, side: 'bottom' },

  // METODO_PAGO_PLATAFORMA (x:280, y:1560)
  { e: 'METODO_PAGO_PLATAFORMA', label: 'id_metodo_plataforma', pk: true, dx: -135, dy: -98, side: 'top' },
  { e: 'METODO_PAGO_PLATAFORMA', label: 'nombre_metodo', dx: 105, dy: -98, side: 'top' },
  { e: 'METODO_PAGO_PLATAFORMA', label: 'tipo_canal', dx: -150, dy: -152, side: 'top' },
  { e: 'METODO_PAGO_PLATAFORMA', label: 'proveedor_procesador', dx: 90, dy: -152, side: 'top' },
  { e: 'METODO_PAGO_PLATAFORMA', label: 'moneda', dx: -145, dy: 92, side: 'bottom' },
  { e: 'METODO_PAGO_PLATAFORMA', label: 'tasa_cambio_usd', dx: 55, dy: 92, side: 'bottom' },
  { e: 'METODO_PAGO_PLATAFORMA', label: 'comision_pasarela_pct', dx: -40, dy: 148, side: 'bottom' },

  // BILLETERA (x:960, y:310)
  { e: 'BILLETERA', label: 'id_billetera', pk: true, dx: -145, dy: -92, side: 'top' },
  { e: 'BILLETERA', label: 'id_usuario', dx: 35, dy: -92, side: 'top' },
  { e: 'BILLETERA', label: 'moneda', dx: 175, dy: -92, side: 'top' },
  { e: 'BILLETERA', label: 'saldo_disponible', dx: -145, dy: -148, side: 'top' },
  { e: 'BILLETERA', label: 'saldo_comprometido', dx: 75, dy: -148, side: 'top' },
  { e: 'BILLETERA', label: 'estado_billetera', dx: 175, dy: 72, side: 'bottom' },

  // USUARIO (x:960, y:820)
  { e: 'USUARIO', label: 'id_usuario', pk: true, dx: -150, dy: -92, side: 'top' },
  { e: 'USUARIO', label: 'cedula_rif', dx: -175, dy: -148, side: 'top' },
  { e: 'USUARIO', label: 'nombre_completo', dx: 150, dy: -92, side: 'top' },
  { e: 'USUARIO', label: 'email', dx: 175, dy: -148, side: 'top' },
  { e: 'USUARIO', label: 'id_rol', dx: -165, dy: 82, side: 'bottom' },
  { e: 'USUARIO', label: 'id_riesgo', dx: -165, dy: 136, side: 'bottom' },
  { e: 'USUARIO', label: 'estado_kyc', dx: 165, dy: 82, side: 'bottom' },
  { e: 'USUARIO', label: 'fecha_registro', dx: 165, dy: 136, side: 'bottom' },

  // METODO_PAGO_USUARIO (x:960, y:1560)
  { e: 'METODO_PAGO_USUARIO', label: 'id_metodo_usuario', pk: true, dx: -155, dy: -92, side: 'top' },
  { e: 'METODO_PAGO_USUARIO', label: 'id_usuario', dx: 145, dy: -92, side: 'top' },
  { e: 'METODO_PAGO_USUARIO', label: 'id_metodo_plataforma', dx: 165, dy: -148, side: 'top' },
  { e: 'METODO_PAGO_USUARIO', label: 'identificador_ct', dx: -150, dy: 92, side: 'bottom' },
  { e: 'METODO_PAGO_USUARIO', label: 'titular_cuenta', dx: 55, dy: 92, side: 'bottom' },
  { e: 'METODO_PAGO_USUARIO', label: 'es_predeterminado', dx: -120, dy: 148, side: 'bottom' },
  { e: 'METODO_PAGO_USUARIO', label: 'activo', dx: 95, dy: 148, side: 'bottom' },

  // MOVIMIENTO_BILLETERA (x:1720, y:260)
  { e: 'MOVIMIENTO_BILLETERA', label: 'id_movimiento', pk: true, dx: -210, dy: -92, side: 'top' },
  { e: 'MOVIMIENTO_BILLETERA', label: 'id_billetera', dx: -55, dy: -92, side: 'top' },
  { e: 'MOVIMIENTO_BILLETERA', label: 'tipo_movimiento', dx: 105, dy: -92, side: 'top' },
  { e: 'MOVIMIENTO_BILLETERA', label: 'categoria', dx: 250, dy: -92, side: 'top' },
  { e: 'MOVIMIENTO_BILLETERA', label: 'monto', dx: -180, dy: -148, side: 'top' },
  { e: 'MOVIMIENTO_BILLETERA', label: 'saldo_anterior', dx: -20, dy: -148, side: 'top' },
  { e: 'MOVIMIENTO_BILLETERA', label: 'saldo_posterior', dx: 155, dy: -148, side: 'top' },
  { e: 'MOVIMIENTO_BILLETERA', label: 'referencia_movimiento', dx: -145, dy: 88, side: 'bottom' },
  { e: 'MOVIMIENTO_BILLETERA', label: 'descripcion', dx: 55, dy: 88, side: 'bottom' },
  { e: 'MOVIMIENTO_BILLETERA', label: 'fecha_movimiento', dx: 215, dy: 88, side: 'bottom' },

  // INVERSION_FONDEO (x:1720, y:780)
  { e: 'INVERSION_FONDEO', label: 'id_inversion', pk: true, dx: -180, dy: -92, side: 'top' },
  { e: 'INVERSION_FONDEO', label: 'id_prestamo', dx: -25, dy: -92, side: 'top' },
  { e: 'INVERSION_FONDEO', label: 'id_inversionista', dx: 145, dy: -92, side: 'top' },
  { e: 'INVERSION_FONDEO', label: 'monto_invertido', dx: -165, dy: -148, side: 'top' },
  { e: 'INVERSION_FONDEO', label: 'porcentaje_participacion', dx: 55, dy: -148, side: 'top' },
  { e: 'INVERSION_FONDEO', label: 'capital_recuperado', dx: -175, dy: 86, side: 'bottom' },
  { e: 'INVERSION_FONDEO', label: 'interes_recibido_acum', dx: 175, dy: 86, side: 'bottom' },
  { e: 'INVERSION_FONDEO', label: 'mora_recibida_acum', dx: -175, dy: 140, side: 'bottom' },
  { e: 'INVERSION_FONDEO', label: 'estado_inversion', dx: 175, dy: 140, side: 'bottom' },

  // PRESTAMO (x:1720, y:1360)
  { e: 'PRESTAMO', label: 'id_prestamo', pk: true, dx: -175, dy: -88, side: 'top' },
  { e: 'PRESTAMO', label: 'id_prestatario', dx: 175, dy: -88, side: 'top' },
  { e: 'PRESTAMO', label: 'proposito', dx: -185, dy: -144, side: 'top' },
  { e: 'PRESTAMO', label: 'monto_solicitado', dx: 185, dy: -144, side: 'top' },
  { e: 'PRESTAMO', label: 'monto_fondeado', dx: -200, dy: 88, side: 'bottom' },
  { e: 'PRESTAMO', label: 'tasa_aplicada', dx: -30, dy: 88, side: 'bottom' },
  { e: 'PRESTAMO', label: 'comision_porcentaje', dx: 155, dy: 88, side: 'bottom' },
  { e: 'PRESTAMO', label: 'plazo_cuotas', dx: -215, dy: 144, side: 'bottom' },
  { e: 'PRESTAMO', label: 'monto_total_prestamo', dx: -30, dy: 144, side: 'bottom' },
  { e: 'PRESTAMO', label: 'saldo_pendiente_prestamo', dx: 175, dy: 144, side: 'bottom' },
  { e: 'PRESTAMO', label: 'estado_prestamo', dx: -25, dy: 200, side: 'bottom' },

  // LIQUIDACION_INVERSOR (x:2460, y:420)
  { e: 'LIQUIDACION_INVERSOR', label: 'id_liquidacion', pk: true, dx: -185, dy: -92, side: 'top' },
  { e: 'LIQUIDACION_INVERSOR', label: 'id_pago', dx: -30, dy: -92, side: 'top' },
  { e: 'LIQUIDACION_INVERSOR', label: 'id_inversion', dx: 130, dy: -92, side: 'top' },
  { e: 'LIQUIDACION_INVERSOR', label: 'capital_recibido', dx: -145, dy: -148, side: 'top' },
  { e: 'LIQUIDACION_INVERSOR', label: 'interes_recibido', dx: 65, dy: -148, side: 'top' },
  { e: 'LIQUIDACION_INVERSOR', label: 'mora_recibida', dx: -155, dy: 88, side: 'bottom' },
  { e: 'LIQUIDACION_INVERSOR', label: 'comision_retenida', dx: 40, dy: 88, side: 'bottom' },
  { e: 'LIQUIDACION_INVERSOR', label: 'monto_neto_acreditado', dx: -50, dy: 144, side: 'bottom' },

  // CUOTA (x:2420, y:1360)
  { e: 'CUOTA', label: 'id_cuota', pk: true, dx: -135, dy: -92, side: 'top' },
  { e: 'CUOTA', label: 'id_prestamo', dx: 35, dy: -92, side: 'top' },
  { e: 'CUOTA', label: 'num_cuota', dx: 175, dy: -92, side: 'top' },
  { e: 'CUOTA', label: 'fecha_vencimiento', dx: -135, dy: -148, side: 'top' },
  { e: 'CUOTA', label: 'capital_cuota', dx: 55, dy: -148, side: 'top' },
  { e: 'CUOTA', label: 'interes_cuota', dx: -175, dy: 84, side: 'bottom' },
  { e: 'CUOTA', label: 'monto_total_cuota', dx: -175, dy: 138, side: 'bottom' },
  { e: 'CUOTA', label: 'estado_cuota', dx: 165, dy: 84, side: 'bottom' },

  // MORA_PENALIZACION (x:2420, y:1770)
  { e: 'MORA_PENALIZACION', label: 'id_mora', pk: true, dx: -190, dy: -75, side: 'top' },
  { e: 'MORA_PENALIZACION', label: 'id_cuota', dx: 185, dy: -75, side: 'top' },
  { e: 'MORA_PENALIZACION', label: 'dias_atraso', dx: -215, dy: 88, side: 'bottom' },
  { e: 'MORA_PENALIZACION', label: 'tasa_mora_diaria_aplicada', dx: -10, dy: 88, side: 'bottom' },
  { e: 'MORA_PENALIZACION', label: 'monto_mora_generada', dx: 205, dy: 88, side: 'bottom' },
  { e: 'MORA_PENALIZACION', label: 'monto_mora_pagada', dx: -105, dy: 144, side: 'bottom' },
  { e: 'MORA_PENALIZACION', label: 'estado_mora', dx: 115, dy: 144, side: 'bottom' },

  // PAGO (x:2960, y:820)
  { e: 'PAGO', label: 'id_pago', pk: true, dx: -100, dy: -92, side: 'top' },
  { e: 'PAGO', label: 'id_prestamo', dx: 85, dy: -92, side: 'top' },
  { e: 'PAGO', label: 'id_usuario_pagador', dx: -85, dy: -148, side: 'top' },
  { e: 'PAGO', label: 'id_metodo_usuario', dx: 115, dy: -148, side: 'top' },
  { e: 'PAGO', label: 'monto_total_pagado', dx: 175, dy: -35, side: 'right' },
  { e: 'PAGO', label: 'referencia_tx', dx: 175, dy: 25, side: 'right' },
  { e: 'PAGO', label: 'tipo_abono', dx: 165, dy: 88, side: 'bottom' },
  { e: 'PAGO', label: 'estado_verif', dx: 165, dy: 144, side: 'bottom' },

  // DETALLE_PAGO (x:2960, y:1480)
  { e: 'DETALLE_PAGO', label: 'id_detalle_pago', pk: true, dx: 185, dy: -75, side: 'right' },
  { e: 'DETALLE_PAGO', label: 'id_pago', dx: 185, dy: -18, side: 'right' },
  { e: 'DETALLE_PAGO', label: 'nro_renglon', dx: 185, dy: 38, side: 'right' },
  { e: 'DETALLE_PAGO', label: 'tipo_renglon', dx: -145, dy: 96, side: 'bottom' },
  { e: 'DETALLE_PAGO', label: 'id_cuota', dx: 35, dy: 96, side: 'bottom' },
  { e: 'DETALLE_PAGO', label: 'id_mora', dx: 175, dy: 96, side: 'bottom' },
  { e: 'DETALLE_PAGO', label: 'monto_renglon', dx: 15, dy: 152, side: 'bottom' },
];

// =========================================================================
// 2. DRAW ATTRIBUTE CYAN LINES FIRST (behind ovals and entities)
// =========================================================================
ATTRIBUTES.forEach((a) => {
  const ent = ENTITIES[a.e];
  const ax = ent.x + a.dx;
  const ay = ent.y + a.dy;

  let anchorX = ent.x;
  let anchorY = ent.y;
  let midPts = [];

  if (a.side === 'top') {
    anchorX = ent.x + Math.max(-ent.w * 0.36, Math.min(ent.w * 0.36, a.dx * 0.4));
    anchorY = ent.y - ent.h / 2;
    const midY = anchorY - Math.min(26, Math.abs(ay - anchorY) * 0.45);
    midPts = [[anchorX, anchorY], [anchorX, midY], [ax, midY], [ax, ay]];
  } else if (a.side === 'bottom') {
    anchorX = ent.x + Math.max(-ent.w * 0.36, Math.min(ent.w * 0.36, a.dx * 0.4));
    anchorY = ent.y + ent.h / 2;
    const midY = anchorY + Math.min(26, Math.abs(ay - anchorY) * 0.45);
    midPts = [[anchorX, anchorY], [anchorX, midY], [ax, midY], [ax, ay]];
  } else if (a.side === 'right') {
    anchorX = ent.x + ent.w / 2;
    anchorY = ent.y + Math.max(-ent.h * 0.35, Math.min(ent.h * 0.35, a.dy * 0.3));
    const midX = anchorX + 28;
    midPts = [[anchorX, anchorY], [midX, anchorY], [midX, ay], [ax, ay]];
  }

  drawRoundedPath(midPts, COLORS.attrLine, 1.9, 10);
});

// =========================================================================
// 3. DRAW ENTITY-TO-RELATIONSHIP CONNECTORS (charcoal gray rounded lines)
// =========================================================================
const RELATION_LINKS = [
  // ROL --(1)-- Asigna --(N)-- USUARIO
  {
    pts: [[ENTITIES.ROL.x + ENTITIES.ROL.w / 2, ENTITIES.ROL.y], [610, ENTITIES.ROL.y], [610, 490]],
    card: { x: 470, y: ENTITIES.ROL.y - 16, text: '1' },
  },
  {
    pts: [[610, 490], [610, 795], [ENTITIES.USUARIO.x - ENTITIES.USUARIO.w / 2, 795]],
    card: { x: 755, y: 778, text: 'N' },
  },

  // NIVEL_RIESGO --(1)-- Clasifica --(N)-- USUARIO
  {
    pts: [[ENTITIES.NIVEL_RIESGO.x + ENTITIES.NIVEL_RIESGO.w / 2, ENTITIES.NIVEL_RIESGO.y], [610, 820]],
    card: { x: 465, y: 804, text: '1' },
  },
  {
    pts: [[610, 820], [ENTITIES.USUARIO.x - ENTITIES.USUARIO.w / 2, 820]],
    card: { x: 765, y: 838, text: 'N' },
  },

  // USUARIO --(1)-- Posee --(1)-- BILLETERA
  {
    pts: [[ENTITIES.USUARIO.x, ENTITIES.USUARIO.y - ENTITIES.USUARIO.h / 2], [960, 555]],
    card: { x: 940, y: 695, text: '1' },
  },
  {
    pts: [[960, 555], [ENTITIES.BILLETERA.x, ENTITIES.BILLETERA.y + ENTITIES.BILLETERA.h / 2]],
    card: { x: 940, y: 425, text: '1' },
  },

  // BILLETERA --(1)-- Registra --(0,N)-- MOVIMIENTO_BILLETERA
  {
    pts: [[ENTITIES.BILLETERA.x + ENTITIES.BILLETERA.w / 2, ENTITIES.BILLETERA.y], [1340, ENTITIES.BILLETERA.y], [1340, 285]],
    card: { x: 1180, y: 294, text: '1' },
  },
  {
    pts: [[1340, 285], [1340, ENTITIES.MOVIMIENTO_BILLETERA.y], [ENTITIES.MOVIMIENTO_BILLETERA.x - ENTITIES.MOVIMIENTO_BILLETERA.w / 2, ENTITIES.MOVIMIENTO_BILLETERA.y]],
    card: { x: 1495, y: 244, text: '0,N' },
  },

  // USUARIO --(1)-- Afilia --(0,N)-- METODO_PAGO_USUARIO
  {
    pts: [[ENTITIES.USUARIO.x, ENTITIES.USUARIO.y + ENTITIES.USUARIO.h / 2], [960, 1185]],
    card: { x: 938, y: 1015, text: '1' },
  },
  {
    pts: [[960, 1185], [ENTITIES.METODO_PAGO_USUARIO.x, ENTITIES.METODO_PAGO_USUARIO.y - ENTITIES.METODO_PAGO_USUARIO.h / 2]],
    card: { x: 932, y: 1365, text: '0,N' },
  },

  // METODO_PAGO_PLATAFORMA --(1)-- Habilita --(0,N)-- METODO_PAGO_USUARIO
  {
    pts: [[ENTITIES.METODO_PAGO_PLATAFORMA.x + ENTITIES.METODO_PAGO_PLATAFORMA.w / 2, ENTITIES.METODO_PAGO_PLATAFORMA.y], [625, 1560]],
    card: { x: 495, y: 1543, text: '1' },
  },
  {
    pts: [[625, 1560], [ENTITIES.METODO_PAGO_USUARIO.x - ENTITIES.METODO_PAGO_USUARIO.w / 2, 1560]],
    card: { x: 760, y: 1543, text: '0,N' },
  },

  // USUARIO (Inversionista) --(1)-- Invierte --(0,N)-- INVERSION_FONDEO
  {
    pts: [[ENTITIES.USUARIO.x + ENTITIES.USUARIO.w / 2, 805], [1165, 805], [1165, 780], [1340, 780]],
    card: { x: 1225, y: 763, text: '1' },
    role: { x: 1110, y: 805, text: 'Inversionista' },
  },
  {
    pts: [[1340, 780], [ENTITIES.INVERSION_FONDEO.x - ENTITIES.INVERSION_FONDEO.w / 2, 780]],
    card: { x: 1500, y: 763, text: '0,N' },
  },

  // USUARIO (Prestatario) --(1)-- Solicita --(0,N)-- PRESTAMO
  {
    pts: [[ENTITIES.USUARIO.x + ENTITIES.USUARIO.w / 2, 835], [1220, 835], [1220, 1135], [1340, 1135]],
    card: { x: 1255, y: 1118, text: '1' },
    role: { x: 1125, y: 835, text: 'Prestatario' },
  },
  {
    pts: [[1340, 1135], [1485, 1135], [1485, 1360], [ENTITIES.PRESTAMO.x - ENTITIES.PRESTAMO.w / 2, 1360]],
    card: { x: 1545, y: 1343, text: '0,N' },
  },

  // PRESTAMO --(1)-- Fondea --(0,N)-- INVERSION_FONDEO
  {
    pts: [[ENTITIES.PRESTAMO.x, ENTITIES.PRESTAMO.y - ENTITIES.PRESTAMO.h / 2], [1720, 1065]],
    card: { x: 1700, y: 1205, text: '1' },
  },
  {
    pts: [[1720, 1065], [ENTITIES.INVERSION_FONDEO.x, ENTITIES.INVERSION_FONDEO.y + ENTITIES.INVERSION_FONDEO.h / 2]],
    card: { x: 1692, y: 955, text: '0,N' },
  },

  // PRESTAMO --(1)-- Programa --(1,N)-- CUOTA
  {
    pts: [[ENTITIES.PRESTAMO.x + ENTITIES.PRESTAMO.w / 2, 1360], [2070, 1360]],
    card: { x: 1920, y: 1343, text: '1' },
  },
  {
    pts: [[2070, 1360], [ENTITIES.CUOTA.x - ENTITIES.CUOTA.w / 2, 1360]],
    card: { x: 2230, y: 1343, text: '1,N' },
  },

  // CUOTA --(1)-- Genera --(0,N)-- MORA_PENALIZACION
  {
    pts: [[ENTITIES.CUOTA.x, ENTITIES.CUOTA.y + ENTITIES.CUOTA.h / 2], [2420, 1565]],
    card: { x: 2442, y: 1470, text: '1' },
  },
  {
    pts: [[2420, 1565], [ENTITIES.MORA_PENALIZACION.x, ENTITIES.MORA_PENALIZACION.y - ENTITIES.MORA_PENALIZACION.h / 2]],
    card: { x: 2448, y: 1675, text: '0,N' },
  },

  // INVERSION_FONDEO --(1)-- Liquida (Recibe) --(0,N)-- LIQUIDACION_INVERSOR
  {
    pts: [[ENTITIES.INVERSION_FONDEO.x + ENTITIES.INVERSION_FONDEO.w / 2, 765], [2090, 765], [2090, 420]],
    card: { x: 2068, y: 590, text: '1' },
  },
  {
    pts: [[2090, 420], [ENTITIES.LIQUIDACION_INVERSOR.x - ENTITIES.LIQUIDACION_INVERSOR.w / 2, 420]],
    card: { x: 2245, y: 403, text: '0,N' },
  },

  // PAGO --(1)-- Origina --(1,N)-- LIQUIDACION_INVERSOR
  {
    pts: [[ENTITIES.PAGO.x - ENTITIES.PAGO.w / 2, 800], [2770, 800], [2770, 600]],
    card: { x: 2790, y: 720, text: '1' },
  },
  {
    pts: [[2770, 600], [2770, 420], [ENTITIES.LIQUIDACION_INVERSOR.x + ENTITIES.LIQUIDACION_INVERSOR.w / 2, 420]],
    card: { x: 2685, y: 403, text: '1,N' },
  },

  // PRESTAMO --(1)-- Paga (Recibe pago) --(0,N)-- PAGO
  {
    pts: [[ENTITIES.PRESTAMO.x + ENTITIES.PRESTAMO.w / 2, 1335], [2070, 1335], [2070, 985], [2360, 985]],
    card: { x: 2180, y: 968, text: '1' },
  },
  {
    pts: [[2360, 985], [2770, 985], [2770, 835], [ENTITIES.PAGO.x - ENTITIES.PAGO.w / 2, 835]],
    card: { x: 2630, y: 968, text: '0,N' },
  },

  // PAGO --(1)-- Desglosa --(1,N)-- DETALLE_PAGO
  {
    pts: [[ENTITIES.PAGO.x, ENTITIES.PAGO.y + ENTITIES.PAGO.h / 2], [2960, 1150]],
    card: { x: 2936, y: 1005, text: '1' },
  },
  {
    pts: [[2960, 1150], [ENTITIES.DETALLE_PAGO.x, ENTITIES.DETALLE_PAGO.y - ENTITIES.DETALLE_PAGO.h / 2]],
    card: { x: 2928, y: 1320, text: '1,N' },
  },

  // CUOTA --(1)-- Se amortiza --(0,N)-- DETALLE_PAGO
  {
    pts: [[ENTITIES.CUOTA.x + ENTITIES.CUOTA.w / 2, 1360], [2710, 1360]],
    card: { x: 2580, y: 1343, text: '1' },
  },
  {
    pts: [[2710, 1360], [2820, 1360], [2820, 1465], [ENTITIES.DETALLE_PAGO.x - ENTITIES.DETALLE_PAGO.w / 2, 1465]],
    card: { x: 2800, y: 1343, text: '0,N' },
  },

  // MORA_PENALIZACION --(0,1)-- Cancela --(0,N)-- DETALLE_PAGO
  {
    pts: [[ENTITIES.MORA_PENALIZACION.x + ENTITIES.MORA_PENALIZACION.w / 2, 1770], [2710, 1770], [2710, 1725]],
    card: { x: 2625, y: 1753, text: '0,1' },
  },
  {
    pts: [[2710, 1725], [2710, 1495], [ENTITIES.DETALLE_PAGO.x - ENTITIES.DETALLE_PAGO.w / 2, 1495]],
    card: { x: 2775, y: 1515, text: '0,N' },
  },
];

RELATION_LINKS.forEach((link) => {
  drawRoundedPath(link.pts, COLORS.relLine, 2.8, 16);
});

// =========================================================================
// 4. DRAW ATTRIBUTE OVALS
// =========================================================================
ATTRIBUTES.forEach((a) => {
  const ent = ENTITIES[a.e];
  const ax = ent.x + a.dx;
  const ay = ent.y + a.dy;
  const font = a.pk ? 'Helvetica-Bold' : 'Helvetica';
  const tw = doc.font(font).fontSize(11).widthOfString(a.label);
  const rx = Math.max(54, tw / 2 + 16);
  const ry = 16;

  doc.save();
  doc.lineWidth(1.3).ellipse(ax, ay, rx, ry).fillAndStroke(COLORS.attrFill, COLORS.attrStroke);
  doc.font(font).fontSize(11).fillColor(COLORS.attrText)
    .text(a.label, ax - rx + 4, ay - 6, {
      width: (rx - 4) * 2,
      align: 'center',
      underline: Boolean(a.pk),
    });
  doc.restore();
});

// =========================================================================
// 5. DRAW RELATIONSHIP DIAMONDS (Mint green)
// =========================================================================
Object.values(DIAMONDS).forEach((d) => {
  doc.save();
  doc.moveTo(d.x, d.y - d.ry)
    .lineTo(d.x + d.rx, d.y)
    .lineTo(d.x, d.y + d.ry)
    .lineTo(d.x - d.rx, d.y)
    .closePath()
    .fill(COLORS.diamondFill);

  const lines = d.label.split('\n');
  const lineH = 14;
  const startY = d.y - (lines.length * lineH) / 2 + 1;
  doc.font('Helvetica-Bold').fontSize(12).fillColor(COLORS.diamondText);
  lines.forEach((ln, idx) => {
    doc.text(ln, d.x - d.rx + 4, startY + idx * lineH, {
      width: (d.rx - 4) * 2,
      align: 'center',
    });
  });
  doc.restore();
});

// =========================================================================
// 6. DRAW CARDINALITIES & ROLE LABELS (on top of lines)
// =========================================================================
RELATION_LINKS.forEach((link) => {
  if (link.card) drawCardinality(link.card.x, link.card.y, link.card.text, false);
  if (link.role) drawCardinality(link.role.x, link.role.y, link.role.text, true);
});

// =========================================================================
// 7. DRAW ENTITY RECTANGLES (Deep navy blue)
// =========================================================================
Object.entries(ENTITIES).forEach(([name, e]) => {
  doc.save();
  doc.rect(e.x - e.w / 2, e.y - e.h / 2, e.w, e.h).fill(COLORS.entityFill);
  doc.font('Helvetica-Bold').fontSize(13.5).fillColor(COLORS.entityText)
    .text(name, e.x - e.w / 2 + 6, e.y - 7, {
      width: e.w - 12,
      align: 'center',
    });
  doc.restore();
});

doc.end();
console.log('Generated Chen E-R diagram PDF:', OUT_PDF);
