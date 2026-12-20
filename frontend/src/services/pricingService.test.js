import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('axios', () => ({
  default: {
    post: vi.fn()
  }
}));

import axios from 'axios';
import { getPricing } from './pricingService';

describe('getPricing', () => {
  beforeEach(() => {
    axios.post.mockReset();
  });

  it('returns a safe zero-price result for invalid quantities without calling the API', async () => {
    await expect(getPricing(0)).resolves.toMatchObject({
      ok: false,
      cantidad: 0,
      total: 0
    });
    await expect(getPricing(-1)).resolves.toMatchObject({
      ok: false,
      cantidad: 0,
      total: 0
    });
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('returns the external pricing response on success', async () => {
    axios.post.mockResolvedValueOnce({
      data: { cantidad: 2, total: 18 }
    });

    await expect(getPricing(2, 'route-id')).resolves.toEqual({
      ok: true,
      cantidad: 2,
      total: 18
    });
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/pricing/calcular-precio'),
      { cantidad: 2, rutaId: 'route-id' },
      { timeout: 30000 }
    );
  });

  it('returns a safe fallback when the pricing API fails', async () => {
    axios.post.mockRejectedValueOnce(new Error('request failed'));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(getPricing(1)).resolves.toEqual({
      ok: false,
      error: 'No se pudo obtener el precio vigente de la ruta'
    });
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('sanitizes unusual API error values before logging', async () => {
    axios.post.mockRejectedValueOnce({ message: 'request\u0000failed' });
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(getPricing(1)).resolves.toMatchObject({ ok: false });

    expect(errorLog).toHaveBeenCalledWith(
      '[PricingService] Error calculando precio:',
      'request failed'
    );
    errorLog.mockRestore();
  });
});
