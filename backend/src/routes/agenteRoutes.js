const express = require('express');
const router = express.Router();
const agenteController = require('../controllers/agenteController');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

/**
 * @swagger
 * tags:
 *   name: Agente
 *   description: Verificación de boletos por el Agente de Turismo
 */

// El VERIFICADOR es quien está en el terminal escaneando los QR de los
// pasajeros, así que verifica boletos y controla el abordaje igual que el
// AGENTE (antes solo podía mirar, y nadie con ese rol podía escanear).
const agenteAccess = [authenticateToken, authorizeRole(['agente', 'admin', 'verificador'])];
const lecturaAccess = agenteAccess;

/**
 * @swagger
 * /api/agente/rutas:
 *   get:
 *     summary: Rutas asignadas al agente con conteo de pasajeros/verificados
 *     tags: [Agente]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de rutas asignadas
 *       403:
 *         description: Acceso denegado (solo agente/admin)
 */
router.get('/rutas', ...lecturaAccess, agenteController.getRutas);

/**
 * @swagger
 * /api/agente/rutas/{rutaId}/pasajeros:
 *   get:
 *     summary: Lista de pasajeros (reservas activas) de una ruta y su estado de verificación
 *     tags: [Agente]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: rutaId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Pasajeros de la ruta
 */
router.get('/rutas/:rutaId/pasajeros', ...lecturaAccess, agenteController.getPasajeros);

/**
 * @swagger
 * /api/agente/rutas/{rutaId}/viaje:
 *   get:
 *     summary: Estado actual del bus de un viaje (ruta + fecha)
 *     description: >
 *       Ocupación asiento por asiento (a bordo, falta, apartado, libre),
 *       pasajeros, cuántos faltan por abordar y hora de salida. Los asientos
 *       apartados salen de la API de asientos; si no responde, se indica con
 *       `seatApi: sin_conexion` y el resto se sirve igual desde Mongo.
 *     tags: [Agente]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: rutaId
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: fecha
 *         schema: { type: string, format: date }
 *         description: Fecha del viaje (por defecto, hoy en Ecuador)
 *     responses:
 *       200:
 *         description: Estado del viaje
 */
router.get('/rutas/:rutaId/viaje', ...lecturaAccess, agenteController.getViaje);

/**
 * @swagger
 * /api/agente/verificar:
 *   post:
 *     summary: Verifica un boleto a partir del contenido del QR (o ID de reserva)
 *     tags: [Agente]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [codigo]
 *             properties:
 *               codigo:
 *                 type: string
 *                 description: Contenido del QR o ID de la reserva
 *     responses:
 *       200:
 *         description: Resultado de la verificación
 */
router.post('/verificar', ...agenteAccess, agenteController.verificar);

/**
 * @swagger
 * /api/agente/rutas/{rutaId}/pasajeros/{reservaId}/toggle:
 *   post:
 *     summary: Control manual de abordaje (marcar/desmarcar un pasajero)
 *     tags: [Agente]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: rutaId
 *         required: true
 *         schema: { type: string }
 *       - in: path
 *         name: reservaId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Pasajero actualizado
 */
router.post('/rutas/:rutaId/pasajeros/:reservaId/toggle', ...agenteAccess, agenteController.toggle);

module.exports = router;
