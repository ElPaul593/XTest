jest.mock('axios', () => ({
  post: jest.fn()
}));

function cargarMailer({ brevoEnabled = 'true', nodeEnv = 'production' } = {}) {
  process.env.NODE_ENV = nodeEnv;
  process.env.BREVO_ENABLED = brevoEnabled;
  process.env.BREVO_API_KEY = 'test-api-key';
  process.env.BREVO_SENDER_EMAIL = 'tickets@example.test';
  process.env.BREVO_SENDER_NAME = 'Cultural Trip';
  process.env.MAIL_API_ENABLED = 'false';
  process.env.EMAIL_HOST = '';
  process.env.EMAIL_USER = '';
  process.env.EMAIL_PASS = '';
  jest.resetModules();
  return {
    axios: require('axios'),
    mailer: require('../../services/mailerService')
  };
}

describe('mailerService Brevo transport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('sends email content and PDF attachments through Brevo API', async () => {
    const { axios, mailer } = cargarMailer();
    axios.post.mockResolvedValue({ data: { messageId: '<message@example.test>' } });

    const result = await mailer.enviarCorreo({
      to: 'user@example.test',
      subject: 'Your ticket',
      html: '<p>Ticket</p>',
      text: 'Ticket',
      meta: { tipo: 'boleto' },
      attachments: [{
        filename: 'ticket.pdf',
        contentType: 'application/pdf',
        contentBase64: 'cGRm'
      }]
    });

    expect(axios.post).toHaveBeenCalledWith(
      'https://api.brevo.com/v3/smtp/email',
      expect.objectContaining({
        sender: { email: 'tickets@example.test', name: 'Cultural Trip' },
        to: [{ email: 'user@example.test' }],
        subject: 'Your ticket',
        htmlContent: '<p>Ticket</p>',
        textContent: 'Ticket',
        attachment: [{ name: 'ticket.pdf', content: 'cGRm' }]
      }),
      expect.objectContaining({
        headers: expect.objectContaining({ 'api-key': 'test-api-key' })
      })
    );
    expect(result).toEqual({
      ok: true,
      id: '<message@example.test>',
      via: 'brevo-api'
    });
  });

  test('does not expose the API key when Brevo rejects authentication', async () => {
    const { axios, mailer } = cargarMailer();
    axios.post.mockRejectedValue({ response: { status: 401 } });
    const originalError = console.error;
    console.error = jest.fn();

    try {
      const result = await mailer.enviarCorreo({
        to: 'user@example.test',
        subject: 'Password reset',
        html: '<p>Reset</p>'
      });

      expect(result.ok).toBe(false);
      expect(JSON.stringify(result)).not.toContain('test-api-key');
      expect(console.error.mock.calls.flat().join(' ')).not.toContain('test-api-key');
    } finally {
      console.error = originalError;
    }
  });

  test('does not call Brevo when its transport is disabled', async () => {
    const { axios, mailer } = cargarMailer({ brevoEnabled: 'false' });
    const originalError = console.error;
    console.error = jest.fn();

    try {
      const result = await mailer.enviarCorreo({
        to: 'user@example.test',
        subject: 'Password reset',
        html: '<p>Reset</p>'
      });

      expect(axios.post).not.toHaveBeenCalled();
      expect(result.ok).toBe(false);
    } finally {
      console.error = originalError;
    }
  });
});
