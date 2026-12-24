jest.mock('../../repositories/boletoRepo', () => ({
  create: jest.fn(),
  findAll: jest.fn()
}));
jest.mock('../../models/reservaModel', () => ({
  aggregate: jest.fn(),
  findById: jest.fn()
}));
const mongoose = require('mongoose');
const BoletoRepo = require('../../repositories/boletoRepo');
const Reserva = require('../../models/reservaModel');
const BoletoService = require('../../services/boletoService');

const RUTA_ID = '507f1f77bcf86cd799439011';
const RESERVA_ID = '507f1f77bcf86cd799439012';

describe('BoletoService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('creates a boleto with the price selected for its reservation schedule', async () => {
    const ruta = { price: 12, duration: '4 horas', horaSalida: '08:00' };
    const reserva = { ruta, fecha: '2099-12-31' };
    Reserva.findById.mockReturnValue({
      populate: jest.fn().mockResolvedValue(reserva)
    });
    BoletoRepo.create.mockResolvedValue({ _id: 'ticket-1' });

    const result = await BoletoService.create({ reserva: RESERVA_ID, seatNumber: 6 });

    expect(BoletoRepo.create).toHaveBeenCalledWith({
      reserva: RESERVA_ID,
      seatNumber: 6,
      price: 12
    });
    expect(result).toEqual({ _id: 'ticket-1' });
  });

  test('rejects creation when the reservation or its route is missing', async () => {
    Reserva.findById.mockReturnValue({ populate: jest.fn().mockResolvedValue(null) });
    await expect(BoletoService.create({ reserva: RESERVA_ID })).rejects.toThrow('Reserva no encontrada');

    Reserva.findById.mockReturnValue({
      populate: jest.fn().mockResolvedValue({ ruta: null })
    });
    await expect(BoletoService.create({ reserva: RESERVA_ID })).rejects.toThrow('Ruta no encontrada');
    expect(BoletoRepo.create).not.toHaveBeenCalled();
  });

  test('maps admin reservation records and clamps pagination while escaping search text', async () => {
    const reservationId = '507f1f77bcf86cd799439012';
    const verifiedAt = new Date('2026-12-19T15:00:00Z');
    Reserva.aggregate.mockResolvedValue([{
      resumen: [{
        boletos: 4,
        activos: 2,
        abordados: 1,
        cancelados: 1,
        asientos: 5,
        ingresos: 27.456
      }],
      filtrados: [{ total: 1 }],
      data: [{
        _id: reservationId,
        codigo: 'ABCD1234',
        fecha: '2026-12-21',
        status: 'reserved',
        seatNumber: 9,
        pricing: { total: 13.456, porcentajeDescuento: 10 },
        checkIn: { verified: true, verifiedAt },
        u: { _id: 'user-1', nombre: 'Eva', apellido: 'Sol', cedula: '123', email: 'eva@example.test' },
        r: {
          _id: RUTA_ID,
          from: 'Quito',
          to: 'Cuenca',
          price: 9,
          horaSalida: '08:30',
          salidas: [{ fecha: '2026-12-21', horaSalida: '09:15' }]
        },
        v: { nombre: 'Ana', apellido: 'Luz' }
      }]
    }]);

    const result = await BoletoService.listarParaAdmin({
      q: 'a.*',
      estado: 'abordado',
      fecha: '2026-12-21',
      rutaId: RUTA_ID,
      page: 0,
      limit: 100
    });

    const pipeline = Reserva.aggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toEqual({
      fecha: '2026-12-21',
      ruta: expect.any(mongoose.Types.ObjectId)
    });
    const search = pipeline.find((stage) => stage.$match && stage.$match.$or);
    expect(search.$match.$or[0]['u.nombre']).toEqual(new RegExp('a\\.\\*', 'i'));
    const facet = pipeline.find((stage) => stage.$facet).$facet;
    expect(facet.data[0].$match).toEqual({ status: 'reserved', 'checkIn.verified': true });
    expect(facet.data[2].$skip).toBe(0);
    expect(facet.data[3].$limit).toBe(50);
    expect(result).toMatchObject({
      data: [{
        id: reservationId,
        codigo: 'ABCD1234',
        estado: 'ABORDADO',
        fecha: '2026-12-21',
        horaSalida: '09:15',
        asientos: [9],
        total: 13.46,
        descuento: 10,
        pasajero: { nombre: 'Eva Sol', documento: '123' },
        ruta: { id: RUTA_ID, from: 'Quito', to: 'Cuenca' },
        abordaje: { verificadoEn: verifiedAt, verificadoPor: 'Ana Luz' },
        qr: {
          boleto: reservationId,
          ruta: 'Quito -> Cuenca',
          asientos: [9],
          fecha: '2026-12-21',
          estado: 'reserved'
        }
      }],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
      resumen: { boletos: 4, activos: 2, abordados: 1, cancelados: 1, asientos: 5, ingresos: 27.46 }
    });
  });
});
