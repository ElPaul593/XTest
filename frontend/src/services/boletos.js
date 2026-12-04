import api from './api';

/**
 * Lista todos los boletos emitidos (Admin).
 * Endpoint: GET /api/boletos -> { data: [...] }
 */
export async function getBoletos() {
  try {
    const response = await api.get('/boletos');
    return response.data?.data || response.data || [];
  } catch (err) {
    throw new Error(err.response?.data?.message || err.response?.data?.error || err.message || 'Error al obtener boletos');
  }
}

/**
 * Emite un boleto a partir de una reserva (Admin).
 * El backend calcula el precio según la estrategia de pricing.
 * @param {{ reserva: string, seatNumber: number }} data
 */
export async function createBoleto(data) {
  try {
    const response = await api.post('/boletos', data);
    return response.data?.data || response.data;
  } catch (err) {
    throw new Error(err.response?.data?.message || err.response?.data?.error || err.message || 'Error al emitir el boleto');
  }
}

/**
 * Boletos vendidos para el panel de administración (cada boleto es una
 * reserva con su QR). Endpoint: GET /api/boletos/admin
 * -> { data, pagination, resumen }
 */
export async function getBoletosAdmin({ q, estado, fecha, rutaId, page = 1, limit = 12 } = {}) {
  try {
    const response = await api.get('/boletos/admin', {
      params: { q: q || undefined, estado: estado || undefined, fecha: fecha || undefined, rutaId: rutaId || undefined, page, limit },
      timeout: 30000
    });
    return response.data;
  } catch (err) {
    throw new Error(err.response?.data?.message || err.response?.data?.error || err.message || 'Error al obtener los boletos');
  }
}

/** Reenvía al pasajero el correo con su boleto (PDF + QR). */
export async function reenviarBoletoCorreo(reservaId) {
  try {
    const response = await api.post(`/boletos/${encodeURIComponent(reservaId)}/reenviar-correo`, {}, { timeout: 30000 });
    return response.data;
  } catch (err) {
    throw new Error(err.response?.data?.message || err.response?.data?.error || err.message || 'No se pudo reenviar el boleto');
  }
}

export const reenviarBoleto = reenviarBoletoCorreo;
