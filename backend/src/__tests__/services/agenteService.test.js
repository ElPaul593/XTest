jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../models/reservaModel', () => ({
  aggregate: jest.fn(),
  find: jest.fn(),
  findById: jest.fn()
}));
jest.mock('../../models/rutaModel', () => ({
  find: jest.fn(),
  findById: jest.fn()
}));

const axios = require('axios');
const Reserva = require('../../models/reservaModel');
const Ruta = require('../../models/rutaModel');
const AgenteService = require('../../services/agenteService');

const RUTA_ID = '507f1f77bcf86cd799439011';
const RESERVA_ID = '507f1f77bcf86cd799439012';

function queryReturning(value) {
  return {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  };
}

describe('AgenteService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('builds the trip seat status from reservations and live holds', async () => {
    const ruta = {
      _id: RUTA_ID,
      from: 'Quito',
      to: 'Guayaquil',
      duration: '2 horas',
      price: 8,
      seats: 4,
      horaSalida: '10:00',
      salidas: [{ fecha: '2099-12-31', horaSalida: '10:00' }]
    };
    const reserva = {
      _id: RESERVA_ID,
      user: { nombre: 'Ana', apellido: 'Pérez', cedula: '123' },
      seatNumbers: [1, 2],
      fecha: '2099-12-31',
      status: 'reserved',
      checkIn: { verified: true, verifiedAt: new Date('2026-01-01T10:00:00Z') }
    };
    Ruta.findById.mockReturnValue(queryReturning(ruta));
    Reserva.find.mockReturnValue(queryReturning([reserva]));
    axios.get.mockResolvedValue({
      data: { asientos: [{ numero: 3, estado: 'en_hold' }, { numero: 4, estado: 'miHold' }] }
    });

    const result = await AgenteService.getViaje(
      { role: 'agente', assignedRutas: [RUTA_ID] },
      { rutaId: RUTA_ID, fecha: '2099-12-31' }
    );

    expect(Reserva.find).toHaveBeenCalledWith({
      ruta: RUTA_ID,
      fecha: '2099-12-31',
      status: 'reserved'
    });
    expect(axios.get).toHaveBeenCalledWith(expect.any(String), {
      params: { rutaId: RUTA_ID, fecha: '2099-12-31' },
      timeout: 6000
    });
    expect(result).toMatchObject({
      asignada: true,
      fecha: '2099-12-31',
      horaSalida: '10:00',
      estado: 'programado',
      seatApi: 'conectada',
      resumen: {
        capacidad: 4,
        vendidos: 2,
        abordo: 2,
        faltan: 0,
        enHold: 2,
        libres: 0,
        reservas: 1,
        reservasAbordo: 1
      },
      asientos: [
        { numero: 1, estado: 'abordo', pasajero: 'Ana Pérez', reservaId: RESERVA_ID },
        { numero: 2, estado: 'abordo', pasajero: 'Ana Pérez', reservaId: RESERVA_ID },
        { numero: 3, estado: 'en_hold' },
        { numero: 4, estado: 'en_hold' }
      ],
      pasajeros: [{
        reservaId: RESERVA_ID,
        nombre: 'Ana Pérez',
        cedula: '123',
        asientos: [1, 2],
        verificado: true
      }]
    });
  });

  test('verifies a reservation from QR JSON once and returns the linked trip', async () => {
    const verifiedAt = new Date('2026-12-20T12:00:00Z');
    const reserva = {
      _id: RESERVA_ID,
      user: { nombre: 'Luis', apellido: 'Vega', pasaporte: 'P-42' },
      ruta: { _id: RUTA_ID, from: 'Quito', to: 'Cuenca', name: 'Quito - Cuenca', horaSalida: '08:00' },
      seatNumber: 7,
      fecha: '2099-12-31',
      status: 'reserved',
      save: jest.fn().mockResolvedValue(undefined)
    };
    const findQuery = {
      populate: jest.fn().mockReturnThis()
    };
    findQuery.populate.mockReturnValue(findQuery);
    Object.defineProperty(findQuery, 'then', {
      value: (resolve, reject) => Promise.resolve(reserva).then(resolve, reject)
    });
    Reserva.findById.mockReturnValue(findQuery);
    const trip = { ruta: { id: RUTA_ID }, resumen: { reservas: 1 } };
    const getViaje = jest.spyOn(AgenteService, 'getViaje').mockResolvedValue(trip);

    const result = await AgenteService.verificar(
      { _id: 'agent-1', role: 'agente', assignedRutas: [RUTA_ID] },
      JSON.stringify({ boleto: RESERVA_ID })
    );

    expect(reserva.save).toHaveBeenCalledTimes(1);
    expect(reserva.checkIn).toMatchObject({ verified: true, verifiedBy: 'agent-1' });
    expect(reserva.checkIn.verifiedAt).toBeInstanceOf(Date);
    expect(getViaje).toHaveBeenCalledWith(
      expect.objectContaining({ _id: 'agent-1' }),
      { rutaId: RUTA_ID, fecha: '2099-12-31' }
    );
    expect(result).toMatchObject({
      estado: 'VERIFICADO',
      pasajero: 'Luis Vega',
      cedula: 'P-42',
      asientos: [7],
      pertenece: true,
      viaje: trip
    });
    getViaje.mockRestore();
  });
});
