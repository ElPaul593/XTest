const express = require('express');
const router = express.Router();
const Reserva = require('../models/reservaModel');
const Boleto = require('../models/boletoModel');
const Ruta = require('../models/rutaModel');
const Pago = require('../models/pagoModel');
const { authenticateToken, requireAdminAccess } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @swagger
 * /api/stats/reservas:
 *   get:
 *     summary: Obtener estadísticas agregadas de reservas (Admin)
 *     tags: [Stats]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *           format: date
 *         description: Fecha desde
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *           format: date
 *         description: Fecha hasta
 *     responses:
 *       200:
 *         description: Estadísticas agregadas
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     general:
 *                       type: object
 *                     porRuta:
 *                       type: array
 *                     porMes:
 *                       type: array
 */
/**
 * Endpoint NO trivial: Estadísticas agregadas de reservas
 * Utiliza agregaciones de MongoDB para generar estadísticas complejas
 */
router.get(
  '/reservas',
  authenticateToken,
  requireAdminAccess,
  asyncHandler(async (req, res) => {
    const { from, to } = req.query;
    
    // Construir filtro de fecha
    const dateFilter = {};
    if (from || to) {
      dateFilter.createdAt = {};
      if (from) dateFilter.createdAt.$gte = new Date(from);
      if (to) dateFilter.createdAt.$lte = new Date(to);
    }

    // Agregación compleja: estadísticas por ruta
    const statsByRoute = await Reserva.aggregate([
      { $match: dateFilter },
      {
        $lookup: {
          from: 'rutas',
          localField: 'ruta',
          foreignField: '_id',
          as: 'rutaInfo'
        }
      },
      { $unwind: '$rutaInfo' },
      {
        $group: {
          _id: {
            routeId: '$ruta',
            from: '$rutaInfo.from',
            to: '$rutaInfo.to'
          },
          totalReservas: { $sum: 1 },
          reservasActivas: {
            $sum: { $cond: [{ $eq: ['$status', 'reserved'] }, 1, 0] }
          },
          reservasCanceladas: {
            $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] }
          }
        }
      },
      {
        $project: {
          _id: 0,
          route: {
            id: '$_id.routeId',
            from: '$_id.from',
            to: '$_id.to'
          },
          totalReservas: 1,
          reservasActivas: 1,
          reservasCanceladas: 1
        }
      },
      { $sort: { totalReservas: -1 } }
    ]);

    // Estadísticas generales
    const totalReservas = await Reserva.countDocuments(dateFilter);
    const reservasActivas = await Reserva.countDocuments({
      ...dateFilter,
      status: 'reserved'
    });
    const reservasCanceladas = await Reserva.countDocuments({
      ...dateFilter,
      status: 'cancelled'
    });

    // Estadísticas por mes (agregación temporal)
    const statsByMonth = await Reserva.aggregate([
      { $match: dateFilter },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' }
          },
          count: { $sum: 1 }
        }
      },
      {
        $project: {
          _id: 0,
          year: '$_id.year',
          month: '$_id.month',
          count: 1
        }
      },
      { $sort: { year: 1, month: 1 } }
    ]);

    res.json({
      data: {
        general: {
          totalReservas,
          reservasActivas,
          reservasCanceladas,
          tasaCancelacion: totalReservas > 0 
            ? ((reservasCanceladas / totalReservas) * 100).toFixed(2) + '%'
            : '0%'
        },
        porRuta: statsByRoute,
        porMes: statsByMonth,
        periodo: {
          from: from || null,
          to: to || null
        }
      }
    });
  })
);

// ---------------------------------------------------------------------------
// Panel visual de estadísticas
// ---------------------------------------------------------------------------

/** Asientos de una reserva: `seatNumbers` o, en las antiguas, `seatNumber`. */
const ASIENTOS_EXPR = {
  $cond: [
    { $gt: [{ $size: { $ifNull: ['$seatNumbers', []] } }, 0] },
    { $size: { $ifNull: ['$seatNumbers', []] } },
    { $cond: [{ $ifNull: ['$seatNumber', false] }, 1, 0] }
  ]
};

/** Importe pagado: `pricing.total` o el formato antiguo `precio.totalPagar`. */
const IMPORTE_EXPR = { $ifNull: ['$pricing.total', { $ifNull: ['$precio.totalPagar', 0] }] };

const ACTIVA = { $eq: ['$status', 'reserved'] };

const redondear = (valor) => Math.round((Number(valor) || 0) * 100) / 100;

function filtroCreacion(from, to) {
  const filtro = {};
  const desde = from ? new Date(`${from}T00:00:00-05:00`) : null;
  const hasta = to ? new Date(`${to}T23:59:59.999-05:00`) : null;
  if (desde && !Number.isNaN(desde.getTime())) filtro.$gte = desde;
  if (hasta && !Number.isNaN(hasta.getTime())) filtro.$lte = hasta;
  return Object.keys(filtro).length ? { createdAt: filtro } : {};
}

/**
 * @swagger
 * /api/stats/panel:
 *   get:
 *     summary: Estadísticas para el panel visual del administrador
 *     description: >
 *       Indicadores, rutas más usadas, destinos, evolución mensual, días de
 *       viaje, descuentos, estado de los pagos y precios del catálogo, en una
 *       sola llamada. Los importes se toman de lo efectivamente cobrado en cada
 *       reserva activa (`pricing.total`).
 *     tags: [Estadísticas]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: from
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         schema: { type: string, format: date }
 *     responses:
 *       200:
 *         description: Estadísticas del panel
 */
router.get(
  '/panel',
  authenticateToken,
  requireAdminAccess,
  asyncHandler(async (req, res) => {
    const { from, to } = req.query;
    const match = filtroCreacion(from, to);

    const [general, porRuta, porDestino, porMes, porDia, descuentos, pagos, catalogo, rutasConVentas] = await Promise.all([
      Reserva.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            activas: { $sum: { $cond: [ACTIVA, 1, 0] } },
            canceladas: { $sum: { $cond: [ACTIVA, 0, 1] } },
            asientos: { $sum: { $cond: [ACTIVA, ASIENTOS_EXPR, 0] } },
            ingresos: { $sum: { $cond: [ACTIVA, IMPORTE_EXPR, 0] } },
            abordados: { $sum: { $cond: [{ $and: [ACTIVA, { $eq: ['$checkIn.verified', true] }] }, 1, 0] } },
            ahorros: { $sum: { $cond: [ACTIVA, { $ifNull: ['$pricing.montoDescuento', 0] }, 0] } }
          }
        }
      ]),
      Reserva.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$ruta',
            reservas: { $sum: { $cond: [ACTIVA, 1, 0] } },
            canceladas: { $sum: { $cond: [ACTIVA, 0, 1] } },
            asientos: { $sum: { $cond: [ACTIVA, ASIENTOS_EXPR, 0] } },
            ingresos: { $sum: { $cond: [ACTIVA, IMPORTE_EXPR, 0] } }
          }
        },
        { $lookup: { from: 'rutas', localField: '_id', foreignField: '_id', as: 'ruta' } },
        { $unwind: '$ruta' },
        { $sort: { asientos: -1, ingresos: -1 } },
        { $limit: 10 },
        {
          $project: {
            _id: 0,
            id: '$_id',
            from: '$ruta.from',
            to: '$ruta.to',
            precio: '$ruta.price',
            capacidad: '$ruta.seats',
            reservas: 1,
            canceladas: 1,
            asientos: 1,
            ingresos: 1
          }
        }
      ]),
      Reserva.aggregate([
        { $match: { ...match, status: 'reserved' } },
        { $lookup: { from: 'rutas', localField: 'ruta', foreignField: '_id', as: 'ruta' } },
        { $unwind: '$ruta' },
        { $group: { _id: '$ruta.to', asientos: { $sum: ASIENTOS_EXPR }, ingresos: { $sum: IMPORTE_EXPR } } },
        { $sort: { asientos: -1 } },
        { $limit: 8 },
        { $project: { _id: 0, ciudad: '$_id', asientos: 1, ingresos: 1 } }
      ]),
      Reserva.aggregate([
        { $match: match },
        {
          $group: {
            _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
            reservas: { $sum: 1 },
            canceladas: { $sum: { $cond: [ACTIVA, 0, 1] } },
            asientos: { $sum: { $cond: [ACTIVA, ASIENTOS_EXPR, 0] } },
            ingresos: { $sum: { $cond: [ACTIVA, IMPORTE_EXPR, 0] } }
          }
        },
        { $sort: { '_id.year': -1, '_id.month': -1 } },
        { $limit: 12 },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
        { $project: { _id: 0, year: '$_id.year', month: '$_id.month', reservas: 1, canceladas: 1, asientos: 1, ingresos: 1 } }
      ]),
      Reserva.aggregate([
        { $match: { ...match, status: 'reserved' } },
        {
          $project: {
            asientos: ASIENTOS_EXPR,
            dia: {
              $dayOfWeek: {
                $dateFromString: { dateString: '$fecha', onError: '$createdAt', onNull: '$createdAt' }
              }
            }
          }
        },
        { $group: { _id: '$dia', asientos: { $sum: '$asientos' }, reservas: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, dia: '$_id', asientos: 1, reservas: 1 } }
      ]),
      Reserva.aggregate([
        { $match: { ...match, status: 'reserved' } },
        { $group: { _id: { $round: [{ $ifNull: ['$pricing.porcentajeDescuento', 0] }, 1] }, reservas: { $sum: 1 }, ahorro: { $sum: { $ifNull: ['$pricing.montoDescuento', 0] } } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, porcentaje: '$_id', reservas: 1, ahorro: 1 } }
      ]),
      Pago.aggregate([
        { $match: match },
        { $group: { _id: '$estado', cantidad: { $sum: 1 }, total: { $sum: { $ifNull: ['$total', 0] } } } },
        { $project: { _id: 0, estado: '$_id', cantidad: 1, total: 1 } }
      ]),
      Ruta.find().select('from to price seats').lean(),
      Reserva.distinct('ruta', { ...match, status: 'reserved' })
    ]);

    const g = general[0] || {};
    const totalReservas = g.total || 0;
    const ingresos = redondear(g.ingresos);
    const asientos = g.asientos || 0;

    const precios = catalogo.map((r) => Number(r.price)).filter(Number.isFinite);
    const masCara = catalogo.reduce((a, b) => (a && a.price >= b.price ? a : b), null);
    const masBarata = catalogo.reduce((a, b) => (a && a.price <= b.price ? a : b), null);
    const RANGOS = [
      { etiqueta: '$3 – $5', min: 3, max: 5 },
      { etiqueta: '$5 – $8', min: 5, max: 8 },
      { etiqueta: '$8 – $12', min: 8, max: 12 },
      { etiqueta: '$12 – $16', min: 12, max: 16 },
      { etiqueta: '$16 – $20', min: 16, max: 20.0001 }
    ];

    res.json({
      data: {
        periodo: { from: from || null, to: to || null },
        general: {
          totalReservas,
          reservasActivas: g.activas || 0,
          reservasCanceladas: g.canceladas || 0,
          tasaCancelacion: totalReservas ? redondear(((g.canceladas || 0) / totalReservas) * 100) : 0,
          asientosVendidos: asientos,
          ingresos,
          ticketPromedio: g.activas ? redondear(ingresos / g.activas) : 0,
          precioPromedioAsiento: asientos ? redondear(ingresos / asientos) : 0,
          pasajerosAbordados: g.abordados || 0,
          ahorroClientes: redondear(g.ahorros)
        },
        porRuta: porRuta.map((r) => ({ ...r, ingresos: redondear(r.ingresos) })),
        porDestino: porDestino.map((d) => ({ ...d, ingresos: redondear(d.ingresos) })),
        porMes: porMes.map((m) => ({ ...m, ingresos: redondear(m.ingresos) })),
        porDiaSemana: porDia,
        descuentos: descuentos.map((d) => ({ ...d, ahorro: redondear(d.ahorro) })),
        pagos: pagos.map((p) => ({ ...p, total: redondear(p.total) })),
        catalogo: {
          rutas: catalogo.length,
          rutasConVentas: rutasConVentas.length,
          precioPromedio: precios.length ? redondear(precios.reduce((a, b) => a + b, 0) / precios.length) : 0,
          masCara: masCara ? { from: masCara.from, to: masCara.to, precio: masCara.price } : null,
          masBarata: masBarata ? { from: masBarata.from, to: masBarata.to, precio: masBarata.price } : null,
          porRango: RANGOS.map((rango) => ({
            etiqueta: rango.etiqueta,
            rutas: precios.filter((p) => p >= rango.min && p < rango.max).length
          }))
        }
      }
    });
  })
);

module.exports = router;

