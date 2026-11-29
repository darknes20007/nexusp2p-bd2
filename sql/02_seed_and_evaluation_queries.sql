-- =====================================================================================
-- 6. DATOS DE PRUEBA (DML) Y DEMOSTRACIÓN DE TRANSACCIONES, PROCEDIMIENTOS Y VISTAS
-- =====================================================================================
USE p2p_prestamos_bd2;

-- 6.1 Insertar Roles de Usuario (Corrección del profesor)
INSERT INTO ROL (nombre_rol, descripcion) VALUES
('ADMIN', 'Administrador general de la plataforma y validador de pagos'),
('PRESTATARIO', 'Usuario solicitante de prestamos'),
('INVERSIONISTA', 'Usuario proveedor de liquidez y fondeo de prestamos'),
('MIXTO', 'Usuario habilitado tanto para solicitar prestamos como para invertir');

-- 6.2 Insertar Niveles de Riesgo
INSERT INTO NIVEL_RIESGO (nombre_nivel, tasa_interes_base, tasa_mora_diaria, limite_credito_max) VALUES
('Nivel A - Preferencial', 10.00, 0.250, 20000.00),
('Nivel B - Estandar',     15.00, 0.500, 10000.00),
('Nivel C - Alto Riesgo',  22.00, 1.000,  5000.00);

-- 6.3 Insertar Métodos de Pago OFICIALES DE LA PLATAFORMA (Corrección del profesor)
INSERT INTO METODO_PAGO_PLATAFORMA (nombre_metodo, tipo_canal, proveedor_procesador, moneda, tasa_cambio_usd, comision_pasarela_pct, activo) VALUES
('Zelle USD Directo',            'TRANSFERENCIA',     'Zelle US Clearing',     'USD',  1.0000, 0.00, 1),
('Binance Pay USDT',             'CRIPTO',            'Binance Merchant API',  'USD',  1.0000, 0.50, 1),
('Transferencia Bancaria Banesco','TRANSFERENCIA',    'Banesco Banco Universal','VES', 45.0000, 0.25, 1),
('Pago Movil Interbancario',     'PAGO_MOVIL',        'Suiche 7B / Conexus',   'VES', 45.0000, 0.10, 1),
('Wire Transfer Internacional',  'TRANSFERENCIA',     'SWIFT USD Processor',   'USD',  1.0000, 1.50, 1);

-- 6.4 Insertar Usuarios (El Trigger trg_crear_billetera_usuario crea sus billeteras automáticamente)
-- Nota: password_hash corresponde a SHA-256('123456') para todas las cuentas demo
INSERT INTO USUARIO (cedula_rif, nombre_completo, email, password_hash, id_rol, id_riesgo, estado_kyc) VALUES
('V-24810921', 'Hamad El Troudi (Administrador)',    'admin@nexusp2p.com',        SHA2('123456', 256), 1, 1, 'VERIFICADO'),
('V-19402811', 'Abdul Abujock (Solicitante A)',      'abdul.abujock@mail.com',    SHA2('123456', 256), 2, 1, 'VERIFICADO'),
('V-26119304', 'Khalil Harajil (Solicitante B)',     'khalil.harajil@mail.com',   SHA2('123456', 256), 2, 2, 'VERIFICADO'),
('V-15890231', 'Juan Vrasmatas (Inversor 1)',        'juan.vrasmatas@invest.com', SHA2('123456', 256), 3, 1, 'VERIFICADO'),
('V-17920114', 'Fidel Gonzales (Inversor 2)',        'fidel.gonzales@invest.com', SHA2('123456', 256), 3, 1, 'VERIFICADO'),
('J-40918273', 'Fondo Capital Sur C.A. (Inversor 3)','tesoreria@capitalsur.ve',   SHA2('123456', 256), 3, 1, 'VERIFICADO'),
('V-21330982', 'Rafael Reyes (Inversor 4)',          'rafael.reyes@invest.com',   SHA2('123456', 256), 3, 2, 'VERIFICADO');

-- 6.5 Registrar Métodos de Pago de cada Usuario (basados en METODO_PAGO_PLATAFORMA)
INSERT INTO METODO_PAGO_USUARIO (id_usuario, id_metodo_plataforma, identificador_ct, titular_cuenta, es_predeterminado) VALUES
(1, 1, 'hamad.zelle@p2p.com',          'Hamad El Troudi',        1),
(2, 1, 'abdul.abujock@zelle.com',      'Abdul Abujock',          1),
(2, 4, '0414-5550192 / V-19402811',    'Abdul Abujock',          0),
(3, 3, '0134-0031-88-0311029384',      'Khalil Harajil',         1),
(4, 1, 'juan.vrasmatas@zelle.com',     'Juan Vrasmatas',         1),
(5, 2, 'BINANCE-UID-88291044',         'Fidel Gonzales',         1),
(6, 5, 'US-WIRE-9910023819',           'Fondo Capital Sur C.A.', 1),
(7, 1, 'rafael.reyes@zelle.com',       'Rafael Reyes',           1);

-- 6.6 Cargar saldo inicial a las Billeteras Digitales (El Trigger trg_actualizar_billetera_por_movimiento actualiza BILLETERA)
INSERT INTO MOVIMIENTO_BILLETERA (id_billetera, tipo_movimiento, categoria, monto, saldo_anterior, saldo_posterior, id_metodo_usuario, referencia_movimiento, descripcion) VALUES
(1, 'CREDITO', 'RECARGA_SALDO', 3000.00, 0, 0, 1, 'REC-INIT-001', 'Recarga inicial de saldo en billetera via Zelle USD'),
(2, 'CREDITO', 'RECARGA_SALDO', 1200.00, 0, 0, 2, 'REC-INIT-002', 'Recarga inicial para pago de cuotas via Zelle USD'),
(3, 'CREDITO', 'RECARGA_SALDO',  800.00, 0, 0, 4, 'REC-INIT-003', 'Recarga inicial via Transferencia Banesco'),
(4, 'CREDITO', 'RECARGA_SALDO', 5000.00, 0, 0, 5, 'REC-INIT-004', 'Fondeo de capital para inversiones P2P via Zelle USD'),
(5, 'CREDITO', 'RECARGA_SALDO', 4500.00, 0, 0, 6, 'REC-INIT-005', 'Fondeo de capital para inversiones P2P via Binance Pay USDT'),
(6, 'CREDITO', 'RECARGA_SALDO', 9000.00, 0, 0, 7, 'REC-INIT-006', 'Fondeo institucional via Wire Transfer USD'),
(7, 'CREDITO', 'RECARGA_SALDO', 2500.00, 0, 0, 8, 'REC-INIT-007', 'Fondeo de capital para inversiones P2P via Zelle USD');

-- 6.7 Crear Solicitudes de Préstamos usando fn_calcular_valor_prestamo
-- Préstamo #1: Carlos Mendoza solicita $1,000 a 4 cuotas (Tasa Nivel A = 10% -> Total $1,100)
INSERT INTO PRESTAMO (
    id_prestatario, proposito, monto_solicitado, monto_fondeado, tasa_aplicada,
    comision_porcentaje, plazo_cuotas, monto_total_intereses, monto_total_prestamo,
    saldo_pendiente_prestamo, estado_prestamo
) VALUES (
    2,
    'Expansion de inventario para tienda de tecnologia',
    1000.00,
    0.00,
    10.00,
    5.00,
    4,
    fn_calcular_valor_prestamo(1000.00, 2, 4) - 1000.00,
    fn_calcular_valor_prestamo(1000.00, 2, 4),
    fn_calcular_valor_prestamo(1000.00, 2, 4),
    'PENDIENTE_FONDEO'
);

-- Préstamo #2: Valeria Rojas solicita $2,000 a 5 cuotas (Tasa Nivel B = 15% -> Total $2,300)
INSERT INTO PRESTAMO (
    id_prestatario, proposito, monto_solicitado, monto_fondeado, tasa_aplicada,
    comision_porcentaje, plazo_cuotas, monto_total_intereses, monto_total_prestamo,
    saldo_pendiente_prestamo, estado_prestamo
) VALUES (
    3,
    'Adquisicion de equipos de refrigeracion comercial',
    2000.00,
    0.00,
    15.00,
    5.00,
    5,
    fn_calcular_valor_prestamo(2000.00, 3, 5) - 2000.00,
    fn_calcular_valor_prestamo(2000.00, 3, 5),
    fn_calcular_valor_prestamo(2000.00, 3, 5),
    'PENDIENTE_FONDEO'
);

-- Préstamo #3: Carlos Mendoza solicita $1,500 a 3 cuotas (queda pendiente de fondeo parcial para la Vista 1)
INSERT INTO PRESTAMO (
    id_prestatario, proposito, monto_solicitado, monto_fondeado, tasa_aplicada,
    comision_porcentaje, plazo_cuotas, monto_total_intereses, monto_total_prestamo,
    saldo_pendiente_prestamo, estado_prestamo
) VALUES (
    2,
    'Capital de trabajo para importacion de repuestos',
    1500.00,
    0.00,
    10.00,
    5.00,
    3,
    fn_calcular_valor_prestamo(1500.00, 2, 3) - 1500.00,
    fn_calcular_valor_prestamo(1500.00, 2, 3),
    fn_calcular_valor_prestamo(1500.00, 2, 3),
    'PENDIENTE_FONDEO'
);

-- 6.8 Cargar 4 inversionistas al Préstamo #1 ($1,000 en total: $250 cada uno = 25% c/u)
-- Tal como el ejemplo del enunciado: "debe pagar $100, y hay 4 inversionistas de su prestamo"
INSERT INTO INVERSION_FONDEO (id_prestamo, id_inversionista, monto_invertido, porcentaje_participacion) VALUES
(1, 4, 250.00, 25.0000),
(1, 5, 250.00, 25.0000),
(1, 6, 250.00, 25.0000),
(1, 7, 250.00, 25.0000);

-- Cargar 2 inversionistas al Préstamo #2 ($2,000 en total: $1,200 = 60% y $800 = 40%)
INSERT INTO INVERSION_FONDEO (id_prestamo, id_inversionista, monto_invertido, porcentaje_participacion) VALUES
(2, 6, 1200.00, 60.0000),
(2, 4,  800.00, 40.0000);

-- Cargar 1 inversionista parcial al Préstamo #3 ($600 de $1,500 -> Falta $900 por cubrir)
INSERT INTO INVERSION_FONDEO (id_prestamo, id_inversionista, monto_invertido, porcentaje_participacion) VALUES
(3, 5, 600.00, 40.0000);

-- 6.9 Ejecutar el Procedimiento Almacenado sp_aprobar_prestamo para aprobar Préstamo #1 y Préstamo #2
CALL sp_aprobar_prestamo(1);
CALL sp_aprobar_prestamo(2);

-- 6.10 Registrar una Penalización / Mora sobre la Cuota #2 del Préstamo #1 (para demostrar el pago de Mora + Cuota por renglones)
INSERT INTO MORA_PENALIZACION (id_cuota, dias_atraso, tasa_mora_diaria_aplicada, monto_mora_generada, monto_mora_pagada, estado_mora, motivo_penalizacion)
SELECT id_cuota, 8, 0.250, 20.00, 0.00, 'PENDIENTE', '8 dias de atraso en pago de cuota #2 (0.25% diario)'
  FROM CUOTA
 WHERE id_prestamo = 1 AND num_cuota = 2;

-- 6.11 Ejecutar sp_pagar_cuota:
-- A) Pago completo de la Cuota #1 del Préstamo #1 ($275.00 repartidos entre los 4 inversionistas)
SELECT id_cuota INTO @cuota1_p1 FROM CUOTA WHERE id_prestamo = 1 AND num_cuota = 1;
CALL sp_pagar_cuota(@cuota1_p1, 275.00, 2, 'PAG-P1-C1-001');

-- B) Abono parcial de $120.00 sobre la Cuota #2 del Préstamo #1 (que tiene $20.00 de mora + $275.00 de cuota)
-- El procedimiento aplica primero el renglón de $20.00 a la MORA (dejándola PAGADA) y los $100.00 restantes a la CUOTA (dejándola PARCIAL)
SELECT id_cuota INTO @cuota2_p1 FROM CUOTA WHERE id_prestamo = 1 AND num_cuota = 2;
CALL sp_pagar_cuota(@cuota2_p1, 120.00, 2, 'PAG-P1-C2-PARCIAL');


-- =====================================================================================
-- 7. CONSULTAS PREESCRITAS PARA EVALUACIÓN DEL PROFESOR (14 PUNTOS DE BASE DE DATOS)
-- =====================================================================================

-- [CONSULTA 1] Vista de solicitudes pendientes por aprobar o que aún falten inversionistas:
SELECT * FROM vw_solicitudes_pendientes;

-- [CONSULTA 2] Vista con historial de movimientos bancarios / de billetera:
SELECT * FROM vw_historial_movimientos_bancarios ORDER BY id_movimiento DESC;

-- [CONSULTA 3] Vista generadora de reportes con filtros WHERE (por monto, estado, fechas):
SELECT * FROM vw_reporte_general_plataforma
 WHERE monto_solicitado >= 1000.00
   AND estado_prestamo IN ('APROBADO', 'PENDIENTE_FONDEO', 'SALDADO');

-- [CONSULTA 4] Prueba de Función 1: Cálculo dinámico del valor del préstamo según riesgo del usuario:
SELECT
    u.id_usuario,
    u.nombre_completo,
    nr.nombre_nivel,
    nr.tasa_interes_base AS tasa_pct,
    1000.00 AS monto_simulado,
    fn_calcular_valor_prestamo(1000.00, u.id_usuario, 4) AS valor_total_con_intereses
FROM USUARIO u
INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo;

-- [CONSULTA 5] Prueba de Función 2: Repartición proporcional de un pago de $100 entre los 4 inversionistas del Préstamo #1:
SELECT
    i.id_inversion,
    u.nombre_completo AS inversionista,
    i.monto_invertido,
    i.porcentaje_participacion,
    fn_calcular_reparticion_inversor(100.00, i.id_inversion) AS abono_proporcional_de_100_usd
FROM INVERSION_FONDEO i
INNER JOIN USUARIO u ON i.id_inversionista = u.id_usuario
WHERE i.id_prestamo = 1;

-- [CONSULTA 6] Verificación del modelo Tipo Factura (PAGO) y sus Renglones (DETALLE_PAGO pegando con MORA o con CUOTA):
SELECT
    pg.id_pago,
    pg.referencia_tx,
    pg.tipo_abono,
    pg.monto_total_pagado,
    dp.nro_renglon,
    dp.tipo_renglon,
    dp.id_cuota,
    dp.id_mora,
    dp.monto_renglon,
    dp.descripcion_renglon
FROM PAGO pg
INNER JOIN DETALLE_PAGO dp ON pg.id_pago = dp.id_pago
ORDER BY pg.id_pago, dp.nro_renglon;
