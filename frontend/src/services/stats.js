import api from './api';

/**
 * Estadísticas agregadas de reservas (Admin).
 * Endpoint: GET /api/stats/reservas -> { data: { general, porRuta, porMes, periodo } }
 */
/**
 * Estadísticas del panel visual (Admin → Estadísticas).
 * Endpoint: GET /api/stats/panel -> { data: { general, porRuta, porDestino, porMes, ... } }
 */
export async function getPanelStats({ from, to } = {}) {
  try {
    const response = await api.get('/stats/panel', { params: { from, to }, timeout: 30000 });
    return response.data?.data || response.data;
  } catch (err) {
    throw new Error(err.response?.data?.message || err.response?.data?.error || err.message || 'Error al obtener estadísticas');
  }
}

export async function getReservasStats({ from, to } = {}) {
  try {
    const params = new URLSearchParams();
    if (from) params.append('from', from);
    if (to) params.append('to', to);
    const qs = params.toString();
    const response = await api.get(`/stats/reservas${qs ? `?${qs}` : ''}`);
    return response.data?.data || response.data;
  } catch (err) {
    throw new Error(err.response?.data?.message || err.response?.data?.error || err.message || 'Error al obtener estadísticas');
  }
}
