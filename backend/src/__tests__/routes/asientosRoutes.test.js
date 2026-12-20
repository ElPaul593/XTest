jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn()
}));
jest.mock('../../models/holdModel', () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  countDocuments: jest.fn(),
  create: jest.fn()
}));
jest.mock('../../models/rutaModel', () => ({
  findById: jest.fn()
}));
jest.mock('../../models/reservaModel', () => ({
  find: jest.fn()
}));

const express = require('express');
const request = require('supertest');
const axios = require('axios');
const mongoose = require('mongoose');
const Hold = require('../../models/holdModel');
const Ruta = require('../../models/rutaModel');
const Reserva = require('../../models/reservaModel');
const router = require('../../routes/asientosRoutes');

describe('Asientos routes query safety', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use(express.json());
    app.use('/asientos', router);
  });

  test('rejects object-valued client identities before creating Mongo queries', async () => {
    const response = await request(app)
      .post('/asientos/reservar')
      .send({
        rutaId: '507f1f77bcf86cd799439011',
        fecha: '2026-12-11',
        asientos: [1],
        clientId: { $ne: null }
      });

    expect(response.status).toBe(400);
    expect(axios.post).not.toHaveBeenCalled();
    expect(Hold.findOne).not.toHaveBeenCalled();
  });

  test('does not pass an object-valued route filter into a reservation query', async () => {
    axios.get.mockResolvedValue({ data: { available: [1] } });

    const response = await request(app)
      .get('/asientos/disponibles')
      .query({ 'rutaId[$ne]': '507f1f77bcf86cd799439011', fecha: '2026-12-11' });

    expect(response.status).toBe(200);
    expect(Reserva.find).not.toHaveBeenCalled();
  });

  test('casts a valid route id and removes seats already sold in Mongo', async () => {
    const rutaId = '507f1f77bcf86cd799439011';
    const query = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([{ seatNumber: 1, seatNumbers: [] }])
    };
    Reserva.find.mockReturnValue(query);
    axios.get.mockResolvedValue({ data: { available: [1, 2] } });

    const response = await request(app)
      .get('/asientos/disponibles')
      .query({ rutaId, fecha: '2026-12-11' });

    expect(response.status).toBe(200);
    expect(response.body.available).toEqual([2]);
    expect(Reserva.find).toHaveBeenCalledWith({
      ruta: expect.any(mongoose.Types.ObjectId),
      fecha: '2026-12-11',
      status: 'reserved'
    });
    expect(query.select).toHaveBeenCalledWith('seatNumber seatNumbers');
  });

  test('trims an authenticated user id before reserving seats externally', async () => {
    const rutaId = '507f1f77bcf86cd799439011';
    const soldSeats = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    const route = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue({ price: 7.5 })
    };
    Reserva.find.mockReturnValue(soldSeats);
    Ruta.findById.mockReturnValue(route);
    axios.post.mockResolvedValue({ data: { holdIds: ['hold-1'] } });

    const response = await request(app)
      .post('/asientos/reservar')
      .send({
        rutaId,
        fecha: '2026-12-11',
        asientos: [1],
        userId: '  authenticated-user  '
      });

    expect(response.status).toBe(200);
    expect(axios.post.mock.calls[0][1]).toMatchObject({
      userId: 'authenticated-user',
      precioUnitario: 7.5
    });
  });

  test('uses the guest owner when the optional client id is blank', async () => {
    const soldSeats = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    Reserva.find.mockReturnValue(soldSeats);
    axios.post.mockResolvedValue({ data: { holdIds: ['hold-guest'] } });

    const response = await request(app)
      .post('/asientos/reservar')
      .send({
        rutaId: 'invalid-route-id',
        fecha: '2026-12-11',
        asientos: [1],
        clientId: '   '
      });

    expect(response.status).toBe(200);
    expect(axios.post.mock.calls[0][1].userId).toBe('guest');
  });

  test('rejects object-valued authenticated identities before querying', async () => {
    const response = await request(app)
      .post('/asientos/reservar')
      .send({
        rutaId: '507f1f77bcf86cd799439011',
        fecha: '2026-12-11',
        asientos: [1],
        userId: { $ne: null }
      });

    expect(response.status).toBe(400);
    expect(Reserva.find).not.toHaveBeenCalled();
  });
});
