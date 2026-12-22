import { describe, expect, it } from 'vitest';
import { getFechaHoyEcuador, getFutureDepartures, isFutureDeparture } from './bookingDates';

describe('booking date helpers', () => {
  it('uses the Ecuador calendar date instead of the UTC date', () => {
    expect(getFechaHoyEcuador(new Date('2026-12-21T04:30:00.000Z'))).toBe('2026-12-20');
  });

  it('accepts only active departures that have not passed in Ecuador time', () => {
    const now = new Date('2026-12-21T05:30:00.000Z');
    const departures = [
      { fecha: '2026-12-20', horaSalida: '23:59' },
      { fecha: '2026-12-21', horaSalida: '00:15' },
      { fecha: '2026-12-21', horaSalida: '02:00', activo: false },
      { fecha: '2026-12-22', horaSalida: '09:00' }
    ];

    expect(isFutureDeparture('2026-12-21', '00:15', now)).toBe(false);
    expect(getFutureDepartures(departures, '2026-12-21', now)).toEqual([]);
    expect(getFutureDepartures(departures, '2026-12-22', now)).toEqual([departures[3]]);
    expect(isFutureDeparture('2026-02-30', '09:00', now)).toBe(false);
  });
});
