jest.mock('axios', () => jest.fn());
jest.mock('../../models/pagoModel', () => ({
  create: jest.fn(),
  findOne: jest.fn(),
  find: jest.fn(),
  aggregate: jest.fn(),
  countDocuments: jest.fn()
}));
jest.mock('../../models/reservaModel', () => ({
  create: jest.fn()
}));
jest.mock('../../models/rutaModel', () => ({
  findById: jest.fn()
}));
jest.mock('../../services/boletoEmailService', () => ({
  enviarBoletoPorCorreo: jest.fn()
}));
jest.mock('../../config/externalApis', () => ({
  seatApiUrl: jest.fn((clave, sufijo = '') => `https://seat-api.test/${clave}${sufijo}`),
  PAGO_REQUEST_TIMEOUT_MS: 1000
}));
jest.mock('../../utils/finanzas', () => ({
  resumirMovimientos: jest.fn()
}));

const axios = require('axios');
const Pago = require('../../models/pagoModel');
const Reserva = require('../../models/reservaModel');
const Ruta = require('../../models/rutaModel');
const BoletoEmailService = require('../../services/boletoEmailService');
const PagoService = require('../../services/pagoService');

const rutaConSalidaFutura = () => ({
  salidas: [{ fecha: '2099-12-10', horaSalida: '10:00', activo: true }]
});

describe('PagoService.crearOrden', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Ruta.findById.mockResolvedValue(rutaConSalidaFutura());
  });

  test('rechaza la orden cuando el checkout devuelve asientos distintos a los seleccionados', async () => {
    axios.mockResolvedValue({ data: {
      orderId: 'ORDER-123',
      rutaId: 'ruta-1',
      fecha: '2099-12-10',
      asientos: [40, 40]
    } });

    await expect(PagoService.crearOrden({
      user: { _id: 'user-123' },
      holdIds: ['hold-14'],
      seatNumbers: [14]
    })).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('asientos distintos')
    });

    expect(Pago.create).not.toHaveBeenCalled();
  });

  test('guarda los asientos seleccionados cuando coinciden con la respuesta del checkout', async () => {
    axios.mockResolvedValue({ data: {
      orderId: 'ORDER-123',
      rutaId: 'ruta-1',
      fecha: '2099-12-10',
      asientos: [18, 14],
      cobro: { moneda: 'USD', valor: '25.00' }
    } });
    Pago.create.mockResolvedValue({});

    const orden = await PagoService.crearOrden({
      user: { _id: 'user-123' },
      holdIds: ['hold-14', 'hold-18'],
      seatNumbers: [14, 18]
    });

    expect(Pago.create).toHaveBeenCalledWith(expect.objectContaining({ asientos: [14, 18] }));
    expect(orden.asientos).toEqual([14, 18]);
  });

  test('rechaza la orden cuando la salida de la ruta ya pasó', async () => {
    axios.mockResolvedValue({ data: {
      orderId: 'ORDER-123',
      rutaId: 'ruta-1',
      fecha: '2000-12-10',
      asientos: [14]
    } });

    await expect(PagoService.crearOrden({
      user: { _id: 'user-123' },
      holdIds: ['hold-14'],
      seatNumbers: [14]
    })).rejects.toMatchObject({ statusCode: 409 });

    expect(Pago.create).not.toHaveBeenCalled();
  });
});

describe('PagoService.aprobar', () => {
  const pagoPendiente = () => ({
    orderId: 'ORDER-123',
    user: 'user-123',
    estado: 'EN_REVISION',
    asientos: [14, 18],
    ruta: 'ruta-1',
    fecha: '2099-12-10',
    save: jest.fn()
  });

  beforeEach(() => {
    jest.clearAllMocks();
    BoletoEmailService.enviarBoletoPorCorreo.mockResolvedValue({ ok: true });
    Ruta.findById.mockResolvedValue(rutaConSalidaFutura());
  });

  test('no marca el pago como pagado si la API externa responde 404', async () => {
    const pago = pagoPendiente();
    Pago.findOne.mockResolvedValue(pago);
    axios.mockRejectedValue({ response: { status: 404, data: { error: 'Orden no encontrada' } } });

    await expect(PagoService.aprobar('ORDER-123')).rejects.toMatchObject({
      statusCode: 404,
      message: 'Orden no encontrada'
    });

    expect(pago.estado).toBe('EN_REVISION');
    expect(pago.save).not.toHaveBeenCalled();
    expect(Reserva.create).not.toHaveBeenCalled();
  });

  test('rechaza un orderId no escalar antes de consultar MongoDB', async () => {
    await expect(PagoService.aprobar({ $ne: null })).rejects.toMatchObject({
      statusCode: 400
    });

    expect(Pago.findOne).not.toHaveBeenCalled();
  });

  test('marca como pagado y entrega los asientos solo después de aprobar en la API externa', async () => {
    const pago = pagoPendiente();
    const reserva = { _id: 'reserva-123' };
    Pago.findOne.mockResolvedValue(pago);
    Reserva.create.mockResolvedValue(reserva);
    axios.mockResolvedValue({ data: { ok: true } });

    await PagoService.aprobar('ORDER-123');

    expect(Reserva.create).toHaveBeenCalledWith(expect.objectContaining({
      user: pago.user,
      seatNumbers: pago.asientos
    }));
    expect(pago.estado).toBe('PAGADO');
    expect(pago.reserva).toBe(reserva._id);
    expect(pago.save).toHaveBeenCalled();
    expect(BoletoEmailService.enviarBoletoPorCorreo).toHaveBeenCalledWith(reserva._id);
  });
});

describe('PagoService.capturarOrden', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    BoletoEmailService.enviarBoletoPorCorreo.mockResolvedValue({ ok: true });
    Ruta.findById.mockResolvedValue(rutaConSalidaFutura());
  });

  const pagoCreado = () => ({
    orderId: 'ORDER-123',
    user: 'user-123',
    estado: 'CREADA',
    asientos: [14, 18],
    ruta: 'ruta-1',
    fecha: '2099-12-10',
    save: jest.fn()
  });

  test('envía el boleto al confirmar el pago y solo devuelve el resultado del envío', async () => {
    const pago = pagoCreado();
    Pago.findOne.mockResolvedValue(pago);
    axios.mockResolvedValue({ data: {
      captureId: 'capture-123',
      payer: { email_address: 'privado@example.com' },
      cobro: { moneda: 'USD', valor: '25.00' }
    } });
    Reserva.create.mockResolvedValue({ _id: 'reserva-123' });
    BoletoEmailService.enviarBoletoPorCorreo.mockResolvedValue({
      ok: true,
      to: 'privado@example.com',
      payload: { email: 'privado@example.com' }
    });

    const result = await PagoService.capturarOrden({
      user: { _id: 'user-123' },
      orderId: 'ORDER-123'
    });

    expect(BoletoEmailService.enviarBoletoPorCorreo).toHaveBeenCalledWith('reserva-123');
    expect(result).toEqual({
      enRevision: false,
      asientos: [14, 18],
      cobro: { moneda: 'USD', valor: '25.00' },
      reservaId: 'reserva-123',
      boletoCorreo: { enviado: true }
    });
    expect(JSON.stringify(result)).not.toContain('privado@example.com');
    expect(pago.boletoEmailEnviado).toBe(true);
  });

  test('no captura un pago cuando su salida ya pasó', async () => {
    const pago = { ...pagoCreado(), fecha: '2000-12-10' };
    Pago.findOne.mockResolvedValue(pago);

    await expect(PagoService.capturarOrden({
      user: { _id: 'user-123' },
      orderId: 'ORDER-123'
    })).rejects.toMatchObject({ statusCode: 409 });

    expect(axios).not.toHaveBeenCalled();
  });

  test('mantiene la compra confirmada e informa el fallo de envío sin datos sensibles', async () => {
    const pago = pagoCreado();
    Pago.findOne.mockResolvedValue(pago);
    axios.mockResolvedValue({ data: {
      payer: { email_address: 'privado@example.com' },
      cobro: { moneda: 'USD', valor: '25.00' }
    } });
    Reserva.create.mockResolvedValue({ _id: 'reserva-123' });
    BoletoEmailService.enviarBoletoPorCorreo.mockResolvedValue({
      ok: false,
      to: 'privado@example.com',
      error: 'detalle interno del proveedor'
    });

    const result = await PagoService.capturarOrden({
      user: { _id: 'user-123' },
      orderId: 'ORDER-123'
    });

    expect(result.enRevision).toBe(false);
    expect(result.reservaId).toBe('reserva-123');
    expect(result.boletoCorreo).toEqual({ enviado: false });
    expect(JSON.stringify(result)).not.toContain('privado@example.com');
    expect(JSON.stringify(result)).not.toContain('detalle interno del proveedor');
    expect(pago.estado).toBe('PAGADO');
    expect(pago.boletoEmailEnviado).not.toBe(true);
  });

  test('no vuelve a enviar el boleto cuando ya consta como enviado', async () => {
    const pago = {
      ...pagoCreado(),
      reserva: 'reserva-123',
      boletoEmailEnviado: true
    };
    Pago.findOne.mockResolvedValue(pago);
    axios.mockResolvedValue({ data: { cobro: { moneda: 'USD', valor: '25.00' } } });

    const result = await PagoService.capturarOrden({
      user: { _id: 'user-123' },
      orderId: 'ORDER-123'
    });

    expect(Reserva.create).not.toHaveBeenCalled();
    expect(BoletoEmailService.enviarBoletoPorCorreo).not.toHaveBeenCalled();
    expect(result.boletoCorreo).toEqual({ enviado: true });
  });
});
