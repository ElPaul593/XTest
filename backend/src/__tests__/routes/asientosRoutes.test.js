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
const Hold = require('../../models/holdModel');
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
});
