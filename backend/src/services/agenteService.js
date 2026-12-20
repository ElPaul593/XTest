const mongoose = require('mongoose');
const axios = require('axios');
const Reserva = require('../models/reservaModel');
const Ruta = require('../models/rutaModel');
const AppError = require('../utils/AppError');
const sanitizeLogValue = require('../utils/sanitizeLogValue');
const { terminalesDeRuta } = require('../utils/terminales');
const { getRouteDurationMinutes } = require('../utils/dateTimeUtils');
const { seatApiUrl } = require('../config/externalApis');

/**
 * PATRÓN DE DISEÑO: Service Layer Pattern
 * Lógica de negocio del control de abordaje: rutas asignadas, pasajeros,
 * verificación de boletos por QR y estado del bus de un viaje.
 *
 * Lo usan dos roles con la misma pantalla:
 *   - VERIFICADOR: el personal en el terminal. Escanea el QR del boleto y ve el
 *     estado del bus (quién subió, quién falta, cuándo sale).
 *   - AGENTE (y ADMIN): mismas acciones.
 *
 * PRINCIPIO SOLID: Single Responsibility Principle (SRP)
 * Responsabilidad única: reglas de verificación/control de boletos.
 */

/** Ecuador no tiene horario de verano: siempre UTC-5. */
const ZONA_ECUADOR = 'America/Guayaquil';
const OFFSET_ECUADOR = '-05:00';
const TIMEOUT_SEAT_API_MS = 6000;

/** Fecha de hoy en Ecuador (yyyy-mm-dd), aunque el servidor esté en UTC. */
function hoyEcuador(ahora = new Date()) {
  return ahora.toLocaleDateString('en-CA', { timeZone: ZONA_ECUADOR });
}

/** Instante real de una fecha y hora de Ecuador. */
function instanteEcuador(fecha, hora) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) || !/^\d{2}:\d{2}$/.test(String(hora || ''))) return null;
  const d = new Date(`${fecha}T${hora}:00${OFFSET_ECUADOR}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Hora de salida de una ruta en una fecha: la salida programada o la hora base. */
function horaSalidaDe(ruta, fecha) {
  const salida = Array.isArray(ruta?.salidas)
    ? ruta.salidas.find((s) => s && s.fecha === fecha && s.activo !== false)
    : null;
  return salida?.horaSalida || ruta?.horaSalida || '08:00';
}

/** Próximas salidas programadas (desde hoy), ordenadas. */
function proximasSalidas(ruta, hoy = hoyEcuador()) {
  const salidas = Array.isArray(ruta?.salidas)
    ? ruta.salidas.filter((s) => s && s.activo !== false && s.fecha && s.fecha >= hoy)
    : [];
  return salidas
    .map((s) => ({ fecha: s.fecha, horaSalida: s.horaSalida || ruta.horaSalida || '08:00' }))
    .sort((a, b) => `${a.fecha} ${a.horaSalida}`.localeCompare(`${b.fecha} ${b.horaSalida}`));
}

/**
 * Extrae el ID de la reserva desde el contenido escaneado del QR.
 * El QR del boleto codifica un JSON { boleto, ruta, asientos, ... } donde
 * `boleto` es el ID de la reserva. También acepta el ID directo (texto plano).
 */
function parseReservaId(codigo) {
  if (!codigo) return null;
  const raw = String(codigo).trim();
  try {
    const obj = JSON.parse(raw);
    if (obj && (obj.boleto || obj.reserva || obj.id)) {
      return String(obj.boleto || obj.reserva || obj.id);
    }
  } catch (_) {
    // No era JSON: se asume que es el ID directo.
  }
  return raw;
}

/**
 * Determina las rutas que el usuario puede controlar.
 * - admin: todas las rutas.
 * - agente/verificador con rutas asignadas: solo esas.
 * - sin rutas asignadas: todas (fallback para que el flujo sea usable
 *   de inmediato; se marca con `fallback: true`).
 */
async function resolveRutaScope(agent) {
  const role = String(agent.role || '').toLowerCase();
  const assigned = Array.isArray(agent.assignedRutas)
    ? agent.assignedRutas.map((r) => String(r._id || r))
    : [];

  if (role === 'admin' || assigned.length === 0) {
    const all = await Ruta.find().select('_id').lean();
    return { ids: all.map((r) => String(r._id)), fallback: role !== 'admin' && assigned.length === 0 };
  }
  return { ids: assigned, fallback: false };
}

function passengerName(reserva) {
  const u = reserva.user;
  if (u && typeof u === 'object') {
    return `${u.nombre || ''} ${u.apellido || ''}`.trim() || 'Pasajero';
  }
  return 'Pasajero';
}

function getSeats(reserva) {
  if (Array.isArray(reserva.seatNumbers) && reserva.seatNumbers.length > 0) return reserva.seatNumbers;
  return reserva.seatNumber ? [reserva.seatNumber] : [];
}

function serializePasajero(reserva) {
  const u = reserva.user && typeof reserva.user === 'object' ? reserva.user : null;
  return {
    reservaId: String(reserva._id || reserva.id),
    nombre: passengerName(reserva),
    cedula: u ? (u.cedula || u.pasaporte || null) : null,
    asientos: getSeats(reserva),
    fecha: reserva.fecha || null,
    status: reserva.status,
    verificado: !!(reserva.checkIn && reserva.checkIn.verified),
    verifiedAt: reserva.checkIn ? reserva.checkIn.verifiedAt || null : null
  };
}

/**
 * Lista las rutas asignadas con conteo de pasajeros / verificados / pendientes
 * y la próxima salida de cada una con su propio conteo.
 *
 * Una sola agregación para todas las rutas: antes se hacía una consulta por
 * ruta (160 rutas = 160 consultas a Mongo).
 */
exports.getRutas = async (agent) => {
  const { ids, fallback } = await resolveRutaScope(agent);
  const objectIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id)).map((id) => new mongoose.Types.ObjectId(id));
  const [rutas, conteos] = await Promise.all([
    Ruta.find({ _id: { $in: objectIds } }).select('-polyline').sort({ from: 1, to: 1 }).lean(),
    Reserva.aggregate([
      { $match: { ruta: { $in: objectIds }, status: 'reserved' } },
      {
        $group: {
          _id: { ruta: '$ruta', fecha: '$fecha' },
          reservas: { $sum: 1 },
          verificados: { $sum: { $cond: [{ $eq: ['$checkIn.verified', true] }, 1, 0] } }
        }
      }
    ])
  ]);

  const porRuta = new Map();
  conteos.forEach((c) => {
    const key = String(c._id.ruta);
    if (!porRuta.has(key)) porRuta.set(key, []);
    porRuta.get(key).push({ fecha: c._id.fecha || null, reservas: c.reservas, verificados: c.verificados });
  });

  const hoy = hoyEcuador();

  const result = rutas.map((ruta) => {
    const lista = porRuta.get(String(ruta._id)) || [];
    const totalPasajeros = lista.reduce((t, c) => t + c.reservas, 0);
    const verificados = lista.reduce((t, c) => t + c.verificados, 0);
    const salidas = proximasSalidas(ruta, hoy);
    const proxima = salidas[0] || null;
    const delProximo = proxima ? lista.find((c) => c.fecha === proxima.fecha) : null;

    return {
      id: String(ruta._id),
      name: ruta.name || `${ruta.from} - ${ruta.to}`,
      from: ruta.from,
      to: ruta.to,
      duration: ruta.duration,
      price: ruta.price,
      totalPasajeros,
      verificados,
      pendientes: totalPasajeros - verificados,
      terminales: terminalesDeRuta(ruta),
      salidas: salidas.slice(0, 6),
      proximaSalida: proxima
        ? {
          ...proxima,
          esHoy: proxima.fecha === hoy,
          reservas: delProximo?.reservas || 0,
          verificados: delProximo?.verificados || 0
        }
        : null
    };
  });

  return { rutas: result, fallback, hoy };
};

/**
 * Lista los pasajeros (reservas activas) de una ruta con su estado de
 * verificación. Con `fecha`, solo los de ese viaje.
 */
exports.getPasajeros = async (agent, rutaId, { fecha } = {}) => {
  if (!mongoose.Types.ObjectId.isValid(rutaId)) throw new AppError('ID de ruta inválido', 400);
  const ruta = await Ruta.findById(rutaId).select('-polyline').lean();
  if (!ruta) throw new AppError('Ruta no encontrada', 404);

  const filtro = { ruta: rutaId, status: 'reserved' };
  if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(String(fecha))) filtro.fecha = String(fecha);

  const reservas = await Reserva.find(filtro)
    .populate('user', 'nombre apellido cedula pasaporte')
    .sort({ createdAt: 1 })
    .lean();

  const pasajeros = reservas.map(serializePasajero);
  const verificados = pasajeros.filter((p) => p.verificado).length;

  return {
    ruta: {
      id: String(ruta._id),
      name: ruta.name || `${ruta.from} - ${ruta.to}`,
      from: ruta.from,
      to: ruta.to,
      duration: ruta.duration
    },
    fecha: filtro.fecha || null,
    pasajeros,
    resumen: {
      total: pasajeros.length,
      verificados,
      pendientes: pasajeros.length - verificados
    }
  };
};

/** Bloqueos activos del viaje en la API de asientos. Si no responde, null. */
async function holdsDelViaje(rutaId, fecha) {
  try {
    const response = await axios.get(seatApiUrl('viewModel'), {
      params: { rutaId, fecha },
      timeout: TIMEOUT_SEAT_API_MS
    });
    const asientos = Array.isArray(response.data?.asientos) ? response.data.asientos : [];
    return new Set(
      asientos
        .filter((a) => a && (a.estado === 'en_hold' || a.estado === 'miHold'))
        .map((a) => Number(a.numero))
    );
  } catch (error) {
    console.warn(`[agenteService] API de asientos sin respuesta para ${sanitizeLogValue(rutaId)}/${sanitizeLogValue(fecha)}: ${sanitizeLogValue(error.message)}`);
    return null;
  }
}

/** Estado del bus según la hora: programado, abordando, en ruta o finalizado. */
function estadoSalida(salida, llegada, ahora = new Date()) {
  if (!salida) return { estado: 'sin_horario', etiqueta: 'Sin horario' };
  const minutos = Math.round((salida.getTime() - ahora.getTime()) / 60000);
  if (minutos > 60) return { estado: 'programado', etiqueta: 'Programado', minutosParaSalida: minutos };
  if (minutos > 0) return { estado: 'abordando', etiqueta: 'Abordando', minutosParaSalida: minutos };
  if (llegada && ahora < llegada) return { estado: 'en_ruta', etiqueta: 'En ruta', minutosParaSalida: minutos };
  return { estado: 'finalizado', etiqueta: 'Viaje finalizado', minutosParaSalida: minutos };
}

/**
 * Estado actual del bus de un viaje (ruta + fecha): ocupación asiento por
 * asiento, quién subió, quién falta y cuánto queda para la salida.
 *
 * Combina tres fuentes:
 *   - Mongo: los boletos vendidos y su abordaje (la verdad sobre los pasajeros).
 *   - La API de asientos: los asientos que alguien tiene apartados ahora mismo
 *     mientras paga (no son pasajeros todavía, pero el asiento no está libre).
 *   - La ruta: hora de salida, duración y terminales.
 */
exports.getViaje = async (agent, { rutaId, fecha } = {}) => {
  if (!mongoose.Types.ObjectId.isValid(rutaId)) throw new AppError('ID de ruta inválido', 400);
  const fechaViaje = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) ? String(fecha) : hoyEcuador();

  const ruta = await Ruta.findById(rutaId).select('-polyline').lean();
  if (!ruta) throw new AppError('Ruta no encontrada', 404);

  const [reservas, holds] = await Promise.all([
    Reserva.find({ ruta: rutaId, fecha: fechaViaje, status: 'reserved' })
      .populate('user', 'nombre apellido cedula pasaporte')
      .sort({ createdAt: 1 })
      .lean(),
    holdsDelViaje(String(rutaId), fechaViaje)
  ]);

  const capacidad = Math.max(1, Number(ruta.seats) || 40);
  const asientoAPasajero = new Map();
  reservas.forEach((reserva) => {
    const verificado = !!(reserva.checkIn && reserva.checkIn.verified);
    getSeats(reserva).forEach((numero) => {
      asientoAPasajero.set(Number(numero), { reservaId: String(reserva._id), nombre: passengerName(reserva), verificado });
    });
  });

  const asientos = Array.from({ length: capacidad }, (_, i) => {
    const numero = i + 1;
    const pasajero = asientoAPasajero.get(numero);
    if (pasajero) {
      return { numero, estado: pasajero.verificado ? 'abordo' : 'pendiente', pasajero: pasajero.nombre, reservaId: pasajero.reservaId };
    }
    if (holds && holds.has(numero)) return { numero, estado: 'en_hold' };
    return { numero, estado: 'libre' };
  });

  const pasajeros = reservas.map(serializePasajero);
  const vendidos = asientos.filter((a) => a.estado === 'abordo' || a.estado === 'pendiente').length;
  const abordo = asientos.filter((a) => a.estado === 'abordo').length;
  const enHold = asientos.filter((a) => a.estado === 'en_hold').length;

  const horaSalida = horaSalidaDe(ruta, fechaViaje);
  const salida = instanteEcuador(fechaViaje, horaSalida);
  const duracionMin = getRouteDurationMinutes(ruta);
  const llegada = salida && duracionMin != null ? new Date(salida.getTime() + duracionMin * 60000) : null;

  const { ids } = await resolveRutaScope(agent);

  return {
    ruta: {
      id: String(ruta._id),
      name: ruta.name || `${ruta.from} - ${ruta.to}`,
      from: ruta.from,
      to: ruta.to,
      duration: ruta.duration,
      price: ruta.price
    },
    terminales: terminalesDeRuta(ruta),
    asignada: ids.includes(String(ruta._id)),
    fecha: fechaViaje,
    esHoy: fechaViaje === hoyEcuador(),
    horaSalida,
    salidaIso: salida ? salida.toISOString() : null,
    llegadaEstimadaIso: llegada ? llegada.toISOString() : null,
    ...estadoSalida(salida, llegada),
    resumen: {
      capacidad,
      vendidos,
      abordo,
      faltan: vendidos - abordo,
      enHold,
      libres: capacidad - vendidos - enHold,
      reservas: pasajeros.length,
      reservasAbordo: pasajeros.filter((p) => p.verificado).length,
      ocupacionPct: Math.round((vendidos / capacidad) * 100)
    },
    seatApi: holds ? 'conectada' : 'sin_conexion',
    asientos,
    pasajeros,
    salidas: proximasSalidas(ruta).slice(0, 6)
  };
};

/**
 * Verifica un boleto a partir del contenido del QR (o ID de reserva).
 * Marca el abordaje (checkIn) de forma idempotente: si ya estaba verificado,
 * lo informa sin volver a marcarlo. Devuelve además el estado del bus de ese
 * viaje para mostrarlo debajo del resultado.
 */
exports.verificar = async (agent, codigo) => {
  const reservaId = parseReservaId(codigo);
  if (!reservaId || !mongoose.Types.ObjectId.isValid(reservaId)) {
    throw new AppError('Código de boleto inválido. Escanea un QR válido.', 400);
  }

  const reserva = await Reserva.findById(reservaId)
    .populate('user', 'nombre apellido cedula pasaporte')
    .populate('ruta', 'from to duration price name horaSalida salidas seats');
  if (!reserva) throw new AppError('Boleto no encontrado', 404);

  const rutaId = reserva.ruta ? String(reserva.ruta._id || reserva.ruta) : null;
  const { ids } = await resolveRutaScope(agent);
  const pertenece = rutaId ? ids.includes(rutaId) : false;
  const hoy = hoyEcuador();
  const fechaViaje = reserva.fecha || null;
  const horaSalida = reserva.ruta && typeof reserva.ruta === 'object' && fechaViaje
    ? horaSalidaDe(reserva.ruta, fechaViaje)
    : null;

  const base = {
    pasajero: passengerName(reserva),
    cedula: reserva.user && typeof reserva.user === 'object'
      ? (reserva.user.cedula || reserva.user.pasaporte || null)
      : null,
    ruta: reserva.ruta && typeof reserva.ruta === 'object'
      ? { id: rutaId, from: reserva.ruta.from, to: reserva.ruta.to, name: reserva.ruta.name }
      : null,
    asientos: getSeats(reserva),
    pertenece,
    reservaId: String(reserva._id),
    fechaViaje,
    horaSalida,
    esDeHoy: fechaViaje ? fechaViaje === hoy : null,
    avisoFecha: fechaViaje && fechaViaje !== hoy
      ? (fechaViaje < hoy
        ? `Este boleto era para el ${fechaViaje}: el viaje ya pasó.`
        : `Este boleto es para el ${fechaViaje}, no para hoy.`)
      : null
  };

  const conViaje = async (resultado) => {
    if (!rutaId || !fechaViaje) return resultado;
    try {
      return { ...resultado, viaje: await exports.getViaje(agent, { rutaId, fecha: fechaViaje }) };
    } catch (error) {
      console.warn('[agenteService] No se pudo armar el estado del viaje:', sanitizeLogValue(error.message));
      return resultado;
    }
  };

  if (reserva.status === 'cancelled') {
    return conViaje({ ...base, estado: 'CANCELADO', mensaje: 'Este boleto fue CANCELADO. No es válido.' });
  }

  if (reserva.checkIn && reserva.checkIn.verified) {
    return conViaje({
      ...base,
      estado: 'YA_VERIFICADO',
      verifiedAt: reserva.checkIn.verifiedAt,
      mensaje: 'Este boleto ya había sido verificado.'
    });
  }

  reserva.checkIn = { verified: true, verifiedAt: new Date(), verifiedBy: agent._id };
  await reserva.save();

  return conViaje({
    ...base,
    estado: 'VERIFICADO',
    verifiedAt: reserva.checkIn.verifiedAt,
    mensaje: pertenece
      ? 'Boleto verificado correctamente. El pasajero puede abordar.'
      : 'Boleto válido, pero NO pertenece a tus rutas asignadas.'
  });
};

/** Control manual: marca o desmarca el abordaje de un pasajero (por nombre/lista). */
exports.toggle = async (agent, reservaId, verified) => {
  if (!mongoose.Types.ObjectId.isValid(reservaId)) throw new AppError('ID de reserva inválido', 400);
  const reserva = await Reserva.findById(reservaId).populate('user', 'nombre apellido cedula pasaporte');
  if (!reserva) throw new AppError('Reserva no encontrada', 404);

  if (verified) {
    reserva.checkIn = { verified: true, verifiedAt: new Date(), verifiedBy: agent._id };
  } else {
    reserva.checkIn = { verified: false, verifiedAt: null, verifiedBy: null };
  }
  await reserva.save();
  return serializePasajero(reserva);
};

// Expuestos para las pruebas unitarias.
exports._internals = { hoyEcuador, instanteEcuador, horaSalidaDe, proximasSalidas, estadoSalida, parseReservaId, holdsDelViaje };
