const MailerService = require('./mailerService');
const AppError = require('../utils/AppError');

exports.sendCode = async (email, code) => {
  const appName = process.env.APP_NAME || 'CulturalTrip';
  const subject = `${appName} · Código para recuperar tu cuenta`;
  const text = `Tu código de recuperación es ${code}. Expira en 10 minutos y solo puede utilizarse una vez.`;
  const html = `<p>Tu código de recuperación es:</p><p><strong>${code}</strong></p><p>Expira en 10 minutos y solo puede utilizarse una vez.</p>`;
  const result = await MailerService.enviarCorreo({
    to: email,
    subject,
    text,
    html,
    meta: { tipo: 'recuperacion-cuenta' }
  });

  if (!result?.ok) {
    throw new AppError('No se pudo enviar el código de recuperación. Inténtalo de nuevo más tarde.', 502);
  }

  return result;
};
