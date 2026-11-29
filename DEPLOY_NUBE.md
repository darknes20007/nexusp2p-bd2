# Despliegue 24/7 en la Nube (Railway) — NexusP2P

Este proyecto ya está configurado para **auto-inicializar la base de datos automáticamente** (las 14 tablas, 2 funciones, 4 triggers, 2 procedimientos almacenados, 3 vistas y todas las cuentas de prueba con clave `123456`) la primera vez que arranca en la nube.

## Pasos para obtener tu link fijo 24/7 en 2 minutos (Railway)

1. Entra a [https://railway.app](https://railway.app) e inicia sesión con tu cuenta de **GitHub**.
2. Haz clic en **New Project → Deploy from GitHub repo** y selecciona tu repositorio **`nexusp2p-bd2`**.
3. Dentro del mismo proyecto de Railway, haz clic en **+ New → Database → Add MySQL** *(o MariaDB)*.
4. Haz clic en tu servicio de **Node (`nexusp2p-bd2`) → Variables → + New Variable**:
   * Nombre: `MYSQL_URL`
   * Valor: `${{MySQL.MYSQL_URL}}` *(Railway te lo autocompleta al escribir `${{`)*.
5. En el servicio de **Node → Settings → Networking → Generate Domain**.

¡Listo! Railway te dará un link público HTTPS fijo (ej. `https://nexusp2p-bd2-production.up.railway.app`) que funciona **24/7 aunque apagues tu PC**, con todos los datos ya cargados para que entren tus compañeros y el profesor.
