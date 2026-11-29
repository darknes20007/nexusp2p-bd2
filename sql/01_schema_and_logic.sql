-- =====================================================================================
-- PROYECTO FINAL BASE DE DATOS II (20%) - SISTEMA DE PRÉSTAMOS E INVERSIONES P2P
-- Motor compatible: MariaDB / MySQL 8.0+
-- Incluye TODAS las correcciones del Corte 1 + Unidades 3, 4 y 5 (Vistas, Funciones,
-- Triggers, Procedimientos Almacenados con Transacciones TCL, DML y Consultas).
-- =====================================================================================

DROP DATABASE IF EXISTS p2p_prestamos_bd2;
CREATE DATABASE p2p_prestamos_bd2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE p2p_prestamos_bd2;

-- =====================================================================================
-- 1. TABLAS DEL MODELO CORREGIDO (APLICANDO FEEDBACK DEL PROFESOR)
-- =====================================================================================

-- CORRECCIÓN 2A: Roles de Usuario
CREATE TABLE ROL (
    id_rol INT AUTO_INCREMENT PRIMARY KEY,
    nombre_rol VARCHAR(40) NOT NULL UNIQUE, -- 'ADMIN', 'PRESTATARIO', 'INVERSIONISTA', 'MIXTO'
    descripcion VARCHAR(200) NOT NULL
) ENGINE=InnoDB;

-- Clasificación de Riesgo Crediticio
CREATE TABLE NIVEL_RIESGO (
    id_riesgo INT AUTO_INCREMENT PRIMARY KEY,
    nombre_nivel VARCHAR(40) NOT NULL UNIQUE, -- 'A - Bajo Riesgo', 'B - Riesgo Moderado', 'C - Alto Riesgo'
    tasa_interes_base DECIMAL(5,2) NOT NULL,  -- % anual o por periodo (ej. 12.00%)
    tasa_mora_diaria DECIMAL(5,3) NOT NULL,   -- % diario por atraso (ej. 0.500%)
    limite_credito_max DECIMAL(14,2) NOT NULL DEFAULT 10000.00
) ENGINE=InnoDB;

-- Usuarios de la plataforma
CREATE TABLE USUARIO (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    cedula_rif VARCHAR(25) NOT NULL UNIQUE,
    nombre_completo VARCHAR(120) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(128) NOT NULL DEFAULT '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92', -- SHA-256('123456')
    id_rol INT NOT NULL,
    id_riesgo INT NOT NULL,
    estado_kyc ENUM('PENDIENTE', 'VERIFICADO', 'RECHAZADO') NOT NULL DEFAULT 'VERIFICADO',
    fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_usuario_rol FOREIGN KEY (id_rol) REFERENCES ROL(id_rol),
    CONSTRAINT fk_usuario_riesgo FOREIGN KEY (id_riesgo) REFERENCES NIVEL_RIESGO(id_riesgo)
) ENGINE=InnoDB;

-- CORRECCIÓN 2B: Métodos de Pago de la PLATAFORMA (Catálogo maestro controlado por la plataforma)
-- Evita que el usuario registre monedas o procesadores inexistentes (ej. Euros sin procesador).
CREATE TABLE METODO_PAGO_PLATAFORMA (
    id_metodo_plataforma INT AUTO_INCREMENT PRIMARY KEY,
    nombre_metodo VARCHAR(80) NOT NULL,      -- Ej: 'Transferencia Bancaria Nacional', 'Zelle', 'Binance Pay', 'Pago Móvil'
    tipo_canal ENUM('TRANSFERENCIA', 'BILLETERA_EXTERNA', 'TARJETA', 'CRIPTO', 'PAGO_MOVIL') NOT NULL,
    proveedor_procesador VARCHAR(80) NOT NULL, -- Ej: 'Banco Mercantil', 'Zelle US', 'Binance Pay API'
    moneda CHAR(3) NOT NULL DEFAULT 'USD',   -- Moneda validada por la plataforma ('USD', 'VES', 'USDT')
    tasa_cambio_usd DECIMAL(12,4) NOT NULL DEFAULT 1.0000,
    comision_pasarela_pct DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    activo TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- CORRECCIÓN 2C: Métodos de Pago registrados por el USUARIO (basados obligatoriamente en METODO_PAGO_PLATAFORMA)
CREATE TABLE METODO_PAGO_USUARIO (
    id_metodo_usuario INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    id_metodo_plataforma INT NOT NULL,
    identificador_ct VARCHAR(120) NOT NULL,  -- Número de cuenta, correo Zelle, teléfono o wallet ID
    titular_cuenta VARCHAR(120) NOT NULL,
    es_predeterminado TINYINT(1) NOT NULL DEFAULT 0,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mpu_usuario FOREIGN KEY (id_usuario) REFERENCES USUARIO(id_usuario),
    CONSTRAINT fk_mpu_plataforma FOREIGN KEY (id_metodo_plataforma) REFERENCES METODO_PAGO_PLATAFORMA(id_metodo_plataforma)
) ENGINE=InnoDB;

-- CORRECCIÓN 3A: Billetera Digital por Usuario
CREATE TABLE BILLETERA (
    id_billetera INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL UNIQUE,
    saldo_disponible DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    saldo_comprometido DECIMAL(14,2) NOT NULL DEFAULT 0.00, -- Saldo reservado en solicitudes aún no desembolsadas
    moneda CHAR(3) NOT NULL DEFAULT 'USD',
    estado_billetera ENUM('ACTIVA', 'BLOQUEADA') NOT NULL DEFAULT 'ACTIVA',
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_billetera_usuario FOREIGN KEY (id_usuario) REFERENCES USUARIO(id_usuario),
    CONSTRAINT chk_saldo_no_negativo CHECK (saldo_disponible >= 0.00)
) ENGINE=InnoDB;

-- CORRECCIÓN 4A: Préstamos con manipulación explícita de STATUS (incluyendo 'SALDADO') y control de fondeo/deuda
CREATE TABLE PRESTAMO (
    id_prestamo INT AUTO_INCREMENT PRIMARY KEY,
    id_prestatario INT NOT NULL,
    proposito VARCHAR(200) NOT NULL,
    monto_solicitado DECIMAL(14,2) NOT NULL,
    monto_fondeado DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    tasa_aplicada DECIMAL(5,2) NOT NULL,           -- % de interés aplicado según NIVEL_RIESGO
    comision_porcentaje DECIMAL(5,2) NOT NULL DEFAULT 5.00, -- % comisión de plataforma sobre intereses
    plazo_cuotas INT NOT NULL,                     -- Número de cuotas mensuales
    monto_total_intereses DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    monto_total_prestamo DECIMAL(14,2) NOT NULL DEFAULT 0.00, -- Capital + Intereses calculados por función
    saldo_pendiente_prestamo DECIMAL(14,2) NOT NULL DEFAULT 0.00, -- Para saber cuándo está SALDADO
    estado_prestamo ENUM(
        'PENDIENTE_FONDEO',
        'FONDEADO_POR_APROBAR',
        'APROBADO',
        'EN_MORA',
        'SALDADO',
        'CANCELADO'
    ) NOT NULL DEFAULT 'PENDIENTE_FONDEO',
    fecha_solicitud DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_aprobacion DATETIME NULL,
    fecha_saldado DATETIME NULL,
    CONSTRAINT fk_prestamo_prestatario FOREIGN KEY (id_prestatario) REFERENCES USUARIO(id_usuario)
) ENGINE=InnoDB;

-- CORRECCIÓN 4B: Inversiones / Fondeo con manipulación explícita de STATUS ('COMPROMETIDA', 'ACTIVA', 'SALDADA', 'RETIRADA')
CREATE TABLE INVERSION_FONDEO (
    id_inversion INT AUTO_INCREMENT PRIMARY KEY,
    id_prestamo INT NOT NULL,
    id_inversionista INT NOT NULL,
    monto_invertido DECIMAL(14,2) NOT NULL,
    porcentaje_participacion DECIMAL(7,4) NOT NULL, -- Ej: 25.0000 para 25% del préstamo
    capital_recuperado DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    interes_recibido_acum DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    mora_recibida_acum DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    estado_inversion ENUM('COMPROMETIDA', 'ACTIVA', 'SALDADA', 'RETIRADA') NOT NULL DEFAULT 'COMPROMETIDA',
    fecha_inversion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_inv_prestamo FOREIGN KEY (id_prestamo) REFERENCES PRESTAMO(id_prestamo),
    CONSTRAINT fk_inv_inversionista FOREIGN KEY (id_inversionista) REFERENCES USUARIO(id_usuario)
) ENGINE=InnoDB;

-- Cronograma de Cuotas del Préstamo
CREATE TABLE CUOTA (
    id_cuota INT AUTO_INCREMENT PRIMARY KEY,
    id_prestamo INT NOT NULL,
    num_cuota INT NOT NULL,
    fecha_vencimiento DATE NOT NULL,
    capital_cuota DECIMAL(14,2) NOT NULL,
    interes_cuota DECIMAL(14,2) NOT NULL,
    monto_total_cuota DECIMAL(14,2) NOT NULL,
    monto_abonado_cuota DECIMAL(14,2) NOT NULL DEFAULT 0.00, -- Soporta abonos parciales o pago completo
    estado_cuota ENUM('PENDIENTE', 'PARCIAL', 'PAGADA', 'VENCIDA') NOT NULL DEFAULT 'PENDIENTE',
    CONSTRAINT fk_cuota_prestamo FOREIGN KEY (id_prestamo) REFERENCES PRESTAMO(id_prestamo),
    UNIQUE KEY uk_prestamo_num_cuota (id_prestamo, num_cuota)
) ENGINE=InnoDB;

-- CORRECCIÓN 1A: Entidad dedicada a la manipulación de PENALIZACIONES Y MORAS por cuota vencida
CREATE TABLE MORA_PENALIZACION (
    id_mora INT AUTO_INCREMENT PRIMARY KEY,
    id_cuota INT NOT NULL,
    dias_atraso INT NOT NULL,
    tasa_mora_diaria_aplicada DECIMAL(5,3) NOT NULL,
    monto_mora_generada DECIMAL(14,2) NOT NULL,
    monto_mora_pagada DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    estado_mora ENUM('PENDIENTE', 'PARCIAL', 'PAGADA', 'EXONERADA') NOT NULL DEFAULT 'PENDIENTE',
    motivo_penalizacion VARCHAR(180) NOT NULL DEFAULT 'Recargo por atraso en fecha de vencimiento de cuota',
    fecha_generacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mora_cuota FOREIGN KEY (id_cuota) REFERENCES CUOTA(id_cuota)
) ENGINE=InnoDB;

-- CORRECCIÓN 1B: Cabecera de PAGO (como una Factura / Orden de pago)
CREATE TABLE PAGO (
    id_pago INT AUTO_INCREMENT PRIMARY KEY,
    id_prestamo INT NOT NULL,
    id_usuario_pagador INT NOT NULL,
    id_metodo_usuario INT NULL,               -- Método usado o NULL si fue debitado directo de su Billetera Digital
    monto_total_pagado DECIMAL(14,2) NOT NULL,
    referencia_tx VARCHAR(80) NOT NULL UNIQUE,
    tipo_abono ENUM('PAGO_COMPLETO', 'ABONO_PARCIAL') NOT NULL DEFAULT 'PAGO_COMPLETO',
    estado_verif ENUM('PENDIENTE', 'APROBADO', 'RECHAZADO') NOT NULL DEFAULT 'APROBADO',
    fecha_pago DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pago_prestamo FOREIGN KEY (id_prestamo) REFERENCES PRESTAMO(id_prestamo),
    CONSTRAINT fk_pago_usuario FOREIGN KEY (id_usuario_pagador) REFERENCES USUARIO(id_usuario),
    CONSTRAINT fk_pago_metodo_usr FOREIGN KEY (id_metodo_usuario) REFERENCES METODO_PAGO_USUARIO(id_metodo_usuario)
) ENGINE=InnoDB;

-- CORRECCIÓN 1C: DETALLE_PAGO (Los renglones de la factura/pago: cada renglón pega con la MORA o con la CUOTA)
CREATE TABLE DETALLE_PAGO (
    id_detalle_pago INT AUTO_INCREMENT PRIMARY KEY,
    id_pago INT NOT NULL,
    nro_renglon INT NOT NULL,
    tipo_renglon ENUM('MORA', 'CUOTA_INTERES', 'CUOTA_CAPITAL') NOT NULL,
    id_cuota INT NOT NULL,                    -- Cuota a la que aplica
    id_mora INT NULL,                         -- Si tipo_renglon = 'MORA', apunta a MORA_PENALIZACION; si es cuota, NULL
    monto_renglon DECIMAL(14,2) NOT NULL,
    descripcion_renglon VARCHAR(200) NOT NULL,
    CONSTRAINT fk_det_pago FOREIGN KEY (id_pago) REFERENCES PAGO(id_pago) ON DELETE CASCADE,
    CONSTRAINT fk_det_cuota FOREIGN KEY (id_cuota) REFERENCES CUOTA(id_cuota),
    CONSTRAINT fk_det_mora FOREIGN KEY (id_mora) REFERENCES MORA_PENALIZACION(id_mora)
) ENGINE=InnoDB;

-- Liquidación proporcional que recibe cada inversionista por cada pago recibido
CREATE TABLE LIQUIDACION_INVERSOR (
    id_liquidacion INT AUTO_INCREMENT PRIMARY KEY,
    id_pago INT NOT NULL,
    id_inversion INT NOT NULL,
    capital_recibido DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    interes_recibido DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    mora_recibida DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    comision_retenida DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    monto_neto_acreditado DECIMAL(14,2) NOT NULL,
    fecha_liquidacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_liq_pago FOREIGN KEY (id_pago) REFERENCES PAGO(id_pago),
    CONSTRAINT fk_liq_inversion FOREIGN KEY (id_inversion) REFERENCES INVERSION_FONDEO(id_inversion)
) ENGINE=InnoDB;

-- CORRECCIÓN 3B: Movimientos detallados de la Billetera Digital (Todos los DÉBITOS y CRÉDITOS)
CREATE TABLE MOVIMIENTO_BILLETERA (
    id_movimiento INT AUTO_INCREMENT PRIMARY KEY,
    id_billetera INT NOT NULL,
    tipo_movimiento ENUM('CREDITO', 'DEBITO') NOT NULL,
    categoria ENUM(
        'RECARGA_SALDO',
        'RETIRO_SALDO',
        'FONDEO_PRESTAMO',
        'DESEMBOLSO_PRESTAMO',
        'PAGO_CUOTA_PRESTAMO',
        'PAGO_MORA_PRESTAMO',
        'RENDIMIENTO_INVERSION',
        'COMISION_PLATAFORMA'
    ) NOT NULL,
    monto DECIMAL(14,2) NOT NULL,
    saldo_anterior DECIMAL(14,2) NOT NULL,
    saldo_posterior DECIMAL(14,2) NOT NULL,
    id_metodo_usuario INT NULL,
    id_prestamo INT NULL,
    id_pago INT NULL,
    referencia_movimiento VARCHAR(80) NOT NULL,
    descripcion VARCHAR(240) NOT NULL,
    fecha_movimiento DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mov_billetera FOREIGN KEY (id_billetera) REFERENCES BILLETERA(id_billetera),
    CONSTRAINT fk_mov_metodo_usr FOREIGN KEY (id_metodo_usuario) REFERENCES METODO_PAGO_USUARIO(id_metodo_usuario),
    CONSTRAINT fk_mov_prestamo FOREIGN KEY (id_prestamo) REFERENCES PRESTAMO(id_prestamo),
    CONSTRAINT fk_mov_pago FOREIGN KEY (id_pago) REFERENCES PAGO(id_pago)
) ENGINE=InnoDB;

-- =====================================================================================
-- 2. FUNCIONES ALMACENADAS (REQUISITOS DE EVALUACIÓN - 14 PUNTOS)
-- =====================================================================================

DELIMITER $$

-- FUNCIÓN 1: Cálculo dinámico del valor total del préstamo con la tasa de interés
-- en base a la clasificación de riesgo (NIVEL_RIESGO) del usuario solicitante.
CREATE FUNCTION fn_calcular_valor_prestamo(
    p_monto_solicitado DECIMAL(14,2),
    p_id_usuario INT,
    p_plazo_cuotas INT
) RETURNS DECIMAL(14,2)
DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE v_tasa_base DECIMAL(5,2) DEFAULT 12.00;
    DECLARE v_interes_total DECIMAL(14,2);
    DECLARE v_valor_total DECIMAL(14,2);

    SELECT nr.tasa_interes_base
      INTO v_tasa_base
      FROM USUARIO u
      INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
     WHERE u.id_usuario = p_id_usuario
     LIMIT 1;

    -- Interés simple proporcional al plazo o tasa plana del periodo según clasificación
    SET v_interes_total = ROUND(p_monto_solicitado * (v_tasa_base / 100.00), 2);
    SET v_valor_total = ROUND(p_monto_solicitado + v_interes_total, 2);

    RETURN v_valor_total;
END$$

-- FUNCIÓN 2: Función que abstrae la repartición en base al cálculo de cuánto dinero
-- le corresponde a cada inversionista una vez pague el solicitante una cuota de su préstamo.
-- Ejemplo: si se pagan $100 y hay 4 inversionistas, calcula exactamente la porción del inversionista.
CREATE FUNCTION fn_calcular_reparticion_inversor(
    p_monto_pagado DECIMAL(14,2),
    p_id_inversion INT
) RETURNS DECIMAL(14,2)
DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE v_monto_invertido DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_monto_solicitado DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_proporcion DECIMAL(10,6) DEFAULT 0.000000;
    DECLARE v_corresponde DECIMAL(14,2) DEFAULT 0.00;

    SELECT i.monto_invertido, p.monto_solicitado
      INTO v_monto_invertido, v_monto_solicitado
      FROM INVERSION_FONDEO i
      INNER JOIN PRESTAMO p ON i.id_prestamo = p.id_prestamo
     WHERE i.id_inversion = p_id_inversion
     LIMIT 1;

    IF v_monto_solicitado > 0 THEN
        SET v_proporcion = v_monto_invertido / v_monto_solicitado;
        SET v_corresponde = ROUND(p_monto_pagado * v_proporcion, 2);
    END IF;

    RETURN v_corresponde;
END$$

-- =====================================================================================
-- 3. TRIGGERS (AUTOMATIZACIÓN DE BILLETERA, PRÉSTAMOS E INVERSIONISTAS)
-- =====================================================================================

-- TRIGGER 1: Al insertar un usuario, crear automáticamente su Billetera Digital en $0.00
CREATE TRIGGER trg_crear_billetera_usuario
AFTER INSERT ON USUARIO
FOR EACH ROW
BEGIN
    INSERT INTO BILLETERA (id_usuario, saldo_disponible, saldo_comprometido, moneda)
    VALUES (NEW.id_usuario, 0.00, 0.00, 'USD');
END$$

-- TRIGGER 2: Antes de insertar un movimiento en MOVIMIENTO_BILLETERA, calcula
-- automáticamente saldo_anterior, saldo_posterior y actualiza BILLETERA.
CREATE TRIGGER trg_actualizar_billetera_por_movimiento
BEFORE INSERT ON MOVIMIENTO_BILLETERA
FOR EACH ROW
BEGIN
    DECLARE v_saldo_actual DECIMAL(14,2);

    SELECT saldo_disponible
      INTO v_saldo_actual
      FROM BILLETERA
     WHERE id_billetera = NEW.id_billetera
     FOR UPDATE;

    SET NEW.saldo_anterior = v_saldo_actual;

    IF NEW.tipo_movimiento = 'CREDITO' THEN
        SET NEW.saldo_posterior = ROUND(v_saldo_actual + NEW.monto, 2);
    ELSE
        IF v_saldo_actual < NEW.monto THEN
            SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Error de Billetera: Saldo disponible insuficiente para realizar el debito.';
        END IF;
        SET NEW.saldo_posterior = ROUND(v_saldo_actual - NEW.monto, 2);
    END IF;

    UPDATE BILLETERA
       SET saldo_disponible = NEW.saldo_posterior
     WHERE id_billetera = NEW.id_billetera;
END$$

-- TRIGGER 3: Actualización automática de préstamo (monto fondeado, porcentaje y estado)
-- una vez vayan ingresando inversionistas a la solicitud de préstamo.
CREATE TRIGGER trg_before_insert_inversion
BEFORE INSERT ON INVERSION_FONDEO
FOR EACH ROW
BEGIN
    DECLARE v_id_prestatario INT;
    DECLARE v_monto_solicitado DECIMAL(14,2);
    DECLARE v_monto_fondeado DECIMAL(14,2);
    DECLARE v_estado VARCHAR(40);
    DECLARE v_pendiente DECIMAL(14,2);

    SELECT id_prestatario, monto_solicitado, monto_fondeado, estado_prestamo
      INTO v_id_prestatario, v_monto_solicitado, v_monto_fondeado, v_estado
      FROM PRESTAMO
     WHERE id_prestamo = NEW.id_prestamo
     FOR UPDATE;

    IF NEW.id_inversionista = v_id_prestatario THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Operacion no permitida: Un usuario no puede invertir en su propia solicitud de prestamo.';
    END IF;

    IF v_estado NOT IN ('PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR') THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'El prestamo ya no admite nuevos inversionistas porque ya fue aprobado o cerrado.';
    END IF;

    SET v_pendiente = ROUND(v_monto_solicitado - v_monto_fondeado, 2);

    IF NEW.monto_invertido <= 0 OR NEW.monto_invertido > v_pendiente THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'El monto de inversion excede el monto pendiente por cubrir del prestamo.';
    END IF;

    SET NEW.porcentaje_participacion = ROUND((NEW.monto_invertido / v_monto_solicitado) * 100.00, 4);
END$$

CREATE TRIGGER trg_after_insert_inversion
AFTER INSERT ON INVERSION_FONDEO
FOR EACH ROW
BEGIN
    DECLARE v_nuevo_fondeo DECIMAL(14,2);
    DECLARE v_monto_solicitado DECIMAL(14,2);

    SELECT monto_solicitado, monto_fondeado + NEW.monto_invertido
      INTO v_monto_solicitado, v_nuevo_fondeo
      FROM PRESTAMO
     WHERE id_prestamo = NEW.id_prestamo;

    UPDATE PRESTAMO
       SET monto_fondeado = v_nuevo_fondeo,
           estado_prestamo = CASE
               WHEN v_nuevo_fondeo >= v_monto_solicitado THEN 'FONDEADO_POR_APROBAR'
               ELSE 'PENDIENTE_FONDEO'
           END
     WHERE id_prestamo = NEW.id_prestamo;
END$$

-- =====================================================================================
-- 4. PROCEDIMIENTOS ALMACENADOS CON TRANSACCIONES (REQUISITOS DE EVALUACIÓN)
-- =====================================================================================

-- PROCEDIMIENTO 1: Aprobación de Préstamo con Transacción (ROLLBACK / Retiro de inversionista sin saldo)
-- "una vez se apruebe el prestamo debemos retirar el saldo a los inversionistas y sumarselo al
-- solicitante en su cuenta, este procedimiento debe hacer toda la gestión, este proceso debe estar
-- dentro de una transacción por si algun inversionista deja de tener el saldo disponible para
-- disparar una alerta y rollback a todo, como retirar al inversionista dentro de la solicitud.
-- Si todo OK ajustar importante los movimientos en las billeteras y actualización del prestamo."
CREATE PROCEDURE sp_aprobar_prestamo(
    IN p_id_prestamo INT
)
BEGIN
    DECLARE v_id_prestatario INT;
    DECLARE v_billetera_prestatario INT;
    DECLARE v_nombre_solicitante VARCHAR(120) DEFAULT '';
    DECLARE v_proposito VARCHAR(200) DEFAULT '';
    DECLARE v_monto_solicitado DECIMAL(14,2);
    DECLARE v_monto_fondeado DECIMAL(14,2);
    DECLARE v_monto_total_prestamo DECIMAL(14,2);
    DECLARE v_monto_total_intereses DECIMAL(14,2);
    DECLARE v_plazo_cuotas INT;
    DECLARE v_estado_prestamo VARCHAR(40);

    DECLARE v_id_inversion INT;
    DECLARE v_id_inversionista INT;
    DECLARE v_billetera_inversor INT;
    DECLARE v_monto_invertido DECIMAL(14,2);
    DECLARE v_saldo_inversor DECIMAL(14,2);
    DECLARE v_inversor_fallido INT DEFAULT NULL;
    DECLARE v_inversion_fallida INT DEFAULT NULL;
    DECLARE v_monto_fallido DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_nombre_fallido VARCHAR(120) DEFAULT '';

    DECLARE v_i INT DEFAULT 1;
    DECLARE v_capital_cuota DECIMAL(14,2);
    DECLARE v_interes_cuota DECIMAL(14,2);
    DECLARE v_capital_acum DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_interes_acum DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_done INT DEFAULT 0;
    DECLARE v_msg VARCHAR(255);

    DECLARE cur_inversores CURSOR FOR
        SELECT i.id_inversion, i.id_inversionista, i.monto_invertido, b.id_billetera, b.saldo_disponible, u.nombre_completo
          FROM INVERSION_FONDEO i
          INNER JOIN BILLETERA b ON b.id_usuario = i.id_inversionista
          INNER JOIN USUARIO u ON u.id_usuario = i.id_inversionista
         WHERE i.id_prestamo = p_id_prestamo
           AND i.estado_inversion = 'COMPROMETIDA';

    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

    -- Validar existencia y fondeo del préstamo
    SELECT p.id_prestatario, u.nombre_completo, p.proposito,
           p.monto_solicitado, p.monto_fondeado, p.monto_total_prestamo,
           p.monto_total_intereses, p.plazo_cuotas, p.estado_prestamo
      INTO v_id_prestatario, v_nombre_solicitante, v_proposito,
           v_monto_solicitado, v_monto_fondeado, v_monto_total_prestamo,
           v_monto_total_intereses, v_plazo_cuotas, v_estado_prestamo
      FROM PRESTAMO p
      INNER JOIN USUARIO u ON p.id_prestatario = u.id_usuario
     WHERE p.id_prestamo = p_id_prestamo;

    IF v_estado_prestamo NOT IN ('PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR') THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'El prestamo ya fue aprobado o cancelado previamente.';
    END IF;

    IF v_monto_fondeado < v_monto_solicitado THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'No se puede aprobar: aun faltan inversionistas para cubrir el 100% del monto solicitado.';
    END IF;

    SELECT id_billetera INTO v_billetera_prestatario
      FROM BILLETERA
     WHERE id_usuario = v_id_prestatario;

    -- INICIO DE LA TRANSACCIÓN DE DESEMBOLSO
    START TRANSACTION;

    OPEN cur_inversores;
    read_loop: LOOP
        FETCH cur_inversores INTO v_id_inversion, v_id_inversionista, v_monto_invertido, v_billetera_inversor, v_saldo_inversor, v_nombre_fallido;
        IF v_done = 1 THEN
            LEAVE read_loop;
        END IF;

        -- Verificar si el inversionista sigue teniendo el saldo disponible
        IF v_saldo_inversor < v_monto_invertido THEN
            SET v_inversor_fallido = v_id_inversionista;
            SET v_inversion_fallida = v_id_inversion;
            SET v_monto_fallido = v_monto_invertido;
            LEAVE read_loop;
        END IF;

        -- Retirar saldo al inversionista (El trigger trg_actualizar_billetera_por_movimiento actualiza BILLETERA)
        INSERT INTO MOVIMIENTO_BILLETERA (
            id_billetera, tipo_movimiento, categoria, monto, saldo_anterior, saldo_posterior,
            id_prestamo, referencia_movimiento, descripcion
        ) VALUES (
            v_billetera_inversor, 'DEBITO', 'FONDEO_PRESTAMO', v_monto_invertido, 0, 0,
            p_id_prestamo, CONCAT('FND-P', p_id_prestamo, '-I', v_id_inversion),
            CONCAT('Dinero entregado para financiar el prestamo de ', SUBSTRING_INDEX(v_nombre_solicitante, ' (', 1), ' («', LEFT(v_proposito, 55), '»)')
        );

        -- Activar la inversión
        UPDATE INVERSION_FONDEO
           SET estado_inversion = 'ACTIVA'
         WHERE id_inversion = v_id_inversion;
    END LOOP;
    CLOSE cur_inversores;

    -- Si algún inversionista no tuvo saldo disponible: ROLLBACK a todo el desembolso,
    -- retirar al inversionista moroso de la solicitud y disparar alerta!
    IF v_inversion_fallida IS NOT NULL THEN
        ROLLBACK;

        -- Retirar al inversionista sin fondos de la solicitud y reabrir el cupo de fondeo
        START TRANSACTION;
        UPDATE INVERSION_FONDEO
           SET estado_inversion = 'RETIRADA'
         WHERE id_inversion = v_inversion_fallida;

        UPDATE PRESTAMO
           SET monto_fondeado = ROUND(monto_fondeado - v_monto_fallido, 2),
               estado_prestamo = 'PENDIENTE_FONDEO'
         WHERE id_prestamo = p_id_prestamo;
        COMMIT;

        SET v_msg = CONCAT('ALERTA TRANSACCIONAL (ROLLBACK): El inversionista ', v_nombre_fallido,
                           ' no posee saldo suficiente ($', v_monto_fallido,
                           '). Se deshizo la aprobacion y se retiro su participacion de la solicitud.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;

    -- Si todos los inversionistas tenían saldo OK: Acreditar el dinero en la billetera del solicitante
    INSERT INTO MOVIMIENTO_BILLETERA (
        id_billetera, tipo_movimiento, categoria, monto, saldo_anterior, saldo_posterior,
        id_prestamo, referencia_movimiento, descripcion
    ) VALUES (
        v_billetera_prestatario, 'CREDITO', 'DESEMBOLSO_PRESTAMO', v_monto_solicitado, 0, 0,
        p_id_prestamo, CONCAT('DES-P', p_id_prestamo, '-', UNIX_TIMESTAMP()),
        CONCAT('Dinero recibido en tu billetera por tu prestamo aprobado («', LEFT(v_proposito, 60), '»)')
    );

    -- Generar el cronograma de cuotas del préstamo
    WHILE v_i <= v_plazo_cuotas DO
        IF v_i < v_plazo_cuotas THEN
            SET v_capital_cuota = ROUND(v_monto_solicitado / v_plazo_cuotas, 2);
            SET v_interes_cuota = ROUND(v_monto_total_intereses / v_plazo_cuotas, 2);
            SET v_capital_acum = v_capital_acum + v_capital_cuota;
            SET v_interes_acum = v_interes_acum + v_interes_cuota;
        ELSE
            SET v_capital_cuota = ROUND(v_monto_solicitado - v_capital_acum, 2);
            SET v_interes_cuota = ROUND(v_monto_total_intereses - v_interes_acum, 2);
        END IF;

        INSERT INTO CUOTA (
            id_prestamo, num_cuota, fecha_vencimiento,
            capital_cuota, interes_cuota, monto_total_cuota, monto_abonado_cuota, estado_cuota
        ) VALUES (
            p_id_prestamo, v_i, DATE_ADD(CURDATE(), INTERVAL v_i MONTH),
            v_capital_cuota, v_interes_cuota, ROUND(v_capital_cuota + v_interes_cuota, 2), 0.00, 'PENDIENTE'
        );

        SET v_i = v_i + 1;
    END WHILE;

    -- Actualizar estado del préstamo a APROBADO
    UPDATE PRESTAMO
       SET estado_prestamo = 'APROBADO',
           saldo_pendiente_prestamo = v_monto_total_prestamo,
           fecha_aprobacion = NOW()
     WHERE id_prestamo = p_id_prestamo;

    COMMIT;
END$$

-- PROCEDIMIENTO 2: Pago o Abono Parcial de Cuota (y Mora si existe) con Repartición a Inversionistas
-- "el proceso de recibir el pago o abono a una cuota, restar saldo al solicitante, y calcular
-- cuanto debe ingresarse de dinero a cada inversionista de manera proporcional en base a su inversión,
-- importante almacenar los movimientos en historico de su billetera."
-- Además, implementa el feedback del profesor: Cabecera PAGO y renglones DETALLE_PAGO donde
-- cada renglón pega con la MORA o con la CUOTA (interés / capital) como una factura y sus renglones.
CREATE PROCEDURE sp_pagar_cuota(
    IN p_id_cuota INT,
    IN p_monto_abono DECIMAL(14,2),
    IN p_id_metodo_usuario INT,
    IN p_referencia_tx VARCHAR(80)
)
BEGIN
    DECLARE v_id_prestamo INT;
    DECLARE v_num_cuota INT;
    DECLARE v_id_prestatario INT;
    DECLARE v_nombre_pagador VARCHAR(120) DEFAULT '';
    DECLARE v_proposito VARCHAR(200) DEFAULT '';
    DECLARE v_billetera_prestatario INT;
    DECLARE v_comision_pct DECIMAL(5,2);
    DECLARE v_capital_cuota DECIMAL(14,2);
    DECLARE v_interes_cuota DECIMAL(14,2);
    DECLARE v_monto_total_cuota DECIMAL(14,2);
    DECLARE v_monto_abonado_cuota DECIMAL(14,2);
    DECLARE v_deuda_cuota DECIMAL(14,2);
    DECLARE v_estado_cuota VARCHAR(30);

    DECLARE v_id_mora INT DEFAULT NULL;
    DECLARE v_deuda_mora DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_abono_mora DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_nuevo_pagado_mora DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_abono_cuota DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_nuevo_abonado_cuota DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_abono_interes DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_abono_capital DECIMAL(14,2) DEFAULT 0.00;
    DECLARE v_remanente DECIMAL(14,2) DEFAULT 0.00;

    DECLARE v_id_pago INT;
    DECLARE v_renglon INT DEFAULT 1;
    DECLARE v_tipo_abono VARCHAR(20);

    DECLARE v_id_inversion INT;
    DECLARE v_id_inversionista INT;
    DECLARE v_billetera_inversor INT;
    DECLARE v_cap_inv DECIMAL(14,2);
    DECLARE v_int_inv DECIMAL(14,2);
    DECLARE v_mora_inv DECIMAL(14,2);
    DECLARE v_comision_inv DECIMAL(14,2);
    DECLARE v_neto_inv DECIMAL(14,2);
    DECLARE v_cuotas_pendientes INT DEFAULT 0;
    DECLARE v_moras_pendientes INT DEFAULT 0;
    DECLARE v_done INT DEFAULT 0;

    DECLARE cur_liq CURSOR FOR
        SELECT i.id_inversion, i.id_inversionista, b.id_billetera
          FROM INVERSION_FONDEO i
          INNER JOIN BILLETERA b ON b.id_usuario = i.id_inversionista
         WHERE i.id_prestamo = v_id_prestamo
           AND i.estado_inversion IN ('ACTIVA', 'SALDADA');

    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    -- Obtener datos de la cuota y del préstamo
    SELECT c.id_prestamo, c.num_cuota, c.capital_cuota, c.interes_cuota, c.monto_total_cuota,
           c.monto_abonado_cuota, c.estado_cuota, p.id_prestatario, p.comision_porcentaje,
           u.nombre_completo, p.proposito
      INTO v_id_prestamo, v_num_cuota, v_capital_cuota, v_interes_cuota, v_monto_total_cuota,
           v_monto_abonado_cuota, v_estado_cuota, v_id_prestatario, v_comision_pct,
           v_nombre_pagador, v_proposito
      FROM CUOTA c
      INNER JOIN PRESTAMO p ON c.id_prestamo = p.id_prestamo
      INNER JOIN USUARIO u ON p.id_prestatario = u.id_usuario
     WHERE c.id_cuota = p_id_cuota
     FOR UPDATE;

    IF v_estado_cuota = 'PAGADA' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Esta cuota ya se encuentra totalmente pagada.';
    END IF;

    SET v_deuda_cuota = ROUND(v_monto_total_cuota - v_monto_abonado_cuota, 2);

    -- Verificar si existe una mora activa para esta cuota
    SELECT id_mora, ROUND(monto_mora_generada - monto_mora_pagada, 2)
      INTO v_id_mora, v_deuda_mora
      FROM MORA_PENALIZACION
     WHERE id_cuota = p_id_cuota
       AND estado_mora IN ('PENDIENTE', 'PARCIAL')
     ORDER BY id_mora DESC
     LIMIT 1;

    IF v_id_mora IS NULL THEN
        SET v_deuda_mora = 0.00;
    END IF;

    IF p_monto_abono <= 0 OR p_monto_abono > ROUND(v_deuda_cuota + v_deuda_mora, 2) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'El monto a pagar debe ser mayor a 0 y no exceder la deuda total de la cuota mas su mora.';
    END IF;

    SELECT id_billetera INTO v_billetera_prestatario
      FROM BILLETERA
     WHERE id_usuario = v_id_prestatario
     FOR UPDATE;

    IF p_monto_abono = ROUND(v_deuda_cuota + v_deuda_mora, 2) THEN
        SET v_tipo_abono = 'PAGO_COMPLETO';
    ELSE
        SET v_tipo_abono = 'ABONO_PARCIAL';
    END IF;

    -- 1. Crear cabecera de PAGO (Factura / Orden de pago)
    INSERT INTO PAGO (
        id_prestamo, id_usuario_pagador, id_metodo_usuario,
        monto_total_pagado, referencia_tx, tipo_abono, estado_verif
    ) VALUES (
        v_id_prestamo, v_id_prestatario, p_id_metodo_usuario,
        p_monto_abono, p_referencia_tx, v_tipo_abono, 'APROBADO'
    );
    SET v_id_pago = LAST_INSERT_ID();

    SET v_remanente = p_monto_abono;

    -- 2. Si hay mora vigente, el primer renglón de DETALLE_PAGO pega con MORA_PENALIZACION
    IF v_deuda_mora > 0 AND v_remanente > 0 THEN
        SET v_abono_mora = LEAST(v_remanente, v_deuda_mora);
        SET v_remanente = ROUND(v_remanente - v_abono_mora, 2);

        INSERT INTO DETALLE_PAGO (
            id_pago, nro_renglon, tipo_renglon, id_cuota, id_mora, monto_renglon, descripcion_renglon
        ) VALUES (
            v_id_pago, v_renglon, 'MORA', p_id_cuota, v_id_mora, v_abono_mora,
            CONCAT('Recargo por atraso (mora) cubierto en la Cuota ', v_num_cuota)
        );
        SET v_renglon = v_renglon + 1;

        SELECT ROUND(monto_mora_pagada + v_abono_mora, 2)
          INTO v_nuevo_pagado_mora
          FROM MORA_PENALIZACION
         WHERE id_mora = v_id_mora;

        UPDATE MORA_PENALIZACION
           SET monto_mora_pagada = v_nuevo_pagado_mora,
               estado_mora = CASE
                   WHEN v_nuevo_pagado_mora >= monto_mora_generada THEN 'PAGADA'
                   ELSE 'PARCIAL'
               END
         WHERE id_mora = v_id_mora;
    END IF;

    -- 3. El remanente pega con la CUOTA (desglosado en renglón de interés y renglón de capital)
    IF v_remanente > 0 THEN
        SET v_abono_cuota = v_remanente;
        SET v_abono_interes = ROUND(v_abono_cuota * (v_interes_cuota / v_monto_total_cuota), 2);
        SET v_abono_capital = ROUND(v_abono_cuota - v_abono_interes, 2);

        IF v_abono_interes > 0 THEN
            INSERT INTO DETALLE_PAGO (
                id_pago, nro_renglon, tipo_renglon, id_cuota, id_mora, monto_renglon, descripcion_renglon
            ) VALUES (
                v_id_pago, v_renglon, 'CUOTA_INTERES', p_id_cuota, NULL, v_abono_interes,
                CONCAT('Intereses cubiertos de la Cuota ', v_num_cuota)
            );
            SET v_renglon = v_renglon + 1;
        END IF;

        IF v_abono_capital > 0 THEN
            INSERT INTO DETALLE_PAGO (
                id_pago, nro_renglon, tipo_renglon, id_cuota, id_mora, monto_renglon, descripcion_renglon
            ) VALUES (
                v_id_pago, v_renglon, 'CUOTA_CAPITAL', p_id_cuota, NULL, v_abono_capital,
                CONCAT('Capital amortizado de la Cuota ', v_num_cuota)
            );
        END IF;

        SET v_nuevo_abonado_cuota = ROUND(v_monto_abonado_cuota + v_abono_cuota, 2);

        UPDATE CUOTA
           SET monto_abonado_cuota = v_nuevo_abonado_cuota,
               estado_cuota = CASE
                   WHEN v_nuevo_abonado_cuota >= monto_total_cuota THEN 'PAGADA'
                   ELSE 'PARCIAL'
               END
         WHERE id_cuota = p_id_cuota;
    END IF;

    -- 4. Restar el saldo de la billetera del solicitante (DEBITO automático vía Trigger)
    INSERT INTO MOVIMIENTO_BILLETERA (
        id_billetera, tipo_movimiento, categoria, monto, saldo_anterior, saldo_posterior,
        id_metodo_usuario, id_prestamo, id_pago, referencia_movimiento, descripcion
    ) VALUES (
        v_billetera_prestatario, 'DEBITO',
        CASE WHEN v_abono_mora > 0 AND v_abono_cuota = 0 THEN 'PAGO_MORA_PRESTAMO' ELSE 'PAGO_CUOTA_PRESTAMO' END,
        p_monto_abono, 0, 0,
        p_id_metodo_usuario, v_id_prestamo, v_id_pago, p_referencia_tx,
        CONCAT(IF(v_tipo_abono = 'PAGO_COMPLETO', 'Pago completo de tu Cuota ', 'Abono parcial a tu Cuota '), v_num_cuota, ' del prestamo «', LEFT(v_proposito, 55), '»')
    );

    -- 5. Repartir proporcionalmente a cada inversionista usando fn_calcular_reparticion_inversor
    OPEN cur_liq;
    liq_loop: LOOP
        FETCH cur_liq INTO v_id_inversion, v_id_inversionista, v_billetera_inversor;
        IF v_done = 1 THEN
            LEAVE liq_loop;
        END IF;

        SET v_cap_inv = fn_calcular_reparticion_inversor(v_abono_capital, v_id_inversion);
        SET v_int_inv = fn_calcular_reparticion_inversor(v_abono_interes, v_id_inversion);
        SET v_mora_inv = fn_calcular_reparticion_inversor(v_abono_mora, v_id_inversion);
        SET v_comision_inv = ROUND((v_int_inv + v_mora_inv) * (v_comision_pct / 100.00), 2);
        SET v_neto_inv = ROUND(v_cap_inv + v_int_inv + v_mora_inv - v_comision_inv, 2);

        INSERT INTO LIQUIDACION_INVERSOR (
            id_pago, id_inversion, capital_recibido, interes_recibido,
            mora_recibida, comision_retenida, monto_neto_acreditado
        ) VALUES (
            v_id_pago, v_id_inversion, v_cap_inv, v_int_inv,
            v_mora_inv, v_comision_inv, v_neto_inv
        );

        -- Acreditar en la billetera del inversionista y guardar trazabilidad en MOVIMIENTO_BILLETERA
        INSERT INTO MOVIMIENTO_BILLETERA (
            id_billetera, tipo_movimiento, categoria, monto, saldo_anterior, saldo_posterior,
            id_prestamo, id_pago, referencia_movimiento, descripcion
        ) VALUES (
            v_billetera_inversor, 'CREDITO', 'RENDIMIENTO_INVERSION', v_neto_inv, 0, 0,
            v_id_prestamo, v_id_pago, CONCAT(p_referencia_tx, '-INV', v_id_inversion),
            CONCAT('Ganancia recibida: ', SUBSTRING_INDEX(v_nombre_pagador, ' (', 1), ' pago en su Cuota ', v_num_cuota, ' de «', LEFT(v_proposito, 35), '» (Tu parte: $', v_cap_inv, ' cap + $', v_int_inv, ' int', IF(v_mora_inv > 0, CONCAT(' + $', v_mora_inv, ' mora'), ''), ')')
        );

        -- Actualizar acumulados de la inversión
        UPDATE INVERSION_FONDEO
           SET capital_recuperado = ROUND(capital_recuperado + v_cap_inv, 2),
               interes_recibido_acum = ROUND(interes_recibido_acum + (v_int_inv - v_comision_inv), 2),
               mora_recibida_acum = ROUND(mora_recibida_acum + v_mora_inv, 2)
         WHERE id_inversion = v_id_inversion;
    END LOOP;
    CLOSE cur_liq;

    -- 6. Actualizar saldo pendiente del préstamo y verificar si ya quedó SALDADO (Corrección 4 del profesor)
    UPDATE PRESTAMO
       SET saldo_pendiente_prestamo = GREATEST(0.00, ROUND(saldo_pendiente_prestamo - v_abono_cuota, 2))
     WHERE id_prestamo = v_id_prestamo;

    SELECT COUNT(*) INTO v_cuotas_pendientes
      FROM CUOTA
     WHERE id_prestamo = v_id_prestamo
       AND estado_cuota <> 'PAGADA';

    SELECT COUNT(*) INTO v_moras_pendientes
      FROM MORA_PENALIZACION mp
      INNER JOIN CUOTA c ON mp.id_cuota = c.id_cuota
     WHERE c.id_prestamo = v_id_prestamo
       AND mp.estado_mora IN ('PENDIENTE', 'PARCIAL');

    IF v_cuotas_pendientes = 0 AND v_moras_pendientes = 0 THEN
        UPDATE PRESTAMO
           SET estado_prestamo = 'SALDADO',
               saldo_pendiente_prestamo = 0.00,
               fecha_saldado = NOW()
         WHERE id_prestamo = v_id_prestamo;

        UPDATE INVERSION_FONDEO
           SET estado_inversion = 'SALDADA'
         WHERE id_prestamo = v_id_prestamo
           AND estado_inversion = 'ACTIVA';
    ELSEIF v_moras_pendientes = 0 THEN
        UPDATE PRESTAMO
           SET estado_prestamo = 'APROBADO'
         WHERE id_prestamo = v_id_prestamo
           AND estado_prestamo = 'EN_MORA';
    END IF;

    COMMIT;
END$$

DELIMITER ;

-- =====================================================================================
-- 5. VISTAS SOLICITADAS (REQUISITOS DE EVALUACIÓN - 14 PUNTOS)
-- =====================================================================================

-- VISTA 1: Mostrar únicamente las solicitudes de préstamos que están pendientes por ser aprobadas,
-- que aún falten inversionistas para cubrir la demanda o que su estado no esté en aprobado.
CREATE OR REPLACE VIEW vw_solicitudes_pendientes AS
SELECT
    p.id_prestamo,
    p.id_prestatario,
    u.nombre_completo AS nombre_solicitante,
    u.cedula_rif,
    nr.nombre_nivel AS nivel_riesgo,
    p.proposito,
    p.monto_solicitado,
    p.monto_fondeado,
    ROUND(p.monto_solicitado - p.monto_fondeado, 2) AS monto_faltante_por_cubrir,
    ROUND((p.monto_fondeado / p.monto_solicitado) * 100, 2) AS porcentaje_fondeado,
    p.tasa_aplicada,
    p.plazo_cuotas,
    p.monto_total_prestamo,
    p.estado_prestamo,
    COUNT(i.id_inversion) AS cantidad_inversionistas,
    p.fecha_solicitud
FROM PRESTAMO p
INNER JOIN USUARIO u ON p.id_prestatario = u.id_usuario
INNER JOIN NIVEL_RIESGO nr ON u.id_riesgo = nr.id_riesgo
LEFT JOIN INVERSION_FONDEO i ON p.id_prestamo = i.id_prestamo AND i.estado_inversion = 'COMPROMETIDA'
WHERE p.estado_prestamo IN ('PENDIENTE_FONDEO', 'FONDEADO_POR_APROBAR')
   OR p.monto_fondeado < p.monto_solicitado
GROUP BY
    p.id_prestamo, p.id_prestatario, u.nombre_completo, u.cedula_rif,
    nr.nombre_nivel, p.proposito, p.monto_solicitado, p.monto_fondeado,
    p.tasa_aplicada, p.plazo_cuotas, p.monto_total_prestamo, p.estado_prestamo, p.fecha_solicitud;

-- VISTA 2: Vista con historial completo de movimientos bancarios / de billetera
CREATE OR REPLACE VIEW vw_historial_movimientos_bancarios AS
SELECT
    mb.id_movimiento,
    mb.fecha_movimiento,
    u.id_usuario,
    u.nombre_completo AS usuario,
    u.cedula_rif,
    r.nombre_rol AS rol_usuario,
    mb.tipo_movimiento,
    mb.categoria,
    mb.monto,
    mb.saldo_anterior,
    mb.saldo_posterior,
    COALESCE(mpp.nombre_metodo, 'Billetera Interna P2P') AS metodo_plataforma,
    COALESCE(mpp.moneda, 'USD') AS moneda_operacion,
    COALESCE(mpu.identificador_ct, CONCAT('WALLET-', b.id_billetera)) AS cuenta_origen_destino,
    mb.id_prestamo,
    mb.id_pago,
    mb.referencia_movimiento,
    mb.descripcion
FROM MOVIMIENTO_BILLETERA mb
INNER JOIN BILLETERA b ON mb.id_billetera = b.id_billetera
INNER JOIN USUARIO u ON b.id_usuario = u.id_usuario
INNER JOIN ROL r ON u.id_rol = r.id_rol
LEFT JOIN METODO_PAGO_USUARIO mpu ON mb.id_metodo_usuario = mpu.id_metodo_usuario
LEFT JOIN METODO_PAGO_PLATAFORMA mpp ON mpu.id_metodo_plataforma = mpp.id_metodo_plataforma;

-- VISTA 3: Vista generadora de reportes filtrable por cláusulas WHERE (atada a los reportes PDF)
CREATE OR REPLACE VIEW vw_reporte_general_plataforma AS
SELECT
    p.id_prestamo,
    p.proposito,
    u_sol.id_usuario AS id_prestatario,
    u_sol.nombre_completo AS prestatario,
    u_sol.cedula_rif AS cedula_prestatario,
    nr.nombre_nivel AS clasificacion_riesgo,
    p.monto_solicitado,
    p.monto_fondeado,
    p.tasa_aplicada,
    p.comision_porcentaje,
    p.plazo_cuotas,
    p.monto_total_intereses,
    p.monto_total_prestamo,
    p.saldo_pendiente_prestamo,
    ROUND(p.monto_total_prestamo - p.saldo_pendiente_prestamo, 2) AS total_pagado_acumulado,
    ROUND(p.monto_total_intereses * (p.comision_porcentaje / 100.00), 2) AS comision_esperada_plataforma,
    p.estado_prestamo,
    p.fecha_solicitud,
    p.fecha_aprobacion,
    p.fecha_saldado,
    (SELECT COUNT(*) FROM INVERSION_FONDEO inf WHERE inf.id_prestamo = p.id_prestamo AND inf.estado_inversion <> 'RETIRADA') AS total_inversionistas,
    (SELECT COALESCE(SUM(mp.monto_mora_generada), 0.00)
       FROM MORA_PENALIZACION mp
       INNER JOIN CUOTA c ON mp.id_cuota = c.id_cuota
      WHERE c.id_prestamo = p.id_prestamo) AS total_moras_generadas,
    (SELECT COALESCE(SUM(li.comision_retenida), 0.00)
       FROM LIQUIDACION_INVERSOR li
       INNER JOIN PAGO pg ON li.id_pago = pg.id_pago
      WHERE pg.id_prestamo = p.id_prestamo) AS comisiones_cobradas_reales
FROM PRESTAMO p
INNER JOIN USUARIO u_sol ON p.id_prestatario = u_sol.id_usuario
INNER JOIN NIVEL_RIESGO nr ON u_sol.id_riesgo = nr.id_riesgo;
