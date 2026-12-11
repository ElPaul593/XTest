jest.mock('pdfkit', () => jest.fn().mockImplementation(() => {
  const { EventEmitter } = require('events');
  const doc = new EventEmitter();
  const chain = {
    fontSize: jest.fn(() => chain),
    fillColor: jest.fn(() => chain),
    text: jest.fn(() => chain),
    moveDown: jest.fn(() => chain),
    image: jest.fn(() => chain)
  };

  Object.assign(doc, chain, {
    end: () => process.nextTick(() => {
      doc.emit('data', Buffer.from('pdf'));
      doc.emit('end');
    })
  });
  return doc;
}));
jest.mock('qrcode', () => ({
  toBuffer: jest.fn().mockResolvedValue(Buffer.from('qr'))
}));
jest.mock('../../repositories/reservaRepo', () => ({
  findById: jest.fn()
}));
jest.mock('../../services/mailerService', () => ({
  enviarCorreo: jest.fn()
}));

const ReservaRepo = require('../../repositories/reservaRepo');
const MailerService = require('../../services/mailerService');
const BoletoEmailService = require('../../services/boletoEmailService');

describe('BoletoEmailService.enviarBoletoPorCorreo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ReservaRepo.findById.mockResolvedValue({
      _id: 'reserva-123',
      user: { email: 'cliente@example.com' },
      ruta: { from: 'Quito', to: 'Cuenca' },
      seatNumbers: [12],
      fecha: '2026-12-01',
      status: 'reserved',
      pricing: { total: 25 }
    });
  });

  test('no considera enviado el boleto cuando solo se guardó localmente', async () => {
    MailerService.enviarCorreo.mockResolvedValue({
      ok: true,
      via: 'archivo-local'
    });

    await expect(BoletoEmailService.enviarBoletoPorCorreo('reserva-123'))
      .resolves.toEqual({ ok: false });

    expect(MailerService.enviarCorreo).toHaveBeenCalledWith(expect.objectContaining({
      to: 'cliente@example.com',
      attachments: [expect.objectContaining({ contentType: 'application/pdf' })]
    }));
  });

  test.each(['smtp', 'api-consumidora', 'brevo-api'])('acepta entrega real por %s', async (via) => {
    MailerService.enviarCorreo.mockResolvedValue({ ok: true, via });

    await expect(BoletoEmailService.enviarBoletoPorCorreo('reserva-123'))
      .resolves.toEqual({ ok: true });
  });
});
