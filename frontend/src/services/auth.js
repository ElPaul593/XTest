import api from './api';

export async function login({ cedula, pasaporte, password }) {
  try {
    // 60 s: el backend en Render puede estar despertando (arranque en frío).
    const resp = await api.post('/auth/login', { cedula, pasaporte, password }, { timeout: 60000 });
    return resp.data;
  } catch (err) {
    
    const message = err?.response?.data?.error || err?.response?.data?.message || err.message || 'Error al conectar';
    throw new Error(message);
  }
}

export async function register(payload) {
  try {
    const resp = await api.post('/auth/register', payload);
    return resp.data;
  } catch (err) {
    const message = err?.response?.data?.error || err?.response?.data?.message || err.message || 'Error al conectar';
    throw new Error(message);
  }
}

/**
 * Solicita el enlace de recuperación de contraseña.
 *
 * El backend genera el token y delega el ENVÍO del correo en el servicio
 * centralizado de correo. El enlace abre el login desplegado con el token; esta
 * SPA lo valida y consume mediante los endpoints de recuperación del backend.
 *
 * Responde siempre con el mismo mensaje exista o no una cuenta con ese correo,
 * para que el endpoint no sirva como lista de usuarios registrados.
 */
export async function requestPasswordReset(datos) {
  try {
    // Acepta `{ email }`, `{ cedula }` o `{ pasaporte }`. Se admite también una
    // cadena suelta por compatibilidad con las llamadas antiguas, que pasaban
    // solo el correo.
    const cuerpo = typeof datos === 'string' ? { email: datos } : datos;
    const resp = await api.post('/auth/forgot-password', cuerpo);
    return resp.data;
  } catch (err) {
    const message =
      err?.response?.data?.error ||
      err?.response?.data?.message ||
      err.message ||
      'No se pudo solicitar la recuperación de contraseña';
    throw new Error(message);
  }
}

export async function validatePasswordResetToken(token) {
  try {
    const resp = await api.get(`/auth/reset-password/${encodeURIComponent(token)}`);
    return resp.data;
  } catch (err) {
    const message =
      err?.response?.data?.message ||
      err?.response?.data?.error ||
      err.message ||
      'El enlace de recuperación no es válido o ya caducó. Solicita uno nuevo.';
    throw new Error(message);
  }
}

export async function resetPassword(token, password) {
  try {
    const resp = await api.post(
      `/auth/reset-password/${encodeURIComponent(token)}`,
      { password }
    );
    return resp.data;
  } catch (err) {
    const message =
      err?.response?.data?.message ||
      err?.response?.data?.error ||
      err.message ||
      'No se pudo cambiar la contraseña.';
    throw new Error(message);
  }
}

/**
 * Estado del acceso con Google: si está habilitado y con qué client id.
 * Se pide al backend para no duplicar el client id en un `.env` del frontend
 * que podría desincronizarse.
 */
export async function getGoogleConfig({ reintentos = 0 } = {}) {
  // Tiempo de espera largo: el backend en Render puede tardar ~1 min en
  // despertar, y con los 8 s por defecto el botón de Google no aparecía en la
  // primera visita.
  for (let intento = 0; intento <= reintentos; intento += 1) {
    try {
      const resp = await api.get('/auth/google/config', { timeout: 60000 });
      return resp.data;
    } catch (err) {
      // Una respuesta del servidor (4xx/5xx) es definitiva; un fallo de red o
      // un timeout se reintenta.
      if (err?.response) return { habilitado: false, clientId: null };
    }
  }
  // Si el backend no responde, el acceso con cédula/pasaporte sigue disponible.
  return { habilitado: false, clientId: null, sinRespuesta: true };
}

/**
 * Inicia sesión con el id_token de Google.
 *
 * Dos respuestas posibles, ambas con 200:
 *   · `{ token, role }`                   → sesión iniciada.
 *   · `{ requiereRegistro: true, perfil }` → no hay cuenta con ese correo. El
 *     modelo exige cédula o pasaporte y Google no los da, así que hay que
 *     completar el registro en lugar de crear una cuenta inválida.
 */
export async function loginConGoogle(credential) {
  try {
    const resp = await api.post('/auth/google', { credential }, { timeout: 60000 });
    return resp.data;
  } catch (err) {
    const message =
      err?.response?.data?.message ||
      err?.response?.data?.error ||
      err.message ||
      'No se pudo iniciar sesión con Google';
    throw new Error(message);
  }
}

/**
 * Reenvía el correo de verificación de la dirección.
 *
 * Como `requestPasswordReset`, responde siempre lo mismo exista o no la cuenta,
 * para que el endpoint no sirva para averiguar qué correos están registrados.
 */
export async function reenviarVerificacion(email) {
  try {
    const resp = await api.post('/auth/resend-verification', { email });
    return resp.data;
  } catch (err) {
    const message =
      err?.response?.data?.error ||
      err?.response?.data?.message ||
      err.message ||
      'No se pudo reenviar el correo de verificación';
    throw new Error(message);
  }
}

export function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('role');
  localStorage.removeItem('user');
}
