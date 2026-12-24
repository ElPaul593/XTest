const ECUADOR_TIME_ZONE = 'America/Guayaquil';

function getEcuadorDateTimeParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ECUADOR_TIME_ZONE,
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

export function getFechaHoyEcuador(now = new Date()) {
  const { year, month, day } = getEcuadorDateTimeParts(now);
  return `${year}-${month}-${day}`;
}

function isValidSchedule(fecha, horaSalida) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horaSalida || '')) {
    return false;
  }

  const [year, month, day] = fecha.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export function isFutureDeparture(fecha, horaSalida, now = new Date()) {
  if (!isValidSchedule(fecha, horaSalida)) return false;

  const current = getEcuadorDateTimeParts(now);
  const currentDate = `${current.year}-${current.month}-${current.day}`;
  if (fecha !== currentDate) return fecha > currentDate;

  const [scheduledHour, scheduledMinute] = horaSalida.split(':').map(Number);
  const currentMinute = Number(current.hour) * 60 + Number(current.minute);
  return scheduledHour * 60 + scheduledMinute > currentMinute;
}

export function getFutureDepartures(salidas, fecha, now = new Date()) {
  if (!Array.isArray(salidas)) return [];
  return salidas.filter((salida) => salida
    && salida.activo !== false
    && (!fecha || salida.fecha === fecha)
    && isFutureDeparture(salida.fecha, salida.horaSalida, now));
}
