// Mismo motivo que en `externalApis.js`: este módulo lee `process.env` al
// importarse y puede alcanzarse antes de que `app.js` cargue el `.env`.
require('dotenv').config();
const trimTrailingSlashes = require('../utils/trimTrailingSlashes');

/**
 * URLs públicas de la aplicación.
 *
 * Se resuelven desde variables de entorno porque el backend y el frontend se
 * despliegan por separado (Render / Vercel) y los enlaces que viajan por correo
 * tienen que apuntar al host real, no a localhost.
 */

// Host público del backend. Se usa para los enlaces de verificación.
const VERCEL_BACKEND_URL = trimTrailingSlashes(
  process.env.VERCEL_BACKEND_URL ||
  process.env.BACKEND_PUBLIC_URL ||
  process.env.PUBLIC_API_URL ||
  `http://localhost:${process.env.PORT || 5000}`
);

// Host público del frontend (SPA), usado por las páginas HTML de resultado.
const FRONTEND_URL = trimTrailingSlashes(
  process.env.FRONTEND_URL ||
  process.env.VERCEL_FRONTEND_URL ||
  'http://localhost:3000'
);

// Password-reset links must always open the deployed SPA, never a local URL.
const RESET_PASSWORD_FRONTEND_URL = 'https://culturaltrip.vercel.app/login';

/**
 * The SPA validates this token with the backend before showing the reset form;
 * the backend consumes the same one-time token when the new password is saved.
 */
function buildResetPasswordUrl(token) {
  return `${RESET_PASSWORD_FRONTEND_URL}?resetToken=${encodeURIComponent(token)}`;
}

/**
 * Enlace de verificación del correo. Apunta al backend por el mismo motivo que el
 * de reseteo: así el token se comprueba en el servidor y el usuario ve una página
 * con el resultado aunque el frontend esté caído.
 */
function buildVerifyEmailUrl(token) {
  return `${VERCEL_BACKEND_URL}/api/auth/verify-email/${token}`;
}

module.exports = {
  VERCEL_BACKEND_URL,
  FRONTEND_URL,
  RESET_PASSWORD_FRONTEND_URL,
  buildResetPasswordUrl,
  buildVerifyEmailUrl
};
