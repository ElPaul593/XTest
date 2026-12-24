const { serializeReserva } = require('../../utils/serializers');

describe('serializeReserva', () => {
  test('does not duplicate the legacy seatNumber when seatNumbers is present', () => {
    const serialized = serializeReserva({
      seatNumber: 31,
      seatNumbers: [31, 31]
    });

    expect(serialized.seatNumbers).toEqual([31]);
  });

  test('preserves distinct seats in a multi-seat reservation', () => {
    const serialized = serializeReserva({
      seatNumber: 31,
      seatNumbers: [31, 32]
    });

    expect(serialized.seatNumbers).toEqual([31, 32]);
  });

  test('uses the legacy seatNumber when seatNumbers is absent', () => {
    const serialized = serializeReserva({
      seatNumber: 31
    });

    expect(serialized.seatNumbers).toEqual([31]);
  });
});
