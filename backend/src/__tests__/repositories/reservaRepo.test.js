jest.mock('../../models/reservaModel', () => ({
  find: jest.fn(),
  countDocuments: jest.fn()
}));

const Reserva = require('../../models/reservaModel');
const ReservaRepo = require('../../repositories/reservaRepo');

describe('ReservaRepo query filters', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('rejects operator objects in status and user filters before querying MongoDB', async () => {
    await expect(ReservaRepo.findAll({ status: { $ne: 'cancelled' } }))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(ReservaRepo.findAll({ userId: { $ne: null } }))
      .rejects.toMatchObject({ statusCode: 400 });

    expect(Reserva.find).not.toHaveBeenCalled();
    expect(Reserva.countDocuments).not.toHaveBeenCalled();
  });
});
