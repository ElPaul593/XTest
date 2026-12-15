const express = require('express');
const router = express.Router();
const recomendacionController = require('../controllers/recomendacionController');
const { authenticateToken } = require('../middleware/auth');
const validate = require('../middleware/validation');
const { recomendacionSchemas } = require('../validations/schemas');

// Endpoint principal: Ver Recomendados (personalizado por provincia)
router.get('/ver-recomendados', authenticateToken, recomendacionController.verRecomendados);

// Endpoint para obtener recomendaciones guardadas (del usuario, para una ruta)
router.get(
  '/guardados',
  authenticateToken,
  validate(recomendacionSchemas.guardados, 'query'),
  recomendacionController.getRecomendadosGuardados
);

/**
 * Caché agregada de recomendaciones por provincia de origen y ciudad de destino.
 * #12BUG CORREGIDO: la función del core existía y no tenía ruta que llegara a ella.
 */
router.get(
  '/guardados-por-provincia',
  authenticateToken,
  validate(recomendacionSchemas.guardadosPorProvincia, 'query'),
  recomendacionController.getRecomendadosPorProvinciaYDestino
);

// Endpoint original (mantener compatibilidad)
router.get('/', recomendacionController.getRecomendados);

module.exports = router;

