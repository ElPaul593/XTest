const { hasFutureDeparture, isFutureDeparture } = require('../../utils/dateTimeUtils');

describe('Ecuador departure-date validation', () => {
  test('uses the Ecuador date and time instead of the server UTC date', () => {
    const now = new Date('2026-12-21T04:30:00.000Z');

    expect(isFutureDeparture('2026-12-20', '23:45', now)).toBe(true);
    expect(isFutureDeparture('2026-12-20', '23:15', now)).toBe(false);
  });

  test('requires an active, valid future departure on the requested date', () => {
    const route = {
      salidas: [
        { fecha: '2026-12-19', horaSalida: '10:00', activo: true },
        { fecha: '2026-12-21', horaSalida: '00:15', activo: true },
        { fecha: '2026-12-21', horaSalida: '08:00', activo: false },
        { fecha: '2026-12-22', horaSalida: '09:00', activo: true }
      ]
    };
    const now = new Date('2026-12-21T05:30:00.000Z');

    expect(hasFutureDeparture(route, '2026-12-21', now)).toBe(false);
    expect(hasFutureDeparture(route, '2026-12-22', now)).toBe(true);
    expect(hasFutureDeparture({ salidas: [] }, '2026-12-22', now)).toBe(false);
  });
});
