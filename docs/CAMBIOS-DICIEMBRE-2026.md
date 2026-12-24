# Cambios de diciembre de 2026

Qué se cambió en CulturalTrip, por qué y cómo se comprobó. Complementa a
`docs/ESTADO-DEL-PROYECTO.md`.

## 1. Asientos que se quedaban marcados (selección de varios)

**Síntoma:** al elegir más de un asiento, algunos quedaban marcados como "tuyos" y no se
podían desmarcar; el carrito mostraba el mismo asiento repetido (`18 PAS` tres veces).

**Causas (eran tres):**

1. `GET /api/asientos/holds` devolvía los bloqueos de **todas** las rutas y fechas. Un
   asiento apartado en otro viaje se pintaba en este bus como tuyo, pero su bloqueo no
   era de este viaje y el clic no encontraba qué liberar.
2. Si la API repetía un bloqueo del mismo asiento, el carrito pintaba varios chips con la
   misma `key` de React y quedaban nodos huérfanos que no se podían quitar.
3. Tras bloquear (al pulsar Pagar), el mapa seguía pintando esos asientos como libres
   hasta el siguiente refresco de 10 s.

**Arreglo:** el backend filtra los bloqueos por `rutaId`/`fecha`/`userId`; el selector
filtra también en el cliente, deja un bloqueo por asiento, actualiza el mapa al instante
y permite liberar un asiento bloqueado tocándolo o con la "x" de su chip.
Archivos: `frontend/src/components/BusSeatSelector.jsx`, `frontend/src/services/asientosService.js`,
`backend/src/routes/asientosRoutes.js`.

## 2. Precio de la ruta con cualquier decimal

El campo tenía `step="0.5"` y el navegador rechazaba 5,26 ("The two nearest valid values
are 5 and 5.5"). Ahora acepta centavos (`step="0.01"`, coma o punto) y el backend guarda
el precio redondeado a 2 decimales. Es el mismo importe que se envía a PayPal por asiento.
La duración acepta cualquier decimal.

## 3. Terminales: Quito sale de Quitumbe

`backend/src/utils/terminales.js` define el terminal de cada ciudad (Quito → Terminal
Terrestre Quitumbe). El trayecto de Google Maps se calcula ahora **entre terminales**
(`mapVersion: 2`); las rutas antiguas se recalculan solas la próxima vez que se piden por
ID y, si Google falla, conservan su trayecto anterior. `GET /api/rutas/terminales`
expone el catálogo.

## 4. Comprar boletos: el trayecto al lado de la lista

El mapa de Google ya no se abre en una ventana aparte: aparece **a la derecha** de la lista
(`components/RoutePreview.jsx`) en cuanto hay origen y destino, con salida, llegada,
duración, terminales y dos tarjetas grandes para **Hoteles y lugares** y **Recomendados**.
Al elegir asientos, la pantalla de asientos muestra al lado dónde presentarse
(`components/TripSidePanel.jsx`).

## 5. Botón de Google que no aparecía a la primera

El `clientId` se pedía al backend con 8 s de espera; con Render dormido la petición
caducaba y el botón no se pintaba. Ahora sale de `VITE_GOOGLE_CLIENT_ID`
(`frontend/.env.production`, público por diseño), luego de la caché del navegador y por
último del backend con 60 s y reintentos. Además la web despierta el backend al cargar y
el registro tiene su propio botón **Regístrate con Google**.

## 6. Panel de administración

- **Boletos:** cada boleto es la reserva con su QR. Se listan con buscador, filtros
  (por abordar, abordaron, cancelados, fecha), y acciones: ver QR, marcar abordaje,
  reenviar por correo y cancelar. Endpoint: `GET /api/boletos/admin`.
- **Estadísticas:** gráficos de rutas más usadas (asientos o ingresos), ingresos y
  reservas por mes, destinos, día de viaje, estado de pagos, descuentos y precios del
  catálogo. Endpoint: `GET /api/stats/panel`.
- **Verificadores:** crear la cuenta de verificador y asignarle rutas.

## 7. Rol VERIFICADOR

El rol existía pero no se podía asignar: `userService.update` y `createUserAccount`
descartaban `VERIFICADOR` en silencio. Ahora se guarda, y el verificador:

- escanea el QR (cámara o código) y verifica el boleto;
- ve debajo el **estado del bus**: hora de salida y estado (programado, abordando, en
  ruta), asiento por asiento (a bordo, falta, apartado, libre), pasajeros y cuántos
  faltan. Endpoint: `GET /api/agente/rutas/:rutaId/viaje?fecha=`.
- recibe un aviso si el boleto es de otra fecha o de una ruta no asignada.

## Comprobaciones

| Comprobación | Resultado |
|---|---|
| Lint del backend | limpio |
| Tests del backend | ver CI (se añadieron `__tests__/utils/terminales.test.js`) |
| Build del frontend | correcto |
| Recorrido en navegador (local) | admin (estadísticas, boletos, verificadores), verificador (escaneo + estado del bus), pasajero (trayecto lateral, selección y liberación de asientos) |
