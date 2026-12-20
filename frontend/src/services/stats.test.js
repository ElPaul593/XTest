import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  default: { get: vi.fn() }
}));

import api from './api';
import { getPanelStats, getReservasStats } from './stats';

describe('stats service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends date filters and timeout to panel stats, unwrapping its data envelope', async () => {
    api.get.mockResolvedValueOnce({ data: { data: { general: { total: 9 } } } });
    await expect(getPanelStats({ from: '2025-01-01', to: '2025-01-31' }))
      .resolves.toEqual({ general: { total: 9 } });
    expect(api.get).toHaveBeenCalledWith('/stats/panel', {
      params: { from: '2025-01-01', to: '2025-01-31' },
      timeout: 30000
    });

    api.get.mockResolvedValueOnce({ data: { general: {} } });
    await expect(getPanelStats()).resolves.toEqual({ general: {} });
    expect(api.get).toHaveBeenLastCalledWith('/stats/panel', {
      params: { from: undefined, to: undefined }, timeout: 30000
    });
  });

  it('omits empty reservation date filters and preserves response payloads', async () => {
    api.get.mockResolvedValueOnce({ data: { data: { porRuta: [] } } });
    await expect(getReservasStats({ from: '2025-02-01' })).resolves.toEqual({ porRuta: [] });
    expect(api.get).toHaveBeenCalledWith('/stats/reservas?from=2025-02-01');

    api.get.mockResolvedValueOnce({ data: { total: 2 } });
    await expect(getReservasStats({ from: '', to: undefined })).resolves.toEqual({ total: 2 });
    expect(api.get).toHaveBeenLastCalledWith('/stats/reservas');
  });

  it.each([
    ['panel', () => getPanelStats(), '/stats/panel'],
    ['reservas', () => getReservasStats(), '/stats/reservas']
  ])('converts %s request errors to an Error with the server message', async (_name, invoke, endpoint) => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'stats unavailable' } } });
    await expect(invoke()).rejects.toThrow('stats unavailable');
    expect(api.get.mock.calls[0][0]).toBe(endpoint);
  });

  it('uses the network error message when no server error is available', async () => {
    api.get.mockRejectedValueOnce(new Error('offline'));
    await expect(getPanelStats()).rejects.toThrow('offline');
    api.get.mockRejectedValueOnce(new Error('offline'));
    await expect(getReservasStats()).rejects.toThrow('offline');
  });
});
