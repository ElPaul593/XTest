import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn() }
}));

import api from './api';
import { getPasajeros, getRutasAsignadas, getViaje, togglePasajero, verificarBoleto } from './agente';

describe('agente service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('loads assigned routes and passengers from their route-specific endpoints', async () => {
    api.get.mockResolvedValueOnce({ data: { rutas: [{ id: 'r1' }], fallback: false } });
    await expect(getRutasAsignadas()).resolves.toEqual({ rutas: [{ id: 'r1' }], fallback: false });
    expect(api.get).toHaveBeenCalledWith('/agente/rutas');

    api.get.mockResolvedValueOnce({ data: { pasajeros: [{ id: 'p1' }] } });
    await expect(getPasajeros('r1')).resolves.toEqual({ pasajeros: [{ id: 'p1' }] });
    expect(api.get).toHaveBeenCalledWith('/agente/rutas/r1/pasajeros');
  });

  it('verifies a scanned code and toggles passenger boarding with POST bodies', async () => {
    api.post.mockResolvedValueOnce({ data: { estado: 'VALIDO' } });
    await expect(verificarBoleto('reservation-1')).resolves.toEqual({ estado: 'VALIDO' });
    expect(api.post).toHaveBeenCalledWith(
      '/agente/verificar', { codigo: 'reservation-1' }, { timeout: 30000 }
    );

    api.post.mockResolvedValueOnce({ data: { verificado: true } });
    await expect(togglePasajero('r1', 'res-1', true)).resolves.toEqual({ verificado: true });
    expect(api.post).toHaveBeenCalledWith(
      '/agente/rutas/r1/pasajeros/res-1/toggle', { verified: true }
    );
  });

  it('requests a trip with its date filter and leaves a missing date undefined', async () => {
    api.get.mockResolvedValueOnce({ data: { asientos: [] } });
    await expect(getViaje('r1', '2025-03-15')).resolves.toEqual({ asientos: [] });
    expect(api.get).toHaveBeenCalledWith('/agente/rutas/r1/viaje', {
      params: { fecha: '2025-03-15' }, timeout: 30000
    });

    api.get.mockResolvedValueOnce({ data: { asientos: [1] } });
    await getViaje('r2');
    expect(api.get).toHaveBeenLastCalledWith('/agente/rutas/r2/viaje', {
      params: { fecha: undefined }, timeout: 30000
    });
  });

  it.each([
    ['assigned routes', () => getRutasAsignadas(), 'get', '/agente/rutas'],
    ['passengers', () => getPasajeros('r1'), 'get', '/agente/rutas/r1/pasajeros'],
    ['verification', () => verificarBoleto('qr'), 'post', '/agente/verificar'],
    ['boarding toggle', () => togglePasajero('r1', 'res-1', false), 'post', '/agente/rutas/r1/pasajeros/res-1/toggle'],
    ['trip status', () => getViaje('r1'), 'get', '/agente/rutas/r1/viaje']
  ])('surfaces the API error for failed %s requests', async (_label, invoke, method, endpoint) => {
    api[method].mockRejectedValueOnce({ response: { data: { error: 'request denied' } } });
    await expect(invoke()).rejects.toThrow('request denied');
    expect(api[method].mock.calls[0][0]).toBe(endpoint);
  });

  it('uses the low-level error message when the server does not include one', async () => {
    api.post.mockRejectedValueOnce(new Error('offline'));
    await expect(verificarBoleto('qr')).rejects.toThrow('offline');
    api.get.mockRejectedValueOnce(new Error('offline'));
    await expect(getPasajeros('r1')).rejects.toThrow('offline');
  });
});
