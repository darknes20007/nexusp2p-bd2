let STATE = null;
let CURRENT_USER = null;
let MODO_PAGO_CUOTA = 'TOTAL'; // 'TOTAL' | 'PARCIAL'
let FILTRO_MOV_TIPO = 'TODOS'; // 'TODOS' | 'CREDITO' | 'DEBITO'
let GUIA_USER_PREF = null; // null (auto) | 'open' | 'closed'

// Modal de confirmación reutilizable antes de mover dinero
let _confirmResolver = null;
function pedirConfirmacion({ titulo, subtitulo = '', detalles = [], textoConfirmar = 'Confirmar', peligro = false }) {
  return new Promise((resolve) => {
    _confirmResolver = resolve;
    document.getElementById('confirmModalTitle').textContent = titulo;
    document.getElementById('confirmModalSubtitle').textContent = subtitulo;
    document.getElementById('confirmModalDetails').innerHTML = detalles
      .map(([k, v]) => `<div class="confirm-row"><span class="muted">${k}</span><strong>${v}</strong></div>`)
      .join('');
    const okBtn = document.getElementById('btnConfirmOk');
    okBtn.textContent = textoConfirmar;
    okBtn.className = peligro ? 'btn btn-danger-soft' : 'btn btn-primary';
    document.getElementById('confirmModal').classList.remove('hidden');
  });
}

function cerrarConfirmModal(result) {
  document.getElementById('confirmModal').classList.add('hidden');
  if (_confirmResolver) {
    const fn = _confirmResolver;
    _confirmResolver = null;
    fn(result);
  }
}

document.getElementById('btnConfirmOk').addEventListener('click', () => cerrarConfirmModal(true));
document.getElementById('btnConfirmCancel').addEventListener('click', () => cerrarConfirmModal(false));
document.getElementById('btnConfirmClose').addEventListener('click', () => cerrarConfirmModal(false));
document.getElementById('confirmModal').addEventListener('click', (e) => {
  if (e.target.id === 'confirmModal') cerrarConfirmModal(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !document.getElementById('confirmModal').classList.contains('hidden')) {
    cerrarConfirmModal(false);
  }
});

function fmtMoney(val) {
  return '$' + Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(raw) {
  if (!raw) return '—';
  const s = String(raw).replace('T', ' ').replace('.000Z', '');
  const parts = s.split(' ');
  const dParts = parts[0].split('-');
  if (dParts.length !== 3) return s;
  const fecha = `${dParts[2]}/${dParts[1]}/${dParts[0]}`;
  if (parts[1]) {
    return `${fecha} ${parts[1].slice(0, 5)}`;
  }
  return fecha;
}

function shortName(fullName) {
  return String(fullName || '').split(' (')[0];
}

function plural(n, sing, plur) {
  return `${n} ${Number(n) === 1 ? sing : plur}`;
}

function badge(estado) {
  const labels = {
    PENDIENTE_FONDEO: 'Recaudando fondos',
    FONDEADO_POR_APROBAR: '100% Cubierto · Por desembolsar',
    APROBADO: 'Al día · En pagos',
    EN_MORA: 'Con atraso / Mora',
    SALDADO: 'Saldado',
    CANCELADO: 'Cancelada',
    COMPROMETIDA: 'Reservada (Por desembolsar)',
    ACTIVA: 'Activa cobrando',
    SALDADA: 'Finalizada',
    RETIRADA: 'Retirada por falta de saldo',
    PENDIENTE: 'Pendiente',
    PARCIAL: 'Abono parcial',
    PAGADA: 'Pagada',
    VENCIDA: 'Vencida con mora',
    CREDITO: '+ Entrada',
    DEBITO: '- Salida',
    PAGO_COMPLETO: 'Pago completo',
    ABONO_PARCIAL: 'Abono parcial',
    MORA: 'Mora por atraso',
    CUOTA_INTERES: 'Intereses',
    CUOTA_CAPITAL: 'Capital',
    ADMIN: 'Admin',
    MIXTO: 'Solicitante e Inversor',
    PRESTATARIO: 'Solicitante',
    INVERSIONISTA: 'Inversionista'
  };
  const map = {
    APROBADO: 'tag-blue',
    SALDADO: 'tag-green',
    SALDADA: 'tag-green',
    PAGADA: 'tag-green',
    ACTIVA: 'tag-blue',
    CREDITO: 'tag-green',
    DEBITO: 'tag-red',
    FONDEADO_POR_APROBAR: 'tag-green',
    PENDIENTE_FONDEO: 'tag-amber',
    COMPROMETIDA: 'tag-amber',
    PENDIENTE: 'tag-amber',
    PARCIAL: 'tag-blue',
    EN_MORA: 'tag-red',
    VENCIDA: 'tag-red',
    RETIRADA: 'tag-red',
    MORA: 'tag-red',
    CUOTA_INTERES: 'tag-amber',
    CUOTA_CAPITAL: 'tag-blue',
    PAGO_COMPLETO: 'tag-green',
    ABONO_PARCIAL: 'tag-blue',
    ADMIN: 'tag-slate',
    MIXTO: 'tag-blue',
    PRESTATARIO: 'tag-amber',
    INVERSIONISTA: 'tag-green'
  };
  return `<span class="tag ${map[estado] || 'tag-slate'}">${labels[estado] || estado}</span>`;
}

function showAuthAlert(msg, isError = false) {
  const el = document.getElementById('authAlert');
  el.textContent = msg;
  el.className = `notice ${isError ? 'notice-err' : 'notice-ok'}`;
}

function showAppAlert(msg, isError = false) {
  const el = document.getElementById('appAlert');
  el.textContent = msg;
  el.className = `notice ${isError ? 'notice-err' : 'notice-ok'}`;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  setTimeout(() => {
    el.className = 'notice hidden';
  }, 9000);
}

window.irAPagina = function (pageId) {
  if (pageId === 'page-reportes' && (!CURRENT_USER || CURRENT_USER.nombre_rol !== 'ADMIN')) {
    pageId = 'page-inicio';
  }
  document.querySelectorAll('.nav-link').forEach((n) => n.classList.toggle('active', n.dataset.page === pageId));
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === pageId));
};

document.querySelectorAll('.nav-link').forEach((btn) => {
  btn.addEventListener('click', () => irAPagina(btn.dataset.page));
});

// Sub-tabs de Reportes
document.querySelectorAll('[data-rep-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-rep-tab]').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.rep-panel').forEach((p) => p.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.repTab).classList.remove('hidden');
  });
});

// ==================== LOGIN Y REGISTRO ====================
document.getElementById('btnShowLogin').addEventListener('click', () => {
  document.getElementById('btnShowLogin').classList.add('active');
  document.getElementById('btnShowRegister').classList.remove('active');
  document.getElementById('formLogin').classList.remove('hidden');
  document.getElementById('formRegister').classList.add('hidden');
});

document.getElementById('btnShowRegister').addEventListener('click', () => {
  document.getElementById('btnShowRegister').classList.add('active');
  document.getElementById('btnShowLogin').classList.remove('active');
  document.getElementById('formRegister').classList.remove('hidden');
  document.getElementById('formLogin').classList.add('hidden');
});

async function cargarCuentasDemo() {
  const res = await fetch('/api/auth/cuentas-demo');
  const data = await res.json();
  document.getElementById('demoAccountsList').innerHTML = (data.cuentas || [])
    .map(
      (c) => `
      <button type="button" class="demo-card" onclick="loginDemo('${c.email}')">
        <span class="dc-name">${shortName(c.nombre_completo)}</span>
        <span class="dc-meta">
          <span>${badge(c.nombre_rol)}</span>
          <span>Entrar →</span>
        </span>
      </button>
    `
    )
    .join('');
}

window.loginDemo = async function (email) {
  await iniciarSesion(email, '123456');
};

async function iniciarSesion(identificador, password) {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identificador, password })
  });
  const data = await res.json();
  if (!res.ok) {
    showAuthAlert(data.error, true);
    return;
  }
  CURRENT_USER = data.usuario;
  localStorage.setItem('nexus_p2p_user', JSON.stringify(CURRENT_USER));
  await entrarAPlataforma();
}

document.getElementById('formLogin').addEventListener('submit', async (e) => {
  e.preventDefault();
  await iniciarSesion(
    document.getElementById('loginIdentificador').value,
    document.getElementById('loginPassword').value
  );
});

const TIPOS_DOCUMENTO = [
  { codigo: 'V', etiqueta: 'V - Venezolano' },
  { codigo: 'E', etiqueta: 'E - Extranjero' },
  { codigo: 'J', etiqueta: 'J - Jurídico' },
  { codigo: 'G', etiqueta: 'G - Gubernamental' },
  { codigo: 'P', etiqueta: 'P - Pasaporte' }
];

function soloDigitosInput(el) {
  if (!el) return;
  el.addEventListener('input', () => {
    const limpio = el.value.replace(/\D/g, '').slice(0, 10);
    if (el.value !== limpio) el.value = limpio;
  });
}

function parsearCedulaRif(raw) {
  const txt = String(raw || '').trim().toUpperCase();
  const m = txt.match(/^([VEJGP])[- ]?(\d{1,10})$/);
  if (m) return { tipo: m[1], numero: m[2] };
  return { tipo: 'V', numero: txt.replace(/\D/g, '').slice(0, 10) };
}

function validarYConstruirCedula(tipo, numeroRaw) {
  const tipoLimpio = String(tipo || '').trim().toUpperCase();
  const numLimpio = String(numeroRaw || '').replace(/\D/g, '');
  if (!/^[VEJGP]$/.test(tipoLimpio)) {
    throw new Error('Selecciona un tipo de documento válido (V, E, J, G o P).');
  }
  if (!/^\d{6,10}$/.test(numLimpio)) {
    throw new Error('El número de documento debe contener solo números (entre 6 y 10 dígitos).');
  }
  return `${tipoLimpio}-${numLimpio}`;
}

soloDigitosInput(document.getElementById('regCedulaNum'));

document.getElementById('formRegister').addEventListener('submit', async (e) => {
  e.preventDefault();
  let cedulaRif;
  try {
    cedulaRif = validarYConstruirCedula(
      document.getElementById('regCedulaTipo').value,
      document.getElementById('regCedulaNum').value
    );
  } catch (err) {
    showAuthAlert(err.message, true);
    return;
  }

  const body = {
    nombreCompleto: document.getElementById('regNombre').value,
    cedulaRif,
    idRol: Number(document.getElementById('regRol').value),
    email: document.getElementById('regEmail').value,
    password: document.getElementById('regPassword').value
  };
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) {
    showAuthAlert(data.error, true);
    return;
  }
  CURRENT_USER = data.usuario;
  localStorage.setItem('nexus_p2p_user', JSON.stringify(CURRENT_USER));
  await entrarAPlataforma();
  showAppAlert(`¡Bienvenido/a, ${CURRENT_USER.nombre_completo}! Tu billetera digital ya está activa en $0.00. Ve a "Mi Billetera" para vincular tu primera cuenta y recargar saldo.`);
});

document.getElementById('btnLogout').addEventListener('click', () => {
  CURRENT_USER = null;
  localStorage.removeItem('nexus_p2p_user');
  document.getElementById('appView').classList.add('hidden');
  document.getElementById('authView').classList.remove('hidden');
  document.getElementById('loginPassword').value = '';
  cargarCuentasDemo();
});

async function entrarAPlataforma() {
  document.getElementById('authView').classList.add('hidden');
  document.getElementById('appView').classList.remove('hidden');
  await cargarEstadoGeneral();
}

window.cambiarAUsuarioDemo = async function (idUsuario) {
  const found = STATE.usuarios.find((u) => u.id_usuario === Number(idUsuario));
  if (found) {
    CURRENT_USER = found;
    localStorage.setItem('nexus_p2p_user', JSON.stringify(CURRENT_USER));
    await cargarEstadoGeneral();
    showAppAlert(`Ahora estás viendo y operando la cuenta de ${shortName(found.nombre_completo)} (${found.nombre_rol}).`);
  }
};

// ==================== CARGA PRINCIPAL ====================
async function cargarEstadoGeneral() {
  const res = await fetch('/api/estado-general');
  STATE = await res.json();

  if (CURRENT_USER) {
    const freshUser = STATE.usuarios.find((u) => u.id_usuario === CURRENT_USER.id_usuario);
    if (freshUser) {
      CURRENT_USER = freshUser;
      localStorage.setItem('nexus_p2p_user', JSON.stringify(CURRENT_USER));
    } else if (STATE.usuarios.length > 0) {
      CURRENT_USER = STATE.usuarios[0];
    }
  }

  const isAdmin = CURRENT_USER && CURRENT_USER.nombre_rol === 'ADMIN';
  document.getElementById('navReportes').classList.toggle('hidden', !isAdmin);
  document.getElementById('boxSidebarAdmin').classList.toggle('hidden', !isAdmin);
  if (!isAdmin && document.getElementById('page-reportes').classList.contains('active')) {
    irAPagina('page-inicio');
  }

  renderHeader();
  renderInicioPersonal();
  renderMiBilletera();
  renderMisPrestamosYPagos();
  renderInvertirEnOtros();
  if (isAdmin) {
    renderReportesYGlobal();
    await aplicarFiltrosHistorial();
  }
}

function renderHeader() {
  if (!CURRENT_USER) return;
  const initials = shortName(CURRENT_USER.nombre_completo)
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();
  document.getElementById('userAvatar').textContent = initials || 'U';
  document.getElementById('topUserName').textContent = shortName(CURRENT_USER.nombre_completo);
  document.getElementById('topUserRole').outerHTML = `<span id="topUserRole">${badge(CURRENT_USER.nombre_rol)}</span>`;
  document.getElementById('topUserSub').textContent = `${CURRENT_USER.cedula_rif} · ${CURRENT_USER.nombre_nivel} (Interés ${CURRENT_USER.tasa_interes_base}%)`;
  document.getElementById('topWalletBalance').textContent = fmtMoney(CURRENT_USER.saldo_disponible);

  const comp = Number(CURRENT_USER.saldo_comprometido_calc || 0);
  const resBox = document.getElementById('topReservedBox');
  if (comp > 0) {
    resBox.classList.remove('hidden');
    document.getElementById('topReservedBalance').textContent = fmtMoney(comp);
  } else {
    resBox.classList.add('hidden');
  }

  document.getElementById('quickUserSwitch').innerHTML = STATE.usuarios
    .map(
      (u) =>
        `<option value="${u.id_usuario}" ${u.id_usuario === CURRENT_USER.id_usuario ? 'selected' : ''}>${shortName(u.nombre_completo)} (${u.nombre_rol})</option>`
    )
    .join('');
}

document.getElementById('quickUserSwitch').addEventListener('change', (e) => {
  cambiarAUsuarioDemo(Number(e.target.value));
});

// ==================== 1. PÁGINA INICIO (100% PERSONAL) ====================
function renderInicioPersonal() {
  const uid = CURRENT_USER.id_usuario;
  document.getElementById('inicioWelcomeTitle').textContent = `Hola, ${shortName(CURRENT_USER.nombre_completo)}`;

  const misPrestamos = STATE.prestamos.filter((p) => p.id_prestatario === uid);
  const misInversiones = STATE.inversiones.filter((i) => i.id_inversionista === uid && i.estado_inversion !== 'RETIRADA');
  const misCuentas = STATE.metodosUsuario.filter((m) => m.id_usuario === uid);
  const misMovimientos = STATE.vistas.vw_historial_movimientos_bancarios.filter((m) => m.id_usuario === uid);

  const deudaPendiente = misPrestamos.reduce((acc, p) => acc + (['APROBADO', 'EN_MORA'].includes(p.estado_prestamo) ? Number(p.saldo_pendiente_prestamo) : 0), 0);
  const totalInvertido = misInversiones.reduce((acc, i) => acc + Number(i.monto_invertido), 0);
  const gananciasRecibidas = misInversiones.reduce((acc, i) => acc + Number(i.interes_recibido_acum) + Number(i.mora_recibida_acum), 0);
  const comp = Number(CURRENT_USER.saldo_comprometido_calc || 0);

  // Alertas accionables prioritarias para usuario recurrente
  const alertas = [];
  const misIdsP = new Set(misPrestamos.map((p) => p.id_prestamo));
  const misCuotas = STATE.cuotas.filter((c) => misIdsP.has(c.id_prestamo));
  const cuotaConMora = misCuotas.find((c) => Number(c.mora_pendiente) > 0 && c.estado_cuota !== 'PAGADA');
  if (cuotaConMora) {
    alertas.push(`
      <div class="urgent-banner urgent-red">
        <div><strong>Tienes una cuota con atraso:</strong> Cuota ${cuotaConMora.num_cuota} de «${cuotaConMora.proposito}» acumula <strong>${fmtMoney(cuotaConMora.mora_pendiente)}</strong> de mora.</div>
        <button type="button" class="btn btn-danger-soft btn-sm" onclick="irAPagina('page-prestamos')">Ir a pagar ahora →</button>
      </div>
    `);
  }
  const prestamoListo = misPrestamos.find((p) => ['PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR'].includes(p.estado_prestamo) && Number(p.monto_fondeado) >= Number(p.monto_solicitado));
  if (prestamoListo) {
    alertas.push(`
      <div class="urgent-banner urgent-green">
        <div><strong>¡Tu préstamo «${prestamoListo.proposito}» llegó al 100%!</strong> Ya puedes recibir <strong>${fmtMoney(prestamoListo.monto_solicitado)}</strong> en tu billetera.</div>
        <button type="button" class="btn btn-success btn-sm" onclick="aprobarPrestamo(${prestamoListo.id_prestamo})">Recibir ${fmtMoney(prestamoListo.monto_solicitado)} ahora</button>
      </div>
    `);
  }
  if (!cuotaConMora) {
    const proxCuota = misCuotas.find((c) => c.estado_cuota !== 'PAGADA');
    if (proxCuota) {
      const pend = Number(proxCuota.monto_total_cuota) - Number(proxCuota.monto_abonado_cuota);
      alertas.push(`
        <div class="urgent-banner urgent-blue">
          <div><strong>Próxima cuota pendiente:</strong> Cuota ${proxCuota.num_cuota} de «${proxCuota.proposito}» (vence el ${fmtDate(proxCuota.fecha_vencimiento)}) — Pendiente: <strong>${fmtMoney(pend)}</strong>.</div>
          <button type="button" class="btn btn-outline btn-sm" onclick="irAPagina('page-prestamos')">Pagar cuota →</button>
        </div>
      `);
    }
  }
  if (misCuentas.length === 0 && Number(CURRENT_USER.saldo_disponible) <= 0) {
    alertas.push(`
      <div class="urgent-banner urgent-blue">
        <div><strong>Empieza vinculando una cuenta bancaria:</strong> Así podrás recargar tu billetera y operar en segundos.</div>
        <button type="button" class="btn btn-primary btn-sm" onclick="irAPagina('page-billetera')">Ir a Mi Billetera →</button>
      </div>
    `);
  }

  const alertasBox = document.getElementById('inicioAlertasUrgentes');
  if (alertas.length > 0) {
    alertasBox.classList.remove('hidden');
    alertasBox.innerHTML = alertas.join('');
  } else {
    alertasBox.classList.add('hidden');
    alertasBox.innerHTML = '';
  }

  // Guía de 4 pasos: colapsada automáticamente para usuarios recurrentes (con historial), abierta para nuevos
  const esRecurrente = misMovimientos.length > 0 || misPrestamos.length > 0 || misInversiones.length > 0;
  const mostrarGuia = GUIA_USER_PREF === 'open' ? true : GUIA_USER_PREF === 'closed' ? false : !esRecurrente;
  document.getElementById('journeyStepsBody').classList.toggle('hidden', !mostrarGuia);
  document.getElementById('btnToggleGuia').textContent = mostrarGuia ? 'Ocultar guía' : 'Ver guía rápida (4 pasos)';

  document.getElementById('kpiGrid').innerHTML = `
    <div class="stat-card">
      <small>Disponible en tu Billetera</small>
      <div class="stat-val" style="color:var(--green)">${fmtMoney(CURRENT_USER.saldo_disponible)}</div>
      <div class="stat-sub">${comp > 0 ? `Reservado por desembolsar: ${fmtMoney(comp)}` : 'Libre para usar o retirar'}</div>
    </div>
    <div class="stat-card">
      <small>Tus Préstamos Solicitados</small>
      <div class="stat-val">${plural(misPrestamos.length, 'préstamo', 'préstamos')}</div>
      <div class="stat-sub">${deudaPendiente > 0 ? `Por pagar: ${fmtMoney(deudaPendiente)}` : 'Sin deuda activa por pagar'}</div>
    </div>
    <div class="stat-card">
      <small>Tus Inversiones en Otros</small>
      <div class="stat-val">${fmtMoney(totalInvertido)}</div>
      <div class="stat-sub">Ganancia neta cobrada: +${fmtMoney(gananciasRecibidas)}</div>
    </div>
    <div class="stat-card">
      <small>Tus Cuentas Bancarias</small>
      <div class="stat-val">${plural(misCuentas.length, 'cuenta', 'cuentas')}</div>
      <div class="stat-sub">${misCuentas.length > 0 ? 'Listas para recargar o retirar' : 'Vincula una en Mi Billetera'}</div>
    </div>
  `;

  // Actividad propia combinada
  const itemsPropios = [];
  misPrestamos.forEach((p) => {
    const listo = ['PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR'].includes(p.estado_prestamo) && Number(p.monto_fondeado) >= Number(p.monto_solicitado);
    const yaActivo = ['APROBADO', 'EN_MORA', 'SALDADO'].includes(p.estado_prestamo);
    itemsPropios.push(`
      <div class="list-row">
        <div>
          <strong>Tu préstamo para «${p.proposito}»</strong>
          <div class="muted">${yaActivo ? `Recibiste: ${fmtMoney(p.monto_solicitado)} · Te falta pagar: ${fmtMoney(p.saldo_pendiente_prestamo)}` : `Pedido: ${fmtMoney(p.monto_solicitado)} · Reunido por inversores: ${fmtMoney(p.monto_fondeado)}`}</div>
        </div>
        <div>
          ${listo ? `<button class="btn btn-success btn-sm" onclick="aprobarPrestamo(${p.id_prestamo})">Recibir ${fmtMoney(p.monto_solicitado)}</button>` : badge(p.estado_prestamo)}
        </div>
      </div>
    `);
  });
  misInversiones.forEach((i) => {
    const prest = STATE.prestamos.find((p) => p.id_prestamo === i.id_prestamo);
    const solNom = prest ? shortName(prest.nombre_prestatario) : '';
    itemsPropios.push(`
      <div class="list-row">
        <div>
          <strong>Invertiste ${fmtMoney(i.monto_invertido)} en el préstamo de ${solNom || `#${i.id_prestamo}`}</strong>
          <div class="muted">«${i.proposito}» (${Number(i.porcentaje_participacion).toFixed(0)}% del préstamo)</div>
        </div>
        <div>${badge(i.estado_inversion)}</div>
      </div>
    `);
  });

  document.getElementById('inicioActividadPropia').innerHTML = itemsPropios.length
    ? itemsPropios.slice(0, 5).join('')
    : `<p class="muted">Aún no has pedido préstamos ni invertido. Usa los pasos de arriba para empezar.</p>`;

  document.getElementById('inicioMovimientosList').innerHTML = misMovimientos.length
    ? misMovimientos.slice(0, 5).map((m) => `
        <div class="list-row">
          <div>
            <strong>${m.descripcion}</strong>
            <div class="muted">${fmtDate(m.fecha_movimiento)} · Saldo quedó en ${fmtMoney(m.saldo_posterior)}</div>
          </div>
          <div style="text-align:right">
            ${badge(m.tipo_movimiento)}
            <div><strong>${fmtMoney(m.monto)}</strong></div>
          </div>
        </div>
      `).join('')
    : `<p class="muted">Todavía no tienes movimientos en tu billetera.</p>`;
}

// ==================== 2. MI BILLETERA (100% PERSONAL) ====================
document.getElementById('btnModoDeposito').addEventListener('click', () => {
  document.getElementById('btnModoDeposito').classList.add('active');
  document.getElementById('btnModoRetiro').classList.remove('active');
  document.getElementById('billeteraTipo').value = 'CREDITO';
  document.getElementById('labelCuentaBilletera').firstChild.textContent = '¿Desde cuál de tus cuentas sale el dinero? ';
  document.getElementById('btnSubmitBilletera').textContent = 'Confirmar recarga a mi billetera';
  actualizarFlowBilletera();
});

document.getElementById('btnModoRetiro').addEventListener('click', () => {
  document.getElementById('btnModoRetiro').classList.add('active');
  document.getElementById('btnModoDeposito').classList.remove('active');
  document.getElementById('billeteraTipo').value = 'DEBITO';
  document.getElementById('labelCuentaBilletera').firstChild.textContent = '¿A cuál de tus cuentas enviamos el dinero? ';
  document.getElementById('btnSubmitBilletera').textContent = 'Confirmar retiro hacia mi cuenta';
  actualizarFlowBilletera();
});

function renderMiBilletera() {
  const uid = CURRENT_USER.id_usuario;
  document.getElementById('mpTitularDisplay').textContent = CURRENT_USER.nombre_completo;

  document.getElementById('mpPlataforma').innerHTML = STATE.metodosPlataforma
    .map((mp) => {
      const infoMoneda = mp.moneda === 'USD' ? 'En Dólares (1:1)' : `En ${mp.moneda} (Tasa oficial: ${Number(mp.tasa_cambio_usd).toFixed(2)} ${mp.moneda}/$1 USD)`;
      return `<option value="${mp.id_metodo_plataforma}" data-canal="${mp.tipo_canal}" data-nombre="${mp.nombre_metodo}">${mp.nombre_metodo} — ${infoMoneda}</option>`;
    })
    .join('');

  renderCamposMetodoSegunCanal();

  const misCuentas = STATE.metodosUsuario.filter((m) => m.id_usuario === uid);
  document.getElementById('misCuentasList').innerHTML = misCuentas.length
    ? misCuentas.map((c) => `
        <div class="list-row">
          <div>
            <strong>${c.nombre_metodo}</strong> <span class="tag tag-slate">${c.moneda}</span>
            <div class="muted">Datos: <code>${c.identificador_ct}</code></div>
          </div>
          <div class="btn-group" style="align-items:center">
            <span class="tag tag-green">Activa</span>
            <button type="button" class="btn btn-outline btn-sm" onclick="eliminarMetodoUsuario(${c.id_metodo_usuario})">Quitar</button>
          </div>
        </div>
      `).join('')
    : `<p class="muted">No has registrado ninguna cuenta todavía.</p>`;

  const sinCuentas = misCuentas.length === 0;
  document.getElementById('billeteraSinCuentasNotice').classList.toggle('hidden', !sinCuentas);
  document.getElementById('btnSubmitBilletera').disabled = sinCuentas;

  document.getElementById('billeteraMetodoUsuario').innerHTML = misCuentas.length
    ? misCuentas.map((m) => `<option value="${m.id_metodo_usuario}" data-nombre="${m.nombre_metodo}" data-moneda="${m.moneda}" data-tasa="${m.tasa_cambio_usd}" data-idct="${m.identificador_ct}">${m.nombre_metodo} (${m.moneda}) · ${m.identificador_ct}</option>`).join('')
    : `<option value="">— Primero vincula una cuenta en el Paso 1 —</option>`;

  actualizarFlowBilletera();
  renderTablaMisMovimientos();
}

function renderTablaMisMovimientos() {
  if (!CURRENT_USER || !STATE) return;
  const uid = CURRENT_USER.id_usuario;
  const q = (document.getElementById('filtroMovBuscar')?.value || '').trim().toLowerCase();

  const btnPdf = document.getElementById('btnMiEstadoCuentaPdf');
  if (btnPdf) {
    const tipoQs = FILTRO_MOV_TIPO !== 'TODOS' ? `&tipo=${FILTRO_MOV_TIPO}` : '';
    btnPdf.href = `/api/pdf/mi-estado-cuenta?uid=${uid}${tipoQs}`;
  }

  const misMovs = STATE.vistas.vw_historial_movimientos_bancarios.filter((m) => {
    if (m.id_usuario !== uid) return false;
    if (FILTRO_MOV_TIPO !== 'TODOS' && m.tipo_movimiento !== FILTRO_MOV_TIPO) return false;
    if (q) {
      const hay = `${m.descripcion || ''} ${m.metodo_plataforma || ''} ${m.referencia_movimiento || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  document.querySelector('#tablaMisMovimientos tbody').innerHTML = misMovs.length
    ? misMovs.map((m) => `
        <tr>
          <td>${fmtDate(m.fecha_movimiento)}</td>
          <td>${badge(m.tipo_movimiento)}</td>
          <td><strong>${m.metodo_plataforma}</strong><br/><small class="muted">${m.descripcion}</small></td>
          <td><strong>${fmtMoney(m.monto)}</strong></td>
          <td>${fmtMoney(m.saldo_anterior)} → <strong>${fmtMoney(m.saldo_posterior)}</strong></td>
          <td><a href="/api/pdf/comprobante/movimiento/${m.id_movimiento}" target="_blank" class="btn btn-outline btn-sm">Recibo PDF</a></td>
        </tr>
      `).join('')
    : `<tr><td colspan="6" class="muted">No hay movimientos que coincidan con ese filtro.</td></tr>`;
}

document.getElementById('btnToggleGuia').addEventListener('click', () => {
  const body = document.getElementById('journeyStepsBody');
  const estaOculta = body.classList.contains('hidden');
  GUIA_USER_PREF = estaOculta ? 'open' : 'closed';
  body.classList.toggle('hidden', !estaOculta);
  document.getElementById('btnToggleGuia').textContent = estaOculta ? 'Ocultar guía' : 'Ver guía rápida (4 pasos)';
});

document.querySelectorAll('[data-mov-tipo]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-mov-tipo]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    FILTRO_MOV_TIPO = btn.dataset.movTipo;
    renderTablaMisMovimientos();
  });
});

document.getElementById('filtroMovBuscar').addEventListener('input', renderTablaMisMovimientos);

function actualizarFlowBilletera() {
  const box = document.getElementById('flowBoxBilletera');
  const sel = document.getElementById('billeteraMetodoUsuario');
  const opt = sel.options[sel.selectedIndex];
  const tipo = document.getElementById('billeteraTipo').value;
  const monto = Number(document.getElementById('billeteraMonto').value || 0);
  const saldoActual = Number(CURRENT_USER ? CURRENT_USER.saldo_disponible : 0);

  if (!opt || !opt.value) {
    box.innerHTML = `<div class="flow-note">Agrega una cuenta bancaria tuya a la izquierda para ver el recorrido exacto de tu dinero.</div>`;
    return;
  }

  const nombreMetodo = opt.dataset.nombre;
  const moneda = opt.dataset.moneda;
  const tasa = Number(opt.dataset.tasa || 1);
  const idct = opt.dataset.idct;
  const convTexto = moneda !== 'USD'
    ? `Equivale a <strong>${(monto * tasa).toLocaleString('en-US', { minimumFractionDigits: 2 })} ${moneda}</strong> (tasa plataforma: ${tasa} ${moneda}/USD).`
    : `Operación directa en dólares (USD).`;

  if (tipo === 'CREDITO') {
    const nuevoSaldo = saldoActual + monto;
    box.innerHTML = `
      <div class="flow-title">Ruta de tu dinero (Recarga)</div>
      <div class="flow-route">
        <span class="flow-node">Origen: Tu ${nombreMetodo} (${idct})</span>
        <span class="flow-arrow">──( +${fmtMoney(monto)} )──▶</span>
        <span class="flow-node">Destino: Tu Billetera NexusP2P</span>
      </div>
      <div class="flow-note">${convTexto} Tu saldo disponible pasará de <strong>${fmtMoney(saldoActual)}</strong> a <strong>${fmtMoney(nuevoSaldo)}</strong>.</div>
    `;
  } else {
    const nuevoSaldo = saldoActual - monto;
    box.innerHTML = `
      <div class="flow-title">Ruta de tu dinero (Retiro)</div>
      <div class="flow-route">
        <span class="flow-node">Origen: Tu Billetera NexusP2P (${fmtMoney(saldoActual)})</span>
        <span class="flow-arrow">──( -${fmtMoney(monto)} )──▶</span>
        <span class="flow-node">Destino: Tu ${nombreMetodo} (${idct})</span>
      </div>
      <div class="flow-note">${convTexto} ${nuevoSaldo >= 0 ? `Tu billetera quedará en <strong>${fmtMoney(nuevoSaldo)}</strong>.` : `<span style="color:var(--red)">No tienes suficiente saldo disponible (${fmtMoney(saldoActual)}) para retirar ese monto.</span>`}</div>
    `;
  }
}

document.getElementById('billeteraMetodoUsuario').addEventListener('change', actualizarFlowBilletera);
document.getElementById('billeteraMonto').addEventListener('input', actualizarFlowBilletera);

// ==================== 3. MIS PRÉSTAMOS Y PAGOS (100% PERSONAL) ====================
document.getElementById('btnModoPagoTotal').addEventListener('click', () => {
  MODO_PAGO_CUOTA = 'TOTAL';
  document.getElementById('btnModoPagoTotal').classList.add('active');
  document.getElementById('btnModoPagoParcial').classList.remove('active');
  actualizarFlowPagoCuota(true);
});

document.getElementById('btnModoPagoParcial').addEventListener('click', () => {
  MODO_PAGO_CUOTA = 'PARCIAL';
  document.getElementById('btnModoPagoParcial').classList.add('active');
  document.getElementById('btnModoPagoTotal').classList.remove('active');
  const inp = document.getElementById('pagoMontoAbono');
  inp.readOnly = false;
  const sel = document.getElementById('pagoIdCuota');
  const opt = sel.options[sel.selectedIndex];
  if (opt && opt.value) {
    inp.value = Math.max(10, Math.round((Number(opt.dataset.deuda) / 2) * 100) / 100).toFixed(2);
  }
  inp.focus();
  actualizarFlowPagoCuota(false);
});

function renderMisPrestamosYPagos() {
  const uid = CURRENT_USER.id_usuario;
  document.getElementById('prestamoSolicitanteDisplay').textContent = `${shortName(CURRENT_USER.nombre_completo)} · ${CURRENT_USER.nombre_nivel} (${CURRENT_USER.tasa_interes_base}% interés)`;

  // Verificar si el rol permite pedir préstamos
  const esSoloInversor = CURRENT_USER.nombre_rol === 'INVERSIONISTA';
  const warnRol = document.getElementById('prestamoRolBloqueado');
  const formP = document.getElementById('formPrestamo');
  if (esSoloInversor) {
    warnRol.classList.remove('hidden');
    warnRol.innerHTML = `Tu cuenta actual (<strong>${shortName(CURRENT_USER.nombre_completo)}</strong>) tiene rol exclusivo de <strong>Inversionista</strong>. Para pedir préstamos usa una cuenta Solicitante o Mixta.`;
    formP.classList.add('hidden');
  } else {
    warnRol.classList.add('hidden');
    formP.classList.remove('hidden');
    actualizarFlowPrestamo();
  }

  // Mis préstamos
  const misPrestamos = STATE.prestamos.filter((p) => p.id_prestatario === uid);
  document.getElementById('misPrestamosGrid').innerHTML = misPrestamos.length
    ? misPrestamos.map((p) => {
        const pct = Math.min(100, Math.round((Number(p.monto_fondeado) / Number(p.monto_solicitado)) * 100));
        const invs = STATE.inversiones.filter((i) => i.id_prestamo === p.id_prestamo && i.estado_inversion !== 'RETIRADA');
        const listoDesembolsar = ['PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR'].includes(p.estado_prestamo) && Number(p.monto_fondeado) >= Number(p.monto_solicitado);
        const yaAprobado = ['APROBADO', 'EN_MORA', 'SALDADO'].includes(p.estado_prestamo);
        const saldado = p.estado_prestamo === 'SALDADO';

        return `
          <div class="loan-card ${listoDesembolsar ? 'highlight-ready' : ''}">
            <div class="loan-head">
              <div>
                <strong>Préstamo para «${p.proposito}»</strong>
                <div class="muted">Solicitado el ${fmtDate(p.fecha_solicitud)}</div>
              </div>
              ${badge(p.estado_prestamo)}
            </div>

            <div class="stage-pills">
              <span class="stage-pill done">1. Publicado</span>
              <span class="stage-pill ${pct >= 100 || yaAprobado ? 'done' : ''}">2. Fondeo (${pct}%)</span>
              <span class="stage-pill ${yaAprobado ? 'done' : ''}">3. En tu billetera</span>
              <span class="stage-pill ${saldado ? 'done' : ''}">4. Saldado</span>
            </div>

            <div>
              <small class="muted">Reunido por inversionistas: <strong>${fmtMoney(p.monto_fondeado)}</strong> de <strong>${fmtMoney(p.monto_solicitado)}</strong></small>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
            </div>

            <div style="display:flex;justify-content:space-between;font-size:0.82rem">
              <span>Total a devolver: <strong>${fmtMoney(p.monto_total_prestamo)}</strong></span>
              <span>Te falta pagar: <strong>${yaAprobado ? fmtMoney(p.saldo_pendiente_prestamo) : 'Se activa al desembolsar'}</strong></span>
            </div>

            <div class="muted" style="font-size:0.79rem">
              Inversionistas financiándote (${invs.length}): ${invs.map((i) => `${shortName(i.nombre_inversionista)} (${fmtMoney(i.monto_invertido)})`).join(', ') || 'Aún esperando inversionistas'}
            </div>

            ${
              listoDesembolsar
                ? `<div class="flow-box">
                     <div class="flow-title">¡100% Cubierto! Listo para recibir tu dinero</div>
                     <div class="flow-note">Al confirmar, el sistema transfiere <strong>${fmtMoney(p.monto_solicitado)}</strong> desde las billeteras de tus ${invs.length} inversionistas directo a <strong>tu billetera</strong> y activa tus ${p.plazo_cuotas} cuotas.</div>
                     <button class="btn btn-success btn-full mt-10" onclick="aprobarPrestamo(${p.id_prestamo})">Aprobar y recibir +${fmtMoney(p.monto_solicitado)} en mi Billetera</button>
                   </div>`
                : ''
            }

            <div class="btn-group">
              <a href="/api/pdf/prestamo/${p.id_prestamo}" target="_blank" class="btn btn-outline btn-sm">Descargar expediente PDF</a>
              ${['PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR'].includes(p.estado_prestamo)
                ? `<button type="button" class="btn btn-danger-soft btn-sm" onclick="cancelarPrestamo(${p.id_prestamo})">Cancelar solicitud</button>`
                : ''}
            </div>
          </div>
        `;
      }).join('')
    : `<p class="muted">Aún no has solicitado ningún préstamo con esta cuenta.</p>`;

  // Mis cuotas (solo de mis préstamos)
  const misIdsPrestamo = new Set(misPrestamos.map((p) => p.id_prestamo));
  const misCuotas = STATE.cuotas.filter((c) => misIdsPrestamo.has(c.id_prestamo));
  const misCuotasPendientes = misCuotas.filter((c) => c.estado_cuota !== 'PAGADA');

  const noticeSinCuotas = document.getElementById('sinCuotasPropiasNotice');
  const panelPago = document.getElementById('panelPagoCuotasPropias');

  if (misCuotasPendientes.length === 0) {
    panelPago.classList.add('hidden');
    noticeSinCuotas.classList.remove('hidden');
    const enFondeo = misPrestamos.find((p) => ['PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR'].includes(p.estado_prestamo));
    if (enFondeo) {
      const falta = Number(enFondeo.monto_solicitado) - Number(enFondeo.monto_fondeado);
      noticeSinCuotas.innerHTML = falta > 0
        ? `Todavía no tienes cuotas por pagar porque tu préstamo para <strong>«${enFondeo.proposito}»</strong> aún está esperando que otros usuarios inviertan los <strong>${fmtMoney(falta)}</strong> restantes. En cuanto llegue al 100% y recibas el desembolso, aquí aparecerán tus cuotas.`
        : `Tu préstamo para <strong>«${enFondeo.proposito}»</strong> ya llegó al 100% de inversión. Pulsa el botón verde <strong>"Aprobar y recibir +${fmtMoney(enFondeo.monto_solicitado)}"</strong> abajo para recibir el dinero y activar tus cuotas.`;
    } else {
      noticeSinCuotas.textContent = 'No tienes ninguna cuota pendiente por pagar en este momento.';
    }
  } else {
    noticeSinCuotas.classList.add('hidden');
    panelPago.classList.remove('hidden');
    document.getElementById('pagoIdCuota').innerHTML = misCuotasPendientes
      .map((c) => {
        const deudaCuota = Number(c.monto_total_cuota) - Number(c.monto_abonado_cuota);
        const deudaTotal = deudaCuota + Number(c.mora_pendiente);
        const numInvs = STATE.inversiones.filter((i) => i.id_prestamo === c.id_prestamo && i.estado_inversion === 'ACTIVA').length;
        return `<option value="${c.id_cuota}" data-prestamo="${c.id_prestamo}" data-num="${c.num_cuota}" data-deuda="${deudaTotal.toFixed(2)}" data-cuota="${deudaCuota.toFixed(2)}" data-mora="${Number(c.mora_pendiente).toFixed(2)}" data-invs="${numInvs}">«${c.proposito}» · Cuota ${c.num_cuota} (Vence ${fmtDate(c.fecha_vencimiento)}) — Pendiente: ${fmtMoney(deudaTotal)}</option>`;
      })
      .join('');
    actualizarFlowPagoCuota(MODO_PAGO_CUOTA === 'TOTAL');
  }

  document.querySelector('#tablaMisCuotas tbody').innerHTML = misCuotas.length
    ? misCuotas.map((c) => {
        const deudaCuota = Number(c.monto_total_cuota) - Number(c.monto_abonado_cuota);
        const exigible = deudaCuota + Number(c.mora_pendiente);
        return `
          <tr>
            <td>«${c.proposito}»</td>
            <td>Cuota ${c.num_cuota}</td>
            <td>${fmtDate(c.fecha_vencimiento)}</td>
            <td>${fmtMoney(c.monto_total_cuota)}</td>
            <td>${fmtMoney(c.monto_abonado_cuota)}</td>
            <td>${Number(c.mora_pendiente) > 0 ? `<strong style="color:var(--red)">${fmtMoney(c.mora_pendiente)}</strong>` : '$0.00'}</td>
            <td><strong>${fmtMoney(exigible)}</strong></td>
            <td>${badge(c.estado_cuota)}</td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="8" class="muted">Las cuotas se generan automáticamente al desembolsarse tu préstamo.</td></tr>`;

  const misPagos = STATE.pagos.filter((pg) => pg.id_usuario_pagador === uid);
  document.querySelector('#tablaMisFacturas tbody').innerHTML = misPagos.length
    ? misPagos.map((pg) => {
        const renglones = STATE.detallesPago.filter((d) => d.id_pago === pg.id_pago);
        return `
          <tr>
            <td><strong>«${pg.proposito}»</strong><br/><small class="muted">${fmtDate(pg.fecha_pago)}</small></td>
            <td>${badge(pg.tipo_abono)}</td>
            <td><strong>${fmtMoney(pg.monto_total_pagado)}</strong></td>
            <td>${renglones.map((r) => `<div><small>${badge(r.tipo_renglon)} (Cuota ${r.num_cuota}): <strong>${fmtMoney(r.monto_renglon)}</strong></small></div>`).join('')}</td>
            <td><a href="/api/pdf/comprobante/pago/${pg.id_pago}" target="_blank" class="btn btn-outline btn-sm">Recibo PDF</a></td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="5" class="muted">Aún no has realizado pagos de cuotas.</td></tr>`;
}

function actualizarFlowPrestamo() {
  const box = document.getElementById('flowBoxPrestamo');
  if (!CURRENT_USER) return;
  const tasa = Number(CURRENT_USER.tasa_interes_base || 15);
  const monto = Number(document.getElementById('prestamoMonto').value || 0);
  const plazo = Math.max(1, Number(document.getElementById('prestamoPlazo').value || 1));
  const interes = Math.round(monto * (tasa / 100) * 100) / 100;
  const total = monto + interes;
  const cuotaProm = total / plazo;

  box.innerHTML = `
    <div class="flow-title">Cómo funcionará tu préstamo</div>
    <div class="flow-route">
      <span class="flow-node">1° Otros usuarios invierten ${fmtMoney(monto)}</span>
      <span class="flow-arrow">──▶</span>
      <span class="flow-node">2° Recibes +${fmtMoney(monto)} en TU Billetera</span>
      <span class="flow-arrow">──▶</span>
      <span class="flow-node">3° Pagas ${plazo} cuotas de ~${fmtMoney(cuotaProm)}</span>
    </div>
    <div class="flow-note">Según tu perfil (${CURRENT_USER.nombre_nivel}, tasa ${tasa}%), el interés total es <strong>${fmtMoney(interes)}</strong> y devolverás en total <strong>${fmtMoney(total)}</strong>.</div>
  `;
}

document.getElementById('prestamoMonto').addEventListener('input', actualizarFlowPrestamo);
document.getElementById('prestamoPlazo').addEventListener('input', actualizarFlowPrestamo);

function actualizarFlowPagoCuota(setFullAmount = false) {
  const sel = document.getElementById('pagoIdCuota');
  const opt = sel.options[sel.selectedIndex];
  const box = document.getElementById('flowBoxPagoCuota');
  const inp = document.getElementById('pagoMontoAbono');
  if (!opt || !opt.value) return;

  const deudaTotal = Number(opt.dataset.deuda || 0);
  const deudaMora = Number(opt.dataset.mora || 0);
  const deudaCuota = Number(opt.dataset.cuota || 0);
  const numInvs = Number(opt.dataset.invs || 1);

  if (setFullAmount || MODO_PAGO_CUOTA === 'TOTAL') {
    inp.value = deudaTotal.toFixed(2);
    inp.readOnly = true;
  } else {
    inp.readOnly = false;
  }

  const abono = Math.max(0, Number(inp.value || 0));
  const cubreMora = Math.min(abono, deudaMora);
  const cubreCuota = Math.max(0, Math.round((abono - cubreMora) * 100) / 100);
  const saldoActual = Number(CURRENT_USER.saldo_disponible || 0);

  box.innerHTML = `
    <div class="flow-title">Ruta de tu pago (Factura por renglones)</div>
    <div class="flow-route">
      <span class="flow-node">Sale de TU Billetera (${fmtMoney(saldoActual)})</span>
      <span class="flow-arrow">──( -${fmtMoney(abono)} )──▶</span>
      <span class="flow-node">${deudaMora > 0 ? `1° Mora: ${fmtMoney(cubreMora)} + 2° Cuota: ${fmtMoney(cubreCuota)}` : `Cuota: ${fmtMoney(cubreCuota)}`}</span>
      <span class="flow-arrow">──▶</span>
      <span class="flow-node">Billeteras de ${plural(numInvs, 'inversor', 'inversores')}</span>
    </div>
    <div class="flow-note">
      ${saldoActual < abono
        ? `<span style="color:var(--red)">Tu billetera tiene ${fmtMoney(saldoActual)} y necesitas ${fmtMoney(abono)}. Recarga saldo primero en "Mi Billetera".</span>`
        : `Tu saldo pasará a <strong>${fmtMoney(saldoActual - abono)}</strong> y cada inversionista recibirá su parte proporcional al instante.`}
    </div>
  `;
}

document.getElementById('pagoIdCuota').addEventListener('change', () => actualizarFlowPagoCuota(MODO_PAGO_CUOTA === 'TOTAL'));
document.getElementById('pagoMontoAbono').addEventListener('input', () => actualizarFlowPagoCuota(false));

// ==================== 4. INVERTIR EN OTROS (CERO AUTO-INVERSIÓN) ====================
function renderInvertirEnOtros() {
  const uid = CURRENT_USER.id_usuario;
  const esSoloPrestatario = CURRENT_USER.nombre_rol === 'PRESTATARIO';

  const warnRol = document.getElementById('invertirRolBloqueado');
  if (esSoloPrestatario) {
    warnRol.classList.remove('hidden');
    warnRol.innerHTML = `Tu cuenta actual (<strong>${shortName(CURRENT_USER.nombre_completo)}</strong>) es solo de <strong>Solicitante</strong>. Para invertir dinero cambia arriba en "Modo Demo" a un Inversionista (como Juan Vrasmatas o Fidel Gonzales).`;
  } else {
    warnRol.classList.add('hidden');
  }

  // Si el usuario actual tiene solicitudes propias abiertas, explicarle claramente por qué NO salen aquí para auto-invertirse
  const misAbiertos = STATE.vistas.vw_solicitudes_pendientes.filter((p) => p.id_prestatario === uid && Number(p.monto_faltante_por_cubrir) > 0);
  const avisoPropios = document.getElementById('avisoPrestamosPropiosEnInvertir');
  if (misAbiertos.length > 0) {
    avisoPropios.classList.remove('hidden');
    const p = misAbiertos[0];
    const inversorSugerido =
      STATE.usuarios.find((u) => u.id_usuario !== uid && u.nombre_rol === 'INVERSIONISTA' && Number(u.saldo_disponible) >= 250) ||
      STATE.usuarios.find((u) => u.id_usuario !== uid && ['INVERSIONISTA', 'MIXTO'].includes(u.nombre_rol) && Number(u.saldo_disponible) >= 250);
    avisoPropios.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div>
          <strong>Nota sobre tu solicitud para «${p.proposito}» (faltan ${fmtMoney(p.monto_faltante_por_cubrir)}):</strong><br/>
          Tu solicitud ya está publicada para los demás usuarios. No aparece abajo porque no puedes invertir tu dinero en tu propio préstamo.
        </div>
        ${inversorSugerido ? `<button type="button" class="btn btn-secondary btn-sm" onclick="cambiarAUsuarioDemo(${inversorSugerido.id_usuario})">Cambiar a ${shortName(inversorSugerido.nombre_completo)} (Inversor) para fondearlo →</button>` : ''}
      </div>
    `;
  } else {
    avisoPropios.classList.add('hidden');
  }

  // Préstamos que ya llegaron al 100% y están esperando el clic de desembolso
  const listos100 = STATE.vistas.vw_solicitudes_pendientes.filter((p) => Number(p.monto_faltante_por_cubrir) <= 0);
  const bloque100 = document.getElementById('bloqueListosDesembolsar');
  if (listos100.length > 0) {
    bloque100.classList.remove('hidden');
    document.getElementById('gridListosDesembolsar').innerHTML = listos100.map((p) => `
      <div class="loan-card highlight-ready">
        <div class="loan-head">
          <div>
            <strong>Solicitud de ${shortName(p.nombre_solicitante)} · «${p.proposito}»</strong>
            <div class="muted">${p.nivel_riesgo}</div>
          </div>
          ${badge(p.estado_prestamo)}
        </div>
        <div class="flow-note">Ya reunió el 100% (<strong>${fmtMoney(p.monto_solicitado)}</strong>). Al ejecutar el desembolso se descuentan los fondos reservados de los inversionistas y se entregan a la billetera de ${shortName(p.nombre_solicitante)}.</div>
        <button class="btn btn-success btn-full" onclick="aprobarPrestamo(${p.id_prestamo})">Entregar dinero al solicitante (${fmtMoney(p.monto_solicitado)})</button>
      </div>
    `).join('');
  } else {
    bloque100.classList.add('hidden');
  }

  renderOportunidadesFiltradas();

  // Mis inversiones y mis ganancias recibidas
  const misInvs = STATE.inversiones.filter((i) => i.id_inversionista === uid);
  document.querySelector('#tablaMisInversiones tbody').innerHTML = misInvs.length
    ? misInvs.map((i) => {
        const prest = STATE.prestamos.find((p) => p.id_prestamo === i.id_prestamo);
        const solNombre = prest ? shortName(prest.nombre_prestatario) : '';
        const puedeRetirar = i.estado_inversion === 'COMPROMETIDA' && ['PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR'].includes(i.estado_prestamo);
        return `
        <tr>
          <td><strong>${solNombre || 'Solicitante'}</strong><br/><small class="muted">«${i.proposito}»</small></td>
          <td><strong>${fmtMoney(i.monto_invertido)}</strong></td>
          <td>${Number(i.porcentaje_participacion).toFixed(1)}%</td>
          <td>${fmtMoney(Number(i.capital_recuperado) + Number(i.interes_recibido_acum) + Number(i.mora_recibida_acum))}</td>
          <td>
            ${badge(i.estado_inversion)}
            ${puedeRetirar ? `<div style="margin-top:6px"><button type="button" class="btn btn-danger-soft btn-sm" onclick="retirarInversion(${i.id_inversion})">Retirar reserva</button></div>` : ''}
          </td>
        </tr>
      `;
      }).join('')
    : `<tr><td colspan="5" class="muted">Aún no has realizado inversiones con esta cuenta.</td></tr>`;

  const misIdsInv = new Set(misInvs.map((i) => i.id_inversion));
  const misLiqs = STATE.liquidaciones.filter((l) => misIdsInv.has(l.id_inversion));
  document.querySelector('#tablaMisLiquidaciones tbody').innerHTML = misLiqs.length
    ? misLiqs.map((l) => {
        const prest = STATE.prestamos.find((p) => p.id_prestamo === l.id_prestamo);
        const pagadorNom = prest ? shortName(prest.nombre_prestatario) : 'Solicitante';
        const prop = prest ? prest.proposito : '';
        return `
        <tr>
          <td><strong>Pagó ${pagadorNom}</strong><br/><small class="muted">«${prop}» · ${fmtDate(l.fecha_pago)}</small></td>
          <td><small>Capital: ${fmtMoney(l.capital_recibido)} + Interés: ${fmtMoney(l.interes_recibido)}${Number(l.mora_recibida) > 0 ? ` + Mora: ${fmtMoney(l.mora_recibida)}` : ''}</small></td>
          <td>-${fmtMoney(l.comision_retenida)}</td>
          <td><strong style="color:var(--green)">+${fmtMoney(l.monto_neto_acreditado)}</strong></td>
        </tr>
      `;
      }).join('')
    : `<tr><td colspan="4" class="muted">Aquí verás cada pago que entre a tu billetera cuando los solicitantes paguen sus cuotas.</td></tr>`;
}

window.setMontoCardInversion = function (idPrestamo, monto, montoSolicitado, tasa, nombreSol) {
  const inp = document.getElementById(`inpInv_${idPrestamo}`);
  if (inp) {
    inp.value = Number(monto).toFixed(2);
    actualizarFlowCardInversion(idPrestamo, montoSolicitado, tasa, nombreSol);
  }
};

window.actualizarFlowCardInversion = function (idPrestamo, montoSolicitado, tasa, nombreSol) {
  const inp = document.getElementById(`inpInv_${idPrestamo}`);
  const box = document.getElementById(`flowInv_${idPrestamo}`);
  if (!inp || !box || !CURRENT_USER) return;

  const monto = Math.max(0, Number(inp.value || 0));
  const saldoDisp = Number(CURRENT_USER.saldo_disponible || 0);
  const pct = montoSolicitado > 0 ? ((monto / montoSolicitado) * 100).toFixed(1) : '0.0';
  const interesBruto = monto * (Number(tasa) / 100);
  const gananciaNeta = Math.round(interesBruto * 0.95 * 100) / 100; // tras 5% comisión plataforma
  const retornoTotal = monto + gananciaNeta;

  box.innerHTML = `
    <div class="flow-title">Ruta de tu inversión</div>
    <div class="flow-route">
      <span class="flow-node">Tu Billetera (${fmtMoney(saldoDisp)})</span>
      <span class="flow-arrow">──( ${fmtMoney(monto)} · ${pct}% )──▶</span>
      <span class="flow-node">Solicitud de ${nombreSol}</span>
    </div>
    <div class="flow-note">
      ${saldoDisp < monto
        ? `<span style="color:var(--red)">Tu billetera tiene ${fmtMoney(saldoDisp)} y quieres aportar ${fmtMoney(monto)}. Recarga primero en "Mi Billetera".</span>`
        : `Se reserva hoy y se descuenta de tu billetera apenas el préstamo llegue al 100% y se apruebe. Recibirás de vuelta <strong>${fmtMoney(retornoTotal)}</strong> (${fmtMoney(monto)} capital + <strong>${fmtMoney(gananciaNeta)}</strong> ganancia neta).`}
    </div>
  `;
};

window.enviarInversionDesdeCard = async function (idPrestamo) {
  const inp = document.getElementById(`inpInv_${idPrestamo}`);
  const monto = Number(inp ? inp.value : 0);
  if (!monto || monto <= 0) return showAppAlert('Ingresa un monto válido para invertir.', true);

  const prest = STATE.prestamos.find((p) => p.id_prestamo === Number(idPrestamo));
  const nombreSol = prest ? shortName(prest.nombre_prestatario) : 'el solicitante';
  const tasa = Number(prest ? prest.tasa_aplicada : 15);
  const montoSol = Number(prest ? prest.monto_solicitado : monto);
  const pct = montoSol > 0 ? ((monto / montoSol) * 100).toFixed(1) : '0.0';
  const interesBruto = monto * (tasa / 100);
  const comision = Math.round(interesBruto * 0.05 * 100) / 100;
  const gananciaNeta = Math.round((interesBruto - comision) * 100) / 100;
  const retornoTotal = monto + gananciaNeta;

  const ok = await pedirConfirmacion({
    titulo: 'Confirmar inversión',
    subtitulo: `Vas a reservar fondos desde tu billetera para financiar el préstamo de ${nombreSol}.`,
    detalles: [
      ['Préstamo destino', `«${prest ? prest.proposito : ''}» (${nombreSol})`],
      ['Monto a invertir', `${fmtMoney(monto)} (${pct}% del préstamo)`],
      ['Interés estimado / Comisión (5%)', `${fmtMoney(interesBruto)} / -${fmtMoney(comision)}`],
      ['Ganancia neta estimada', `+${fmtMoney(gananciaNeta)}`],
      ['Retorno total proyectado', fmtMoney(retornoTotal)]
    ],
    textoConfirmar: `Confirmar inversión de ${fmtMoney(monto)}`
  });
  if (!ok) return;

  const res = await fetch('/api/inversiones', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idPrestamo: Number(idPrestamo),
      idInversionista: CURRENT_USER.id_usuario,
      montoInvertido: monto
    })
  });
  const data = await res.json();
  if (!res.ok) return showAppAlert(data.error, true);
  showAppAlert(data.message);
  await cargarEstadoGeneral();
};

function renderOportunidadesFiltradas() {
  if (!CURRENT_USER || !STATE) return;
  const uid = CURRENT_USER.id_usuario;
  const esSoloPrestatario = CURRENT_USER.nombre_rol === 'PRESTATARIO';
  const fRiesgo = (document.getElementById('filtroInvRiesgo')?.value || '').toLowerCase();
  const fPlazo = Number(document.getElementById('filtroInvPlazo')?.value || 0);
  const fBuscar = (document.getElementById('filtroInvBuscar')?.value || '').trim().toLowerCase();

  const otrosAbiertos = STATE.vistas.vw_solicitudes_pendientes.filter((p) => {
    if (p.id_prestatario === uid || Number(p.monto_faltante_por_cubrir) <= 0) return false;
    if (fRiesgo && !String(p.nivel_riesgo || '').toLowerCase().includes(fRiesgo)) return false;
    const prestFull = STATE.prestamos.find((pr) => pr.id_prestamo === p.id_prestamo);
    const plazo = Number(prestFull ? prestFull.plazo_cuotas : 0);
    if (fPlazo > 0 && plazo > fPlazo) return false;
    if (fBuscar) {
      const hay = `${p.nombre_solicitante || ''} ${p.proposito || ''} ${p.nivel_riesgo || ''}`.toLowerCase();
      if (!hay.includes(fBuscar)) return false;
    }
    return true;
  });

  document.getElementById('oportunidadesCardsGrid').innerHTML = otrosAbiertos.length
    ? otrosAbiertos.map((p) => {
        const faltante = Number(p.monto_faltante_por_cubrir);
        const pct = Math.min(100, Math.round(Number(p.porcentaje_fondeado)));
        const sugerido = Math.min(250, faltante);
        const mitad = Math.max(10, Math.round((faltante / 2) * 100) / 100);
        const prestFull = STATE.prestamos.find((pr) => pr.id_prestamo === p.id_prestamo);
        const plazoTxt = prestFull ? ` · ${plural(prestFull.plazo_cuotas, 'cuota', 'cuotas')}` : '';

        return `
          <div class="loan-card">
            <div class="loan-head">
              <div>
                <strong>${shortName(p.nombre_solicitante)} pide para «${p.proposito}»</strong>
                <div class="muted">${p.nivel_riesgo}${plazoTxt}</div>
              </div>
              <span class="tag tag-blue">Paga ${p.tasa_aplicada}% interés</span>
            </div>

            <div>
              <small class="muted">Ya reunido: <strong>${fmtMoney(p.monto_fondeado)}</strong> de ${fmtMoney(p.monto_solicitado)} (${pct}%) · <strong>Faltan ${fmtMoney(faltante)}</strong></small>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
            </div>

            ${
              esSoloPrestatario
                ? `<div class="muted" style="font-size:0.8rem">Cambia a una cuenta Inversionista o Mixta para aportar fondos aquí.</div>`
                : `
                  <div class="btn-group">
                    <button type="button" class="btn btn-outline btn-sm" onclick="setMontoCardInversion(${p.id_prestamo}, ${Math.min(100, faltante)}, ${p.monto_solicitado}, ${p.tasa_aplicada}, '${shortName(p.nombre_solicitante)}')">$${Math.min(100, faltante)}</button>
                    <button type="button" class="btn btn-outline btn-sm" onclick="setMontoCardInversion(${p.id_prestamo}, ${mitad}, ${p.monto_solicitado}, ${p.tasa_aplicada}, '${shortName(p.nombre_solicitante)}')">Mitad (${fmtMoney(mitad)})</button>
                    <button type="button" class="btn btn-outline btn-sm" onclick="setMontoCardInversion(${p.id_prestamo}, ${faltante}, ${p.monto_solicitado}, ${p.tasa_aplicada}, '${shortName(p.nombre_solicitante)}')">Cubrir todo (${fmtMoney(faltante)})</button>
                  </div>

                  <div class="invest-inline-row">
                    <input type="number" id="inpInv_${p.id_prestamo}" step="0.01" min="1" max="${faltante}" value="${sugerido.toFixed(2)}"
                      oninput="actualizarFlowCardInversion(${p.id_prestamo}, ${p.monto_solicitado}, ${p.tasa_aplicada}, '${shortName(p.nombre_solicitante)}')" />
                    <button type="button" class="btn btn-primary" onclick="enviarInversionDesdeCard(${p.id_prestamo})">Invertir desde mi billetera</button>
                  </div>

                  <div id="flowInv_${p.id_prestamo}" class="flow-box"></div>
                `
            }
          </div>
        `;
      }).join('')
    : `<p class="muted">No hay solicitudes abiertas de otros usuarios que coincidan con esos filtros.</p>`;

  if (!esSoloPrestatario) {
    otrosAbiertos.forEach((p) => {
      actualizarFlowCardInversion(p.id_prestamo, p.monto_solicitado, p.tasa_aplicada, shortName(p.nombre_solicitante));
    });
  }
}

document.getElementById('filtroInvRiesgo').addEventListener('change', renderOportunidadesFiltradas);
document.getElementById('filtroInvPlazo').addEventListener('change', renderOportunidadesFiltradas);
document.getElementById('filtroInvBuscar').addEventListener('input', renderOportunidadesFiltradas);

window.cancelarPrestamo = async function (idPrestamo) {
  const prest = STATE.prestamos.find((p) => p.id_prestamo === Number(idPrestamo));
  const ok = await pedirConfirmacion({
    titulo: 'Cancelar solicitud de préstamo',
    subtitulo: 'Esta acción cancelará tu solicitud y liberará cualquier saldo reservado por inversionistas.',
    detalles: [
      ['Solicitud', `«${prest ? prest.proposito : ''}»`],
      ['Monto solicitado', fmtMoney(prest ? prest.monto_solicitado : 0)],
      ['Fondos reunidos que se liberan', fmtMoney(prest ? prest.monto_fondeado : 0)]
    ],
    textoConfirmar: 'Sí, cancelar solicitud',
    peligro: true
  });
  if (!ok) return;

  const res = await fetch(`/api/prestamos/${idPrestamo}/cancelar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idUsuario: CURRENT_USER.id_usuario })
  });
  const data = await res.json();
  if (!res.ok) return showAppAlert(data.error, true);
  showAppAlert(data.message);
  await cargarEstadoGeneral();
};

window.retirarInversion = async function (idInversion) {
  const inv = STATE.inversiones.find((i) => i.id_inversion === Number(idInversion));
  const ok = await pedirConfirmacion({
    titulo: 'Retirar reserva de inversión',
    subtitulo: 'Como este préstamo aún no ha sido desembolsado, puedes liberar tu dinero reservado sin penalización.',
    detalles: [
      ['Solicitud', `«${inv ? inv.proposito : ''}»`],
      ['Monto a liberar', fmtMoney(inv ? inv.monto_invertido : 0)]
    ],
    textoConfirmar: 'Sí, retirar reserva',
    peligro: true
  });
  if (!ok) return;

  const res = await fetch(`/api/inversiones/${idInversion}/retirar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idUsuario: CURRENT_USER.id_usuario })
  });
  const data = await res.json();
  if (!res.ok) return showAppAlert(data.error, true);
  showAppAlert(data.message);
  await cargarEstadoGeneral();
};

// ==================== 5. REPORTES, MONITOR GLOBAL Y VISTAS SQL ====================
function renderReportesYGlobal() {
  document.getElementById('filtroUsuario').innerHTML =
    `<option value="">Todos los usuarios</option>` +
    STATE.usuarios.map((u) => `<option value="${u.id_usuario}">${shortName(u.nombre_completo)} (${u.nombre_rol})</option>`).join('');

  // Monitor Global: Billeteras
  document.querySelector('#tablaGlobalBilleteras tbody').innerHTML = STATE.usuarios
    .map((u) => {
      const cuentas = STATE.metodosUsuario.filter((m) => m.id_usuario === u.id_usuario);
      return `
        <tr>
          <td><strong>${shortName(u.nombre_completo)}</strong><br/><small class="muted">${u.email}</small></td>
          <td>${badge(u.nombre_rol)}</td>
          <td>${u.nombre_nivel} (${u.tasa_interes_base}%)</td>
          <td><strong style="color:var(--green)">${fmtMoney(u.saldo_disponible)}</strong></td>
          <td>${Number(u.saldo_comprometido_calc) > 0 ? `<strong style="color:var(--amber)">${fmtMoney(u.saldo_comprometido_calc)}</strong>` : '$0.00'}</td>
          <td>${cuentas.map((c) => `<div><small>${c.nombre_metodo} (${c.moneda}): <code>${c.identificador_ct}</code></small></div>`).join('') || '<small class="muted">Ninguna</small>'}</td>
        </tr>
      `;
    })
    .join('');

  // Monitor Global: Facturas
  document.querySelector('#tablaGlobalFacturas tbody').innerHTML = STATE.pagos
    .map((pg) => {
      const renglones = STATE.detallesPago.filter((d) => d.id_pago === pg.id_pago);
      return `
        <tr>
          <td><strong>Recibo N° ${String(pg.id_pago).padStart(4, '0')}</strong><br/><small class="muted">${fmtDate(pg.fecha_pago)}</small></td>
          <td><strong>${shortName(pg.pagador)}</strong><br/><small class="muted">«${pg.proposito}»</small></td>
          <td>${badge(pg.tipo_abono)}</td>
          <td><strong>${fmtMoney(pg.monto_total_pagado)}</strong></td>
          <td>${renglones.map((r) => `<div><small><b>Renglón ${r.nro_renglon}:</b> ${badge(r.tipo_renglon)} de la Cuota ${r.num_cuota} → <b>${fmtMoney(r.monto_renglon)}</b></small></div>`).join('')}</td>
          <td><a href="/api/pdf/comprobante/pago/${pg.id_pago}" target="_blank" class="btn btn-outline btn-sm">PDF</a></td>
        </tr>
      `;
    })
    .join('');

  // Las 3 Vistas SQL en tablas limpias
  renderDynamicSqlTable('wrapSqlVista1', STATE.vistas.vw_solicitudes_pendientes);
  renderDynamicSqlTable('wrapSqlVista2', STATE.vistas.vw_historial_movimientos_bancarios.slice(0, 15));
  renderDynamicSqlTable('wrapSqlVista3', STATE.vistas.vw_reporte_general_plataforma);
}

function renderDynamicSqlTable(containerId, rows) {
  const wrap = document.getElementById(containerId);
  if (!rows || rows.length === 0) {
    wrap.innerHTML = `<p class="muted">La vista no tiene filas actualmente.</p>`;
    return;
  }
  const cols = Object.keys(rows[0]);
  wrap.innerHTML = `
    <table>
      <thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows.map((r) => `<tr>${cols.map((c) => `<td>${r[c] === null ? '—' : r[c]}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>
  `;
}

async function aplicarFiltrosHistorial() {
  if (!CURRENT_USER || CURRENT_USER.nombre_rol !== 'ADMIN') return;
  const minMonto = document.getElementById('filtroMinMonto').value || 0;
  const idUsuario = document.getElementById('filtroUsuario').value || '';
  const fechaDesde = document.getElementById('filtroFechaDesde').value || '';
  const fechaHasta = document.getElementById('filtroFechaHasta').value || '';

  const qs = new URLSearchParams({
    uid: CURRENT_USER.id_usuario,
    minMonto,
    idUsuario,
    fechaDesde,
    fechaHasta
  }).toString();
  const res = await fetch(`/api/historial-filtrado?${qs}`);
  if (!res.ok) return;
  const data = await res.json();

  ['Todos', 'Prestamos', 'Inversiones', 'Pagos', 'Comisiones'].forEach((sec) => {
    const el = document.getElementById(`linkPdf${sec}`);
    if (el) el.href = `/api/pdf/resumen?seccion=${sec.toLowerCase()}&${qs}`;
  });

  document.querySelector('#tablaVistaReporte tbody').innerHTML = data.prestamos.length
    ? data.prestamos.map((p) => `
        <tr>
          <td><strong>P-${String(p.id_prestamo).padStart(3, '0')}</strong></td>
          <td><strong>${shortName(p.prestatario)}</strong><br/><small class="muted">«${p.proposito}»</small></td>
          <td>${fmtMoney(p.monto_solicitado)}</td>
          <td>${fmtMoney(p.total_pagado_acumulado)}</td>
          <td><strong>${fmtMoney(p.saldo_pendiente_prestamo)}</strong></td>
          <td>${fmtMoney(p.total_moras_generadas)}</td>
          <td>${fmtMoney(p.comisiones_cobradas_reales)}</td>
          <td>${badge(p.estado_prestamo)}</td>
          <td><a href="/api/pdf/prestamo/${p.id_prestamo}" target="_blank" class="btn btn-outline btn-sm">PDF</a></td>
        </tr>
      `).join('')
    : `<tr><td colspan="9" class="muted">Ningún préstamo coincide con ese filtro.</td></tr>`;
}

function renderCamposMetodoSegunCanal() {
  const sel = document.getElementById('mpPlataforma');
  const opt = sel ? sel.options[sel.selectedIndex] : null;
  const wrap = document.getElementById('camposMetodoDinamicos');
  if (!opt || !wrap) return;

  const canal = opt.dataset.canal || '';
  const nombre = (opt.dataset.nombre || '').toLowerCase();
  const cedulaUsuario = CURRENT_USER ? CURRENT_USER.cedula_rif : 'V-12345678';

  if (canal === 'PAGO_MOVIL') {
    const docParsed = parsearCedulaRif(cedulaUsuario);
    const opcionesDoc = TIPOS_DOCUMENTO.map(
      (t) => `<option value="${t.codigo}" ${t.codigo === docParsed.tipo ? 'selected' : ''}>${t.etiqueta}</option>`
    ).join('');
    wrap.innerHTML = `
      <label>
        Banco de tu Pago Móvil
        <select id="mpPmBanco" required>
          <option value="Banesco">0134 · Banesco</option>
          <option value="Venezuela">0102 · Banco de Venezuela</option>
          <option value="Mercantil">0105 · Banco Mercantil</option>
          <option value="Provincial">0108 · BBVA Provincial</option>
          <option value="BNC">0191 · Banco Nacional de Crédito (BNC)</option>
        </select>
      </label>
      <label>
        Número de teléfono celular
        <input type="tel" id="mpPmTelefono" placeholder="0414-1234567" required />
      </label>
      <label>
        Documento asociado (Cédula o RIF)
        <div class="doc-input-group">
          <select id="mpPmCedulaTipo" aria-label="Tipo de documento" required>
            ${opcionesDoc}
          </select>
          <input
            type="text"
            id="mpPmCedulaNum"
            inputmode="numeric"
            autocomplete="off"
            value="${docParsed.numero}"
            placeholder="Solo números (ej: 29100200)"
            maxlength="10"
            pattern="[0-9]{6,10}"
            required
          />
        </div>
      </label>
    `;
    soloDigitosInput(document.getElementById('mpPmCedulaNum'));
  } else if (nombre.includes('zelle')) {
    wrap.innerHTML = `
      <label>
        Correo electrónico registrado en tu Zelle
        <input type="email" id="mpZelleEmail" placeholder="Ej: nombre@gmail.com" required />
      </label>
    `;
  } else if (nombre.includes('banesco')) {
    wrap.innerHTML = `
      <label>
        Número de cuenta Banesco (20 dígitos, empieza en 0134)
        <input type="text" id="mpBancoCuenta" placeholder="0134-0031-88-0311029384" maxlength="23" required />
      </label>
    `;
  } else if (canal === 'CRIPTO' || nombre.includes('binance')) {
    wrap.innerHTML = `
      <label>
        Binance ID (UID) o correo de tu cuenta Binance Pay
        <input type="text" id="mpBinanceId" placeholder="Ej: BINANCE-UID-88291044 o 291048291" required />
      </label>
    `;
  } else {
    wrap.innerHTML = `
      <div class="grid-2-tight">
        <label>
          Código SWIFT o Routing ABA
          <input type="text" id="mpWireSwift" placeholder="Ej: BOFAUS3N o 026009593" required />
        </label>
        <label>
          Número de cuenta internacional
          <input type="text" id="mpWireCuenta" placeholder="Ej: 9910023819" required />
        </label>
      </div>
    `;
  }
}

document.getElementById('mpPlataforma').addEventListener('change', renderCamposMetodoSegunCanal);

function construirIdentificadorMetodo() {
  const sel = document.getElementById('mpPlataforma');
  const opt = sel.options[sel.selectedIndex];
  const canal = opt.dataset.canal || '';
  const nombre = (opt.dataset.nombre || '').toLowerCase();

  if (canal === 'PAGO_MOVIL') {
    const banco = document.getElementById('mpPmBanco').value;
    const telRaw = document.getElementById('mpPmTelefono').value.replace(/[^\d]/g, '');
    const ced = validarYConstruirCedula(
      document.getElementById('mpPmCedulaTipo').value,
      document.getElementById('mpPmCedulaNum').value
    );
    if (!/^04(12|14|24|16|26)\d{7}$/.test(telRaw)) {
      throw new Error('Ingresa un número de celular venezolano válido de 11 dígitos (ej: 0414-1234567).');
    }
    const telFmt = `${telRaw.slice(0, 4)}-${telRaw.slice(4)}`;
    return `${telFmt} / ${ced} (${banco})`;
  }
  if (nombre.includes('zelle')) {
    return document.getElementById('mpZelleEmail').value.trim().toLowerCase();
  }
  if (nombre.includes('banesco')) {
    const digits = document.getElementById('mpBancoCuenta').value.replace(/\D/g, '');
    if (digits.length !== 20 || !digits.startsWith('0134')) {
      throw new Error('La cuenta Banesco debe tener 20 números y empezar por 0134.');
    }
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 10)}-${digits.slice(10)}`;
  }
  if (canal === 'CRIPTO' || nombre.includes('binance')) {
    return document.getElementById('mpBinanceId').value.trim();
  }
  const swift = document.getElementById('mpWireSwift').value.trim().toUpperCase();
  const cta = document.getElementById('mpWireCuenta').value.trim();
  return `${swift} / Cta ${cta}`;
}

window.eliminarMetodoUsuario = async function (idMetodo) {
  const res = await fetch(`/api/metodos-usuario/${idMetodo}`, { method: 'DELETE' });
  const data = await res.json();
  if (!res.ok) return showAppAlert(data.error, true);
  showAppAlert(data.message);
  await cargarEstadoGeneral();
};

// ==================== ENVÍO DE FORMULARIOS ====================
document.getElementById('formMetodoUsuario').addEventListener('submit', async (e) => {
  e.preventDefault();
  let identificadorCt;
  try {
    identificadorCt = construirIdentificadorMetodo();
  } catch (err) {
    return showAppAlert(err.message, true);
  }

  const res = await fetch('/api/metodos-usuario', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idUsuario: CURRENT_USER.id_usuario,
      idMetodoPlataforma: Number(document.getElementById('mpPlataforma').value),
      identificadorCt,
      titularCuenta: CURRENT_USER.nombre_completo
    })
  });
  const data = await res.json();
  if (!res.ok) return showAppAlert(data.error, true);
  showAppAlert(data.message);
  await cargarEstadoGeneral();
});

document.getElementById('formBilletera').addEventListener('submit', async (e) => {
  e.preventDefault();
  const tipo = document.getElementById('billeteraTipo').value;
  const monto = Number(document.getElementById('billeteraMonto').value);
  const sel = document.getElementById('billeteraMetodoUsuario');
  const opt = sel.options[sel.selectedIndex];
  const nombreCuenta = opt ? opt.textContent : 'tu cuenta';
  const saldoActual = Number(CURRENT_USER.saldo_disponible || 0);
  const nuevoSaldo = tipo === 'CREDITO' ? saldoActual + monto : saldoActual - monto;

  const ok = await pedirConfirmacion({
    titulo: tipo === 'CREDITO' ? 'Confirmar recarga a tu billetera' : 'Confirmar retiro hacia tu cuenta',
    subtitulo: tipo === 'CREDITO' ? 'Verifica los datos antes de acreditar fondos.' : 'Verifica los datos antes de retirar fondos.',
    detalles: [
      [tipo === 'CREDITO' ? 'Origen' : 'Destino', nombreCuenta],
      ['Monto de la operación', `${tipo === 'CREDITO' ? '+' : '-'}${fmtMoney(monto)} USD`],
      ['Tu saldo después de confirmar', fmtMoney(Math.max(0, nuevoSaldo))]
    ],
    textoConfirmar: tipo === 'CREDITO' ? `Confirmar recarga (${fmtMoney(monto)})` : `Confirmar retiro (${fmtMoney(monto)})`
  });
  if (!ok) return;

  const res = await fetch('/api/billetera/recargar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idUsuario: CURRENT_USER.id_usuario,
      tipoOperacion: tipo,
      monto,
      idMetodoUsuario: Number(sel.value),
      descripcion: document.getElementById('billeteraDescripcion').value
    })
  });
  const data = await res.json();
  if (!res.ok) return showAppAlert(data.error, true);
  showAppAlert(data.message);
  document.getElementById('billeteraDescripcion').value = '';
  await cargarEstadoGeneral();
});

document.getElementById('formPrestamo').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/prestamos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idPrestatario: CURRENT_USER.id_usuario,
      proposito: document.getElementById('prestamoProposito').value,
      montoSolicitado: Number(document.getElementById('prestamoMonto').value),
      plazoCuotas: Number(document.getElementById('prestamoPlazo').value)
    })
  });
  const data = await res.json();
  if (!res.ok) return showAppAlert(data.error, true);
  showAppAlert(`¡Solicitud publicada! Ahora otros usuarios pueden invertir en tu préstamo. Cuando cubran el 100%, recibirás el dinero en tu billetera.`);
  document.getElementById('prestamoProposito').value = '';
  await cargarEstadoGeneral();
});

window.aprobarPrestamo = async function (idPrestamo) {
  const res = await fetch(`/api/prestamos/${idPrestamo}/aprobar`, { method: 'POST' });
  const data = await res.json();
  if (!res.ok) {
    showAppAlert(data.error, true);
    await cargarEstadoGeneral();
    return;
  }
  showAppAlert(data.message);
  await cargarEstadoGeneral();
};

document.getElementById('formPagoCuota').addEventListener('submit', async (e) => {
  e.preventDefault();
  const sel = document.getElementById('pagoIdCuota');
  const opt = sel.options[sel.selectedIndex];
  const idCuota = Number(sel.value);
  if (!idCuota) return showAppAlert('No hay cuota seleccionada.', true);

  const montoAbono = Number(document.getElementById('pagoMontoAbono').value);
  const saldoActual = Number(CURRENT_USER.saldo_disponible || 0);
  const deudaMora = Number(opt ? opt.dataset.mora : 0);
  const cubreMora = Math.min(montoAbono, deudaMora);
  const cubreCuota = Math.max(0, Math.round((montoAbono - cubreMora) * 100) / 100);

  const ok = await pedirConfirmacion({
    titulo: 'Confirmar pago de cuota',
    subtitulo: 'El monto se descontará de tu billetera y se repartirá proporcionalmente a tus inversionistas.',
    detalles: [
      ['Cuota seleccionada', opt ? opt.textContent.split(' — ')[0] : `Cuota`],
      ...(deudaMora > 0 ? [['1° Pago de mora', fmtMoney(cubreMora)]] : []),
      ['Abono a cuota (interés + capital)', fmtMoney(cubreCuota)],
      ['Total a descontar de tu billetera', fmtMoney(montoAbono)],
      ['Tu saldo después del pago', fmtMoney(Math.max(0, saldoActual - montoAbono))]
    ],
    textoConfirmar: `Confirmar pago de ${fmtMoney(montoAbono)}`
  });
  if (!ok) return;

  const res = await fetch(`/api/cuotas/${idCuota}/pagar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      montoAbono,
      idMetodoUsuario: null
    })
  });
  const data = await res.json();
  if (!res.ok) return showAppAlert(data.error, true);
  showAppAlert(data.message);
  await cargarEstadoGeneral();
});

document.getElementById('btnSimularMora').addEventListener('click', async () => {
  const idCuota = Number(document.getElementById('pagoIdCuota').value);
  if (!idCuota) return showAppAlert('Seleccione una cuota vigente primero.', true);
  const res = await fetch(`/api/cuotas/${idCuota}/mora`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ diasAtraso: 5 })
  });
  const data = await res.json();
  if (!res.ok) return showAppAlert(data.error, true);
  showAppAlert(data.message);
  await cargarEstadoGeneral();
});

document.getElementById('formFiltros').addEventListener('submit', async (e) => {
  e.preventDefault();
  await aplicarFiltrosHistorial();
});

document.getElementById('btnLimpiarFiltros').addEventListener('click', async () => {
  document.getElementById('filtroMinMonto').value = 0;
  document.getElementById('filtroUsuario').value = '';
  document.getElementById('filtroFechaDesde').value = '';
  document.getElementById('filtroFechaHasta').value = '';
  await aplicarFiltrosHistorial();
});

(async function init() {
  const saved = localStorage.getItem('nexus_p2p_user');
  if (saved) {
    try {
      CURRENT_USER = JSON.parse(saved);
      await entrarAPlataforma();
      return;
    } catch {
      localStorage.removeItem('nexus_p2p_user');
    }
  }
  await cargarCuentasDemo();
})();
