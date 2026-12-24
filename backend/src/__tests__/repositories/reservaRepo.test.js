jest.mock('../../models/reservaModel', () => ({
  find: jest.fn(),
  countDocuments: jest.fn()
}));

const mongoose = require('mongoose');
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

  test('casts valid user ids and combines status and date filters', async () => {
    const userId = new mongoose.Types.ObjectId();
    const query = {
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      sort: jest.fn().mockResolvedValue([{ _id: 'reserva-1' }])
    };
    Reserva.find.mockReturnValue(query);
    Reserva.countDocuments.mockResolvedValue(1);

    const result = await ReservaRepo.findAll({
      page: 2,
      limit: 5,
      status: 'reserved',
      userId: userId.toHexString(),
      from: '2026-01-01',
      to: '2026-01-31'
    });

    const filter = Reserva.find.mock.calls[0][0];
    expect(filter).toEqual({
      status: 'reserved',
      user: expect.any(mongoose.Types.ObjectId),
      createdAt: {
        $gte: new Date('2026-01-01'),
        $lte: new Date('2026-01-31')
      }
    });
    expect(filter.user.toHexString()).toBe(userId.toHexString());
    expect(query.skip).toHaveBeenCalledWith(5);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 1,
      totalPages: 1
    });
  });

  test("filters a user's reservations by travel date before pagination", async () => {
    const userId = new mongoose.Types.ObjectId();
    const query = {
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      sort: jest.fn().mockResolvedValue([{ _id: 'reserva-1' }])
    };
    Reserva.find.mockReturnValue(query);
    Reserva.countDocuments.mockResolvedValue(1);

    const result = await ReservaRepo.findMine({
      userId,
      page: 2,
      limit: 5,
      fechaDesde: '2026-01-01',
      fechaHasta: '2026-01-31'
    });

    const filter = Reserva.find.mock.calls[0][0];
    expect(filter.user).toEqual(userId);
    expect(filter.fecha).toMatchObject({ $gte: '2026-01-01', $lte: '2026-01-31' });
    expect(Reserva.countDocuments).toHaveBeenCalledWith(filter);
    expect(query.skip).toHaveBeenCalledWith(5);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 1,
      totalPages: 1
    });
  });

  test("returns all of the user's reservations when no travel date is selected", async () => {
    const userId = new mongoose.Types.ObjectId();
    const query = {
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      sort: jest.fn().mockResolvedValue([{ _id: 'reserva-1' }])
    };
    Reserva.find.mockReturnValue(query);
    Reserva.countDocuments.mockResolvedValue(1);

    const result = await ReservaRepo.findMine({ userId });

    expect(Reserva.find).toHaveBeenCalledWith({ user: userId });
    expect(Reserva.countDocuments).toHaveBeenCalledWith({ user: userId });
    expect(result.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1
    });
  });

  test('rejects invalid travel date ranges before querying MongoDB', async () => {
    const userId = new mongoose.Types.ObjectId();

    await expect(ReservaRepo.findMine({
      userId,
      fechaDesde: '2026-02-30'
    })).rejects.toMatchObject({ statusCode: 400 });
    await expect(ReservaRepo.findMine({
      userId,
      fechaDesde: '2026-02-02',
      fechaHasta: '2026-02-01'
    })).rejects.toMatchObject({ statusCode: 400 });

    expect(Reserva.find).not.toHaveBeenCalled();
    expect(Reserva.countDocuments).not.toHaveBeenCalled();
  });
});
