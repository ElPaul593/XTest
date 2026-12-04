const BoletoService = require('../services/boletoService');
const BoletoEmailService = require('../services/boletoEmailService');
const Pago = require('../models/pagoModel');
const asyncHandler = require('../utils/asyncHandler');
const { serializeBoleto } = require('../utils/serializers');

/**
 * PATRÓN DE DISEÑO: Service Layer Pattern (Controlador)
 * Controlador que maneja requests HTTP para boletos.
 * 
 * PRINCIPIO SOLID: Single Responsibility Principle (SRP)
 * Responsabilidad única: manejar HTTP requests/responses para boletos.
 * 
 * PRINCIPIO SOLID: Dependency Inversion Principle (DIP)
 * Depende de la abstracción BoletoService.
 */

exports.getAll = asyncHandler(async (req, res) => {
  const boletos = await BoletoService.getAll();
  
  res.json({
    data: boletos.map(serializeBoleto)
  });
});

exports.create = asyncHandler(async (req, res) => {
  const boleto = await BoletoService.create(req.body);
  
  res.status(201).json({
    data: serializeBoleto(boleto)
  });
});

exports.reenviarCorreo = asyncHandler(async (req, res) => {
  const { id: reservaId } = req.params;
  const result = await BoletoEmailService.enviarBoletoPorCorreo(reservaId);
  if (result.ok) {
    try {
      await Pago.updateOne({ reserva: reservaId }, { $set: { boletoEmailEnviado: true } });
    } catch (error) {
      console.error(
        `[boletoController] No se pudo guardar el estado del correo de la reserva ${reservaId} (${error?.name || 'Error'}).`
      );
    }
  }

  res.status(result.ok ? 200 : 202).json({
    data: { ok: result.ok },
    message: result.ok
      ? 'Boleto enviado por correo correctamente'
      : 'No se pudo enviar el correo del boleto'
  });
});

/** Listado de boletos (reservas) para el panel de administración. */
exports.listarAdmin = asyncHandler(async (req, res) => {
  const { q, estado, fecha, rutaId, page, limit } = req.query;
  res.json(await BoletoService.listarParaAdmin({ q, estado, fecha, rutaId, page, limit }));
});
