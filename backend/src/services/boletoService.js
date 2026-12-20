const BoletoRepo = require('../repositories/boletoRepo');
const ReservaRepo = require('../repositories/reservaRepo');
const Ruta = require('../models/rutaModel');
const PricingStrategySelector = require('../strategies/PricingStrategySelector');
const { buildRouteSchedule } = require('../utils/dateTimeUtils');

/**
 * PATRÓN DE DISEÑO: Service Layer Pattern
 * Servicio que encapsula la lógica de negocio para boletos.
 * 
 * PRINCIPIO SOLID: Single Responsibility Principle (SRP)
 * Responsabilidad única: lógica de negocio para boletos.
 * 
 * PRINCIPIO SOLID: Dependency Inversion Principle (DIP)
 * Depende de la abstracción BoletoRepo.
 */

const pricingSelector = new PricingStrategySelector();

exports.getAll = async () => {
  return BoletoRepo.findAll();
};

/**
 * Crea un boleto aplicando la estrategia de pricing apropiada
 * PATRÓN DE DISEÑO: Strategy Pattern aplicado aquí
 */
exports.create = async (data) => {
  // Obtener la reserva y la ruta para calcular el precio
  const Reserva = require('../models/reservaModel');
  const reserva = await Reserva.findById(data.reserva).populate('ruta');
  if (!reserva) {
    throw new Error('Reserva no encontrada');
  }

  const ruta = reserva.ruta;
  if (!ruta) {
    throw new Error('Ruta no encontrada');
  }

  const basePrice = ruta.price;

  // Determinar contexto para la estrategia de pricing
  const schedule = buildRouteSchedule(ruta, reserva.fecha);
  const hoursUntilDeparture = schedule.hoursUntilDeparture;

  // Verificar si es día festivo (simplificado: puedes mejorar esto)
  const isHoliday = false; // Aquí podrías implementar lógica para detectar días festivos

  // Calcular precio usando Strategy Pattern
  const finalPrice = pricingSelector.calculatePrice(basePrice, {
    isHoliday,
    hoursUntilDeparture
  });

  // Crear boleto con precio calculado
  return BoletoRepo.create({
    ...data,
    price: finalPrice
  });
};

/**
 * Listado de boletos para el panel de administración.
 *
 * El boleto que tiene el pasajero es la RESERVA (es lo que codifica su QR y lo
 * que escanea el verificador). La colección `boletos` guarda emisiones manuales
 * por asiento que el panel ya no usa. Aquí se listan las reservas con todo lo
 * que hace falta para gestionarlas: pasajero, viaje, asientos, importe y si ya
 * abordó.
 */
const ESTADOS_BOLETO = {
  activo: { status: 'reserved', 'checkIn.verified': { $ne: true } },
  abordado: { status: 'reserved', 'checkIn.verified': true },
  cancelado: { status: 'cancelled' }
};

function escaparRegex(texto) {
  return String(texto).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

exports.listarParaAdmin = async ({ q, estado, fecha, rutaId, page = 1, limit = 12 } = {}) => {
  const mongoose = require('mongoose');
  const Reserva = require('../models/reservaModel');

  const pagina = Math.max(Number.parseInt(page, 10) || 1, 1);
  const porPagina = Math.min(Math.max(Number.parseInt(limit, 10) || 12, 1), 50);

  const filtroBase = {};
  if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(String(fecha))) filtroBase.fecha = String(fecha);
  if (rutaId && mongoose.Types.ObjectId.isValid(rutaId)) filtroBase.ruta = new mongoose.Types.ObjectId(rutaId);

  const filtroEstado = ESTADOS_BOLETO[String(estado || '').toLowerCase()] || {};

  const busqueda = [];
  const texto = String(q || '').trim();
  if (texto) {
    const rx = new RegExp(escaparRegex(texto), 'i');
    busqueda.push({
      $match: {
        $or: [
          { 'u.nombre': rx },
          { 'u.apellido': rx },
          { 'u.cedula': rx },
          { 'u.pasaporte': rx },
          { 'u.email': rx },
          { 'r.from': rx },
          { 'r.to': rx },
          { codigo: rx }
        ]
      }
    });
  }

  const [resultado] = await Reserva.aggregate([
    { $match: filtroBase },
    { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'u' } },
    { $lookup: { from: 'rutas', localField: 'ruta', foreignField: '_id', as: 'r' } },
    { $lookup: { from: 'users', localField: 'checkIn.verifiedBy', foreignField: '_id', as: 'v' } },
    { $addFields: { u: { $first: '$u' }, r: { $first: '$r' }, v: { $first: '$v' }, codigo: { $toUpper: { $substrCP: [{ $toString: '$_id' }, 16, 8] } } } },
    ...busqueda,
    {
      $facet: {
        resumen: [
          {
            $group: {
              _id: null,
              boletos: { $sum: 1 },
              activos: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'reserved'] }, { $ne: ['$checkIn.verified', true] }] }, 1, 0] } },
              abordados: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'reserved'] }, { $eq: ['$checkIn.verified', true] }] }, 1, 0] } },
              cancelados: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
              asientos: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'reserved'] },
                    { $max: [{ $size: { $ifNull: ['$seatNumbers', []] } }, { $cond: [{ $ifNull: ['$seatNumber', false] }, 1, 0] }] },
                    0
                  ]
                }
              },
              ingresos: {
                $sum: {
                  $cond: [
                    { $eq: ['$status', 'reserved'] },
                    { $ifNull: ['$pricing.total', { $ifNull: ['$precio.totalPagar', 0] }] },
                    0
                  ]
                }
              }
            }
          }
        ],
        filtrados: [{ $match: filtroEstado }, { $count: 'total' }],
        data: [
          { $match: filtroEstado },
          { $sort: { fecha: -1, createdAt: -1 } },
          { $skip: (pagina - 1) * porPagina },
          { $limit: porPagina },
          {
            $project: {
              codigo: 1,
              fecha: 1,
              status: 1,
              createdAt: 1,
              seatNumbers: 1,
              seatNumber: 1,
              pricing: 1,
              precio: 1,
              checkIn: 1,
              'u._id': 1,
              'u.nombre': 1,
              'u.apellido': 1,
              'u.cedula': 1,
              'u.pasaporte': 1,
              'u.email': 1,
              'r._id': 1,
              'r.from': 1,
              'r.to': 1,
              'r.price': 1,
              'r.horaSalida': 1,
              'r.salidas': 1,
              'v.nombre': 1,
              'v.apellido': 1
            }
          }
        ]
      }
    }
  ]);

  const resumenBruto = resultado?.resumen?.[0] || {};
  const total = resultado?.filtrados?.[0]?.total || 0;

  const data = (resultado?.data || []).map((b) => {
    const asientos = Array.isArray(b.seatNumbers) && b.seatNumbers.length ? b.seatNumbers : (b.seatNumber ? [b.seatNumber] : []);
    const salida = Array.isArray(b.r?.salidas) ? b.r.salidas.find((s) => s && s.fecha === b.fecha) : null;
    const abordado = b.status === 'reserved' && Boolean(b.checkIn?.verified);
    return {
      id: String(b._id),
      codigo: b.codigo,
      estado: b.status === 'cancelled' ? 'CANCELADO' : abordado ? 'ABORDADO' : 'ACTIVO',
      status: b.status,
      fecha: b.fecha || null,
      horaSalida: salida?.horaSalida || b.r?.horaSalida || null,
      asientos,
      total: Math.round((Number(b.pricing?.total ?? b.precio?.totalPagar ?? (b.r?.price || 0) * asientos.length) || 0) * 100) / 100,
      descuento: b.pricing?.porcentajeDescuento || 0,
      creado: b.createdAt,
      pasajero: b.u
        ? {
          id: String(b.u._id),
          nombre: `${b.u.nombre || ''} ${b.u.apellido || ''}`.trim(),
          documento: b.u.cedula || b.u.pasaporte || null,
          email: b.u.email || null
        }
        : null,
      ruta: b.r ? { id: String(b.r._id), from: b.r.from, to: b.r.to } : null,
      abordaje: abordado
        ? {
          verificadoEn: b.checkIn.verifiedAt || null,
          verificadoPor: b.v ? `${b.v.nombre || ''} ${b.v.apellido || ''}`.trim() : null
        }
        : null,
      // Mismo contenido que el QR del pasajero (components/BoletoQR.jsx).
      qr: {
        boleto: String(b._id),
        ruta: b.r ? `${b.r.from} -> ${b.r.to}` : '',
        asientos,
        fecha: b.fecha || null,
        estado: b.status
      }
    };
  });

  return {
    data,
    pagination: { page: pagina, limit: porPagina, total, totalPages: Math.max(1, Math.ceil(total / porPagina)) },
    resumen: {
      boletos: resumenBruto.boletos || 0,
      activos: resumenBruto.activos || 0,
      abordados: resumenBruto.abordados || 0,
      cancelados: resumenBruto.cancelados || 0,
      asientos: resumenBruto.asientos || 0,
      ingresos: Math.round((resumenBruto.ingresos || 0) * 100) / 100
    }
  };
};
