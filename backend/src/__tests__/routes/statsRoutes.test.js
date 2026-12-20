jest.mock('../../middleware/auth', () => ({
  authenticateToken: (req, res, next) => {
    req.user = { role: 'admin' };
    next();
  },
  requireAdminAccess: (req, res, next) => next()
}));
jest.mock('../../models/reservaModel', () => ({
  aggregate: jest.fn(),
  countDocuments: jest.fn(),
  distinct: jest.fn()
}));
jest.mock('../../models/boletoModel', () => ({}));
jest.mock('../../models/rutaModel', () => ({
  find: jest.fn()
}));
jest.mock('../../models/pagoModel', () => ({
  aggregate: jest.fn()
}));

const express = require('express');
const request = require('supertest');
const Reserva = require('../../models/reservaModel');
const Ruta = require('../../models/rutaModel');
const Pago = require('../../models/pagoModel');
const statsRoutes = require('../../routes/statsRoutes');

describe('stats routes', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use('/stats', statsRoutes);
  });

  test('returns reservation statistics with optional date filters and cancellation rate', async () => {
    Reserva.aggregate
      .mockResolvedValueOnce([{ route: { id: 'route-1', from: 'Quito', to: 'Cuenca' }, totalReservas: 3 }])
      .mockResolvedValueOnce([{ year: 2026, month: 12, count: 3 }]);
    Reserva.countDocuments
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(1);

    const response = await request(app)
      .get('/stats/reservas')
      .query({ from: '2026-12-01', to: '2026-12-31' });

    expect(response.status).toBe(200);
    expect(Reserva.countDocuments).toHaveBeenNthCalledWith(1, {
      createdAt: { $gte: new Date('2026-12-01'), $lte: new Date('2026-12-31') }
    });
    expect(Reserva.countDocuments).toHaveBeenNthCalledWith(2, {
      createdAt: { $gte: new Date('2026-12-01'), $lte: new Date('2026-12-31') },
      status: 'reserved'
    });
    expect(response.body.data).toEqual({
      general: {
        totalReservas: 4,
        reservasActivas: 3,
        reservasCanceladas: 1,
        tasaCancelacion: '25.00%'
      },
      porRuta: [{ route: { id: 'route-1', from: 'Quito', to: 'Cuenca' }, totalReservas: 3 }],
      porMes: [{ year: 2026, month: 12, count: 3 }],
      periodo: { from: '2026-12-01', to: '2026-12-31' }
    });
  });

  test('derives panel metrics, rounds money, and handles empty sales/catalog data', async () => {
    Reserva.aggregate.mockImplementation(async (pipeline) => {
      const group = pipeline.find((stage) => stage.$group)?.$group;
      if (group && Object.prototype.hasOwnProperty.call(group, 'total')) {
        return [{
          total: 4,
          activas: 3,
          canceladas: 1,
          asientos: 5,
          ingresos: 21.456,
          abordados: 2,
          ahorros: 3.333
        }];
      }
      return [];
    });
    Reserva.distinct.mockResolvedValue([]);
    Pago.aggregate.mockResolvedValue([{ estado: 'pagado', cantidad: 2, total: 12.345 }]);
    Ruta.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([
        { from: 'Quito', to: 'Cuenca', price: 3.5 },
        { from: 'Quito', to: 'Guayaquil', price: 10 }
      ])
    });

    const response = await request(app)
      .get('/stats/panel')
      .query({ from: '2026-12-01', to: '2026-12-31' });

    expect(response.status).toBe(200);
    expect(Reserva.aggregate).toHaveBeenCalledTimes(6);
    const dateMatch = Reserva.aggregate.mock.calls[0][0][0].$match;
    expect(dateMatch.createdAt.$gte.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(dateMatch.createdAt.$lte.toISOString()).toBe('2027-01-01T04:59:59.999Z');
    expect(Reserva.distinct).toHaveBeenCalledWith('ruta', {
      createdAt: dateMatch.createdAt,
      status: 'reserved'
    });
    expect(response.body.data).toMatchObject({
      periodo: { from: '2026-12-01', to: '2026-12-31' },
      general: {
        totalReservas: 4,
        reservasActivas: 3,
        reservasCanceladas: 1,
        tasaCancelacion: 25,
        asientosVendidos: 5,
        ingresos: 21.46,
        ticketPromedio: 7.15,
        precioPromedioAsiento: 4.29,
        pasajerosAbordados: 2,
        ahorroClientes: 3.33
      },
      pagos: [{ estado: 'pagado', cantidad: 2, total: 12.35 }],
      catalogo: {
        rutas: 2,
        rutasConVentas: 0,
        precioPromedio: 6.75,
        masCara: { from: 'Quito', to: 'Guayaquil', precio: 10 },
        masBarata: { from: 'Quito', to: 'Cuenca', precio: 3.5 }
      },
      porRuta: [],
      porDestino: [],
      porMes: [],
      porDiaSemana: [],
      descuentos: []
    });
  });

  test('returns zero-safe panel metrics when there are no reservations or routes', async () => {
    Reserva.aggregate.mockResolvedValue([]);
    Reserva.distinct.mockResolvedValue([]);
    Pago.aggregate.mockResolvedValue([]);
    Ruta.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    });

    const response = await request(app).get('/stats/panel');

    expect(response.status).toBe(200);
    expect(response.body.data.general).toMatchObject({
      totalReservas: 0,
      tasaCancelacion: 0,
      ticketPromedio: 0,
      precioPromedioAsiento: 0
    });
    expect(response.body.data.catalogo).toMatchObject({
      rutas: 0,
      rutasConVentas: 0,
      precioPromedio: 0,
      masCara: null,
      masBarata: null,
      porRango: expect.arrayContaining([
        { etiqueta: '$3 – $5', rutas: 0 },
        { etiqueta: '$16 – $20', rutas: 0 }
      ])
    });
  });
});
