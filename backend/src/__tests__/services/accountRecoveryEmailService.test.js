const MailerService = require('../../services/mailerService');
const RecoveryEmailService = require('../../services/accountRecoveryEmailService');

describe('account recovery email service', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('sends recovery codes through the centralized mailer', async () => {
    const send = jest.spyOn(MailerService, 'enviarCorreo').mockResolvedValue({ ok: true, id: 'mail-1' });

    await expect(RecoveryEmailService.sendCode('user@example.com', '123456'))
      .resolves.toMatchObject({ ok: true });

    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      to: 'user@example.com',
      subject: expect.stringContaining('Código para recuperar tu cuenta'),
      text: expect.stringContaining('123456'),
      html: expect.stringContaining('123456'),
      meta: { tipo: 'recuperacion-cuenta' }
    }));
  });

  test('reports mailer failures as an operational error', async () => {
    jest.spyOn(MailerService, 'enviarCorreo').mockResolvedValue({ ok: false, error: 'no transport' });

    await expect(RecoveryEmailService.sendCode('user@example.com', '123456'))
      .rejects.toMatchObject({ statusCode: 502, isOperational: true });
  });
});
