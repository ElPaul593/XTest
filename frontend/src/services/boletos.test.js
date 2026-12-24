import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn() }
}));

import api from './api';
import { createBoleto, getBoletos, getBoletosAdmin, reenviarBoleto, reenviarBoletoCorreo } from './boletos';

describe('boletos service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('normalizes boleto list envelopes and empty responses', async () => {
    api.get.mockResolvedValueOnce({ data: { data: [{ id: 'b1' }] } });
    await expect(getBoletos()).resolves.toEqual([{ id: 'b1' }]);
    api.get.mockResolvedValueOnce({ data: null });
    await expect(getBoletos()).resolves.toEqual([]);
    api.get.mockResolvedValueOnce({ data: [{ id: 'b2' }] });
    await expect(getBoletos()).resolves.toEqual([{ id: 'b2' }]);
    expect(api.get).toHaveBeenCalledWith('/boletos');
  });

  it('creates a boleto and unwraps a data envelope when present', async () => {
    const payload = { reserva: 'res-1', seatNumber: 8 };
    api.post.mockResolvedValueOnce({ data: { data: { id: 'ticket-1' } } });
    await expect(createBoleto(payload)).resolves.toEqual({ id: 'ticket-1' });
    expect(api.post).toHaveBeenCalledWith('/boletos', payload);

    api.post.mockResolvedValueOnce({ data: { id: 'ticket-2' } });
    await expect(createBoleto(payload)).resolves.toEqual({ id: 'ticket-2' });
  });

  it('passes only supplied filters plus pagination defaults to the admin endpoint', async () => {
    api.get.mockResolvedValueOnce({ data: { data: [], pagination: { page: 1 } } });
    const result = await getBoletosAdmin({ q: '', estado: 'PENDIENTE', fecha: null, rutaId: 'route-2' });

    expect(result).toEqual({ data: [], pagination: { page: 1 } });
    expect(api.get).toHaveBeenCalledWith('/boletos/admin', {
      params: { q: undefined, estado: 'PENDIENTE', fecha: undefined, rutaId: 'route-2', page: 1, limit: 12 },
      timeout: 30000
    });

    api.get.mockResolvedValueOnce({ data: { data: [], pagination: { page: 3 } } });
    await getBoletosAdmin({ q: 'Ada', page: 3, limit: 5 });
    expect(api.get).toHaveBeenLastCalledWith('/boletos/admin', {
      params: { q: 'Ada', estado: undefined, fecha: undefined, rutaId: undefined, page: 3, limit: 5 },
      timeout: 30000
    });
  });

  it('encodes the reservation identifier when resending and retains the alias', async () => {
    api.post.mockResolvedValueOnce({ data: { sent: true } });
    await expect(reenviarBoletoCorreo('a/b ?')).resolves.toEqual({ sent: true });
    expect(api.post).toHaveBeenCalledWith('/boletos/a%2Fb%20%3F/reenviar-correo', {}, { timeout: 30000 });
    expect(reenviarBoleto).toBe(reenviarBoletoCorreo);
  });

  it.each([
    ['get', () => getBoletos(), '/boletos'],
    ['post', () => createBoleto({}), '/boletos']
  ])('converts %s request errors into useful messages', async (method, invoke, endpoint) => {
    api[method].mockRejectedValueOnce({ response: { data: { message: 'service unavailable' } } });
    await expect(invoke()).rejects.toThrow('service unavailable');
    expect(api[method]).toHaveBeenCalledWith(endpoint, ...(method === 'post' ? [{}] : []));
  });

  it('uses the fallback error text when the server does not provide a message', async () => {
    api.get.mockRejectedValueOnce(new Error('socket closed'));
    await expect(getBoletosAdmin()).rejects.toThrow('socket closed');
    api.post.mockRejectedValueOnce(new Error('network down'));
    await expect(reenviarBoletoCorreo('r1')).rejects.toThrow('network down');
  });
});
