const express = require('express');
const router = express.Router();
const recomendacionController = require('../controllers/recomendacionController');
const { authenticateToken } = require('../middleware/auth');
const validate = require('../middleware/validation');
const { recomendacionSchemas } = require('../validations/schemas');
const { rateLimit } = require('express-rate-limit');

const recomendacionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false
});

// Endpoint principal: Ver Recomendados (personalizado por provincia)
router.get('/ver-recomendados', recomendacionLimiter, authenticateToken, recomendacionController.verRecomendados);

// Endpoint para obtener recomendaciones guardadas (del usuario, para una ruta)
router.get(
  '/guardados',
  recomendacionLimiter,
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
  recomendacionLimiter,
  authenticateToken,
  validate(recomendacionSchemas.guardadosPorProvincia, 'query'),
  recomendacionController.getRecomendadosPorProvinciaYDestino
);

// Endpoint original (mantener compatibilidad)
router.get('/', recomendacionLimiter, recomendacionController.getRecomendados);

module.exports = router;

