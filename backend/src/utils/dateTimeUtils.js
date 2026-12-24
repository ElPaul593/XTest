const DEFAULT_HORAS_SALIDA = ['07:00', '09:30', '14:00', '18:00'];

function hashString(value) {
  const text = String(value || '').trim().toLowerCase();
  let hash = 0;

  for (let index = 0; index < text.length; index += 1) {
    hash = Math.trunc(hash * 31 + (text.codePointAt(index) || 0));
  }

  return Math.abs(hash);
}

function getDeterministicHoraSalida(origen, destino) {
  const index = hashString(`${origen}-${destino}`) % DEFAULT_HORAS_SALIDA.length;
  return DEFAULT_HORAS_SALIDA[index];
}

function parseDurationToMinutes(duration) {
  if (typeof duration === 'number' && Number.isFinite(duration)) {
    return duration / 60;
  }

  const normalized = String(duration || '').trim().toLowerCase();
  if (!normalized) return null;

  const compact = normalized.replaceAll(' ', '');
  let splitAt = -1;

  for (let index = 0; index < compact.length; index += 1) {
    const char = compact[index];
    const isNumeric = char >= '0' && char <= '9';
    const isDecimalSeparator = char === '.' || char === ',';
    if (!isNumeric && !isDecimalSeparator) {
      splitAt = index;
      break;
    }
  }

  if (splitAt <= 0) return null;

  const value = Number(compact.slice(0, splitAt).replace(',', '.'));
  if (Number.isNaN(value)) return null;

  const unit = compact.slice(splitAt);
  if (unit.startsWith('h')) {
    return value * 60;
  }
  if (unit.startsWith('m')) {
    return value;
  }

  return null;
}

function combineDateAndTime(fecha, horaSalida) {
  if (!fecha || !horaSalida) return null;

  const [year, month, day] = String(fecha).split('-').map(Number);
  const [hours, minutes] = String(horaSalida).split(':').map(Number);

  if ([year, month, day, hours, minutes].some((value) => Number.isNaN(value))) {
    return null;
  }

  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

function getRouteDurationMinutes(ruta) {
  if (!ruta) return null;

  if (typeof ruta.duracionEstimada === 'number' && Number.isFinite(ruta.duracionEstimada)) {
    return ruta.duracionEstimada / 60;
  }

  const fromDuration = parseDurationToMinutes(ruta.duration);
  return fromDuration;
}

function buildRouteSchedule(ruta, fechaViaje) {
  const departureDate = combineDateAndTime(fechaViaje, ruta?.horaSalida || '08:00');
  if (!departureDate) {
    return {
      departureDate: null,
      arrivalDate: null,
      durationMinutes: null,
      hoursUntilDeparture: null,
      hoursUntilArrival: null
    };
  }

  const durationMinutes = getRouteDurationMinutes(ruta);
  const arrivalDate = durationMinutes != null
    ? new Date(departureDate.getTime() + durationMinutes * 60 * 1000)
    : null;

  const now = new Date();
  const hoursUntilDeparture = Math.floor((departureDate.getTime() - now.getTime()) / (1000 * 60 * 60));
  const hoursUntilArrival = arrivalDate
    ? Math.floor((arrivalDate.getTime() - now.getTime()) / (1000 * 60 * 60))
    : null;

  return {
    departureDate,
    arrivalDate,
    durationMinutes,
    hoursUntilDeparture,
    hoursUntilArrival
  };
}

function getEcuadorDateTimeParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Guayaquil',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);

  return Object.fromEntries(parts
    .filter((part) => part.type !== 'literal')
    .map(({ type, value }) => [type, value]));
}

function isFutureDeparture(fecha, horaSalida, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horaSalida || '')) return false;

  const [year, month, day] = fecha.split('-').map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (parsedDate.getUTCFullYear() !== year
    || parsedDate.getUTCMonth() !== month - 1
    || parsedDate.getUTCDate() !== day) return false;

  const current = getEcuadorDateTimeParts(now);
  const currentDate = `${current.year}-${current.month}-${current.day}`;
  if (fecha !== currentDate) return fecha > currentDate;

  const [scheduledHour, scheduledMinute] = horaSalida.split(':').map(Number);
  return scheduledHour * 60 + scheduledMinute > Number(current.hour) * 60 + Number(current.minute);
}

function hasFutureDeparture(ruta, fecha, now = new Date()) {
  return Array.isArray(ruta?.salidas) && ruta.salidas.some((salida) =>
    salida?.activo !== false
    && salida.fecha === fecha
    && isFutureDeparture(salida.fecha, salida.horaSalida, now));
}

module.exports = {
  getDeterministicHoraSalida,
  parseDurationToMinutes,
  combineDateAndTime,
  getRouteDurationMinutes,
  buildRouteSchedule,
  isFutureDeparture,
  hasFutureDeparture
};