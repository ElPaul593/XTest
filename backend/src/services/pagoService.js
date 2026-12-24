const axios = require('axios');
const Pago = require('../models/pagoModel');
const Reserva = require('../models/reservaModel');
const BoletoEmailService = require('./boletoEmailService');
const AppError = require('../utils/AppError');
const { resumirMovimientos } = require('../utils/finanzas');
const { seatApiUrl, PAGO_REQUEST_TIMEOUT_MS } = require('../config/externalApis');
const { hasFutureDeparture } = require('../utils/dateTimeUtils');

function validarOrderId(orderId) {
  if (typeof orderId !== 'string' || !orderId.trim() || orderId.length > 255) {
    throw new AppError('Identificador de pago inválido', 400);
  }
  return orderId.trim();
}

const encabezadoAdmin = () => {
  const token = process.env.SEAT_API_ADMIN_TOKEN;
  return token ? { 'x-admin-token': token } : {};
};

/** Llama a la API de asientos y convierte sus fallos en errores legibles. */
async function llamarApi(metodo, url, { data, params, headers } = {}) {
  try {
    const response = await axios({ method: metodo, url, data, params, headers, timeout: PAGO_REQUEST_TIMEOUT_MS });
    return response.data;
  } catch (error) {
    if (error.response) {
      throw new AppError(error.response.data?.error || 'La API de pagos rechazó la operación', error.response.status);
    }
    throw new AppError('No se pudo conectar con la API de pagos', 502);
  }
}

const esOrdenPerdida = (error) => error.statusCode === 404;

async function validarSalidaFutura(rutaId, fecha) {
  const Ruta = require('../models/rutaModel');
  const ruta = await Ruta.findById(rutaId);
  if (!ruta) throw new AppError('No encontramos la ruta de esta salida', 404);
  if (!hasFutureDeparture(ruta, fecha)) {
    throw new AppError('La salida programada ya no está disponible para compra', 409);
  }
}

/** Extrae un número de un valor que puede venir como número o como texto ("$1,80"). */
function aNumero(valor) {
  if (typeof valor === 'number') return valor;
  if (valor == null) return 0;
  const match = String(valor).match(/-?\d+(?:[.,]\d+)?/);
  return match ? Number(match[0].replace(',', '.')) : 0;
}

/**
 * Normaliza el `pricing` que llega de la API externa de checkout antes de
 * guardarlo en una Reserva.
 *
 * BUG: esa API (a diferencia de `/calcular-precio`, que sí lo da en número)
 * devuelve `ahorros` como texto ya formateado para mostrar en pantalla, p.ej.
 * `"Ahorras: $1,80"`. El esquema de Reserva declara `pricing.ahorros` como
 * `Number`, así que `Reserva.create` fallaba con
 * `Cast to Number failed for value "Ahorras: $1,80"` en cuanto se intentaba
 * entregar el asiento (tanto al aprobar manualmente desde el panel como,
 * ahora, al auto-confirmar). Aquí se recalcula `ahorros` a partir de
 * `montoDescuento` (sí numérico, y es el mismo valor que ya usan
 * `discountUtils.calcularPrecioLocal` y `pricingRoutes.js`), y de paso se
 * blinda el resto de campos numéricos por si la API externa repite el patrón.
 */
function normalizarPricing(pricing) {
  if (!pricing || typeof pricing !== 'object') return pricing;
  return {
    ...pricing,
    cantidad: aNumero(pricing.cantidad),
    precioUnitario: aNumero(pricing.precioUnitario),
    subtotal: aNumero(pricing.subtotal),
    porcentajeDescuento: aNumero(pricing.porcentajeDescuento),
    montoDescuento: aNumero(pricing.montoDescuento),
    total: aNumero(pricing.total),
    ahorros: aNumero(pricing.montoDescuento ?? pricing.ahorros)
  };
}

async function buscarPagoDelUsuario(orderId, user) {
  const orderIdValidado = validarOrderId(orderId);
  const pago = await Pago.findOne({ orderId: orderIdValidado });
  if (!pago || String(pago.user) !== String(user._id)) {
    throw new AppError('No encontramos ese pago en tu cuenta', 404);
  }
  return pago;
}

async function entregarAsientos(pago) {
  if (pago.reserva) return pago;

  const reserva = await Reserva.create({
    user: pago.user,
    ruta: pago.ruta,
    seatNumbers: pago.asientos,
    fecha: pago.fecha,
    pricing: normalizarPricing(pago.pricing)
  });

  pago.reserva = reserva._id;
  return pago.save();
}

async function enviarBoletoSiPendiente(pago) {
  if (!pago.reserva) return { enviado: false };
  if (pago.boletoEmailEnviado) return { enviado: true };

  let resultado;
  try {
    resultado = await BoletoEmailService.enviarBoletoPorCorreo(pago.reserva);
  } catch (error) {
    console.error(
      `[pagoService] No se pudo procesar el correo del boleto para la reserva ${pago.reserva} (${error?.name || 'Error'}).`
    );
    return { enviado: false };
  }

  if (!resultado.ok) return { enviado: false };

  pago.boletoEmailEnviado = true;
  try {
    await pago.save();
  } catch (error) {
    console.error(
      `[pagoService] No se pudo guardar el estado del correo de la reserva ${pago.reserva} (${error?.name || 'Error'}).`
    );
  }
  return { enviado: true };
}

exports.configuracion = () => llamarApi('get', seatApiUrl('checkoutConfiguracion'));

function normalizarListaAsientos(asientos) {
  if (!Array.isArray(asientos)) return [];
  return asientos.map(Number);
}

function mismosAsientos(primero, segundo) {
  if (primero.length !== segundo.length) return false;
  const a = [...primero].sort((x, y) => x - y);
  const b = [...segundo].sort((x, y) => x - y);
  return a.every((asiento, index) => asiento === b[index]);
}

exports.crearOrden = async ({ user, holdIds, seatNumbers, origin }) => {
  const asientosEsperados = normalizarListaAsientos(seatNumbers);
  if (!Array.isArray(holdIds) || holdIds.length === 0
    || asientosEsperados.length !== holdIds.length
    || asientosEsperados.some((asiento) => !Number.isInteger(asiento) || asiento < 1)
    || new Set(asientosEsperados).size !== asientosEsperados.length) {
    throw new AppError('Los asientos seleccionados no coinciden con los bloqueos temporales.', 400);
  }

  const destino = origin ? `${origin}/seat-booking` : undefined;
  const orden = await llamarApi('post', seatApiUrl('checkoutCrearOrden'), {
    data: { holdIds, userId: String(user._id), returnUrl: destino, cancelUrl: destino }
  });
  const asientosDevueltos = normalizarListaAsientos(orden.asientos);
  if (!mismosAsientos(asientosEsperados, asientosDevueltos)) {
    throw new AppError(
      'La API de pagos devolvió asientos distintos a los seleccionados. No se inició el pago; vuelve a seleccionar los asientos.',
      409
    );
  }
  await validarSalidaFutura(orden.rutaId, orden.fecha);

  await Pago.create({
    orderId: orden.orderId,
    user: user._id,
    ruta: orden.rutaId,
    fecha: orden.fecha,
    asientos: asientosEsperados,
    moneda: orden.cobro?.moneda || 'USD',
    total: Number(orden.cobro?.valor) || orden.pricing?.total || 0,
    pricing: orden.pricing
  });

  return { ...orden, asientos: asientosEsperados };
};

exports.capturarOrden = async ({ user, orderId }) => {
  const orderIdValidado = validarOrderId(orderId);
  const pago = await buscarPagoDelUsuario(orderIdValidado, user);
  if (!pago.reserva) await validarSalidaFutura(pago.ruta, pago.fecha);
  const resultado = await llamarApi('post', seatApiUrl('checkoutCapturarOrden'), {
    data: { orderId: orderIdValidado, userId: String(user._id) }
  });

  pago.captureId = resultado.captureId;
  pago.pagador = resultado.payer?.email_address || pago.pagador;

  if (resultado.enRevision) {
    // Auto-confirmación: la orden que la pasarela marca "en revisión" se
    // aprueba de inmediato contra la misma API externa (mismo camino que
    // usaba el botón "Aprobar" del panel admin), en vez de quedar pendiente
    // de que un administrador la revise manualmente.
    try {
      await llamarApi('post', seatApiUrl('adminPagos', `/${encodeURIComponent(orderIdValidado)}/aprobar`), {
        headers: encabezadoAdmin()
      });
    } catch (error) {
      // La API externa pudo reiniciarse y olvidar la orden; el cobro ya está
      // capturado y registrado aquí, así que se continúa igual.
      if (!esOrdenPerdida(error)) throw error;
    }
  }

  pago.estado = 'PAGADO';
  await pago.save();
  await entregarAsientos(pago);
  const boletoCorreo = await enviarBoletoSiPendiente(pago);

  return {
    enRevision: false,
    asientos: pago.asientos,
    cobro: resultado.cobro
      ? { moneda: resultado.cobro.moneda, valor: resultado.cobro.valor }
      : undefined,
    reservaId: String(pago.reserva),
    boletoCorreo
  };
};

exports.listarPendientes = () => Pago.find({ estado: 'EN_REVISION' })
  .sort({ createdAt: 1 })
  .populate('user', 'nombre apellido email cedula')
  .populate('ruta', 'from to')
  .lean();

async function buscarEnRevision(orderId) {
  const orderIdValidado = validarOrderId(orderId);
  const pago = await Pago.findOne({ orderId: orderIdValidado });
  if (!pago) throw new AppError('Pago no encontrado', 404);
  if (pago.estado !== 'EN_REVISION') throw new AppError('Ese pago ya no está en revisión', 409);
  return pago;
}

exports.aprobar = async (orderId) => {
  const orderIdValidado = validarOrderId(orderId);
  const pago = await buscarEnRevision(orderIdValidado);
  await validarSalidaFutura(pago.ruta, pago.fecha);

  await llamarApi('post', seatApiUrl('adminPagos', `/${encodeURIComponent(orderIdValidado)}/aprobar`), {
    headers: encabezadoAdmin()
  });

  pago.estado = 'PAGADO';
  await pago.save();
  await entregarAsientos(pago);
  await enviarBoletoSiPendiente(pago);
  return pago;
};

exports.rechazar = async (orderId, motivo) => {
  const orderIdValidado = validarOrderId(orderId);
  const pago = await buscarEnRevision(orderIdValidado);

  try {
    await llamarApi('post', seatApiUrl('adminPagos', `/${encodeURIComponent(orderIdValidado)}/rechazar`), {
      headers: encabezadoAdmin(),
      data: { motivo }
    });
  } catch (error) {
    if (!esOrdenPerdida(error)) throw error;
  }

  pago.estado = 'RECHAZADO';
  pago.motivoRechazo = motivo;
  return pago.save();
};

exports.resumenFinanciero = async ({ from, to } = {}) => {
  const fechaQuery = {};
  if (typeof from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(from)) fechaQuery.$gte = from;
  if (typeof to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(to)) fechaQuery.$lte = to;
  const ventasQuery = Object.keys(fechaQuery).length ? { estado: 'PAGADO', fecha: fechaQuery } : { estado: 'PAGADO' };

  const [ventas, ultimasVentas, pendientes, cuenta] = await Promise.all([
    Pago.aggregate([
      { $match: ventasQuery },
      { $group: { _id: null, total: { $sum: '$total' }, cantidad: { $sum: 1 } } }
    ]),
    Pago.find(ventasQuery)
      .sort({ updatedAt: -1 })
      .limit(10)
      .populate('ruta', 'from to')
      .lean(),
    Pago.countDocuments({ estado: 'EN_REVISION' }),
    llamarApi('get', seatApiUrl('reportesCuentaPasarela'), { headers: encabezadoAdmin() }).catch(() => null)
  ]);

  const movimientos = cuenta?.movimientos?.movimientos || [];

  return {
    ventas: { total: ventas[0]?.total || 0, cantidad: ventas[0]?.cantidad || 0, ultimas: ultimasVentas },
    pendientes,
    pasarela: cuenta
      ? {
        modo: cuenta.pasarela?.modo,
        saldos: cuenta.saldo?.saldos || [],
        desde: cuenta.movimientos?.desde,
        hasta: cuenta.movimientos?.hasta,
        ...resumirMovimientos(movimientos),
        movimientos: movimientos.slice(-20).reverse()
      }
      : null
  };
};
