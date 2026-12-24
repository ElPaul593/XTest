const express = require('express');
const router = express.Router();
const boletoController = require('../controllers/boletoController');
const Reserva = require('../models/reservaModel');
const { authenticateToken, requireAdminAccess, authorizeOwnerOrAdmin } = require('../middleware/auth');
const validate = require('../middleware/validation');
const { boletoSchemas } = require('../validations/schemas');

/**
 * @swagger
 * tags:
 *   name: Boletos
 *   description: Gestión de boletos de autobuses
 */

/**
 * @swagger
 * /api/boletos:
 *   get:
 *     summary: Obtener todos los boletos (Admin)
 *     tags: [Boletos]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de boletos
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Boleto'
 *       401:
 *         description: No autorizado
 *       403:
 *         description: Acceso denegado (solo admin)
 */
router.get('/', authenticateToken, requireAdminAccess, boletoController.getAll);

/**
 * @swagger
 * /api/boletos/admin:
 *   get:
 *     summary: Boletos vendidos (reservas con QR) para el panel de administración
 *     description: >
 *       Cada fila es el boleto que tiene el pasajero: viaje, asientos, importe,
 *       estado (ACTIVO, ABORDADO, CANCELADO) y quién lo verificó. Incluye un
 *       resumen con totales y el contenido del QR para mostrarlo o reimprimirlo.
 *     tags: [Boletos]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *         description: Pasajero, documento, correo, ciudad o código del boleto
 *       - in: query
 *         name: estado
 *         schema: { type: string, enum: [activo, abordado, cancelado] }
 *       - in: query
 *         name: fecha
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: rutaId
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer }
 *       - in: query
 *         name: limit
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Boletos y resumen
 */
router.get('/admin', authenticateToken, requireAdminAccess, boletoController.listarAdmin);

/**
 * @swagger
 * /api/boletos:
 *   post:
 *     summary: Crear un nuevo boleto
 *     tags: [Boletos]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - reserva
 *             properties:
 *               reserva:
 *                 type: string
 *                 description: ID de la reserva
 *     responses:
 *       201:
 *         description: Boleto creado exitosamente
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Boleto'
 *       400:
 *         description: Datos inválidos
 *       401:
 *         description: No autorizado
 */
router.post('/', authenticateToken, validate(boletoSchemas.create, 'body'), boletoController.create);

router.post('/:id/reenviar-correo', authenticateToken, authorizeOwnerOrAdmin(Reserva), boletoController.reenviarCorreo);

module.exports = router;
