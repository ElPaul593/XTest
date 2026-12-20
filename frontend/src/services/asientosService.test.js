import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() }
}));

import api from './api';
import {
  buildSeatMap,
  confirmReserva,
  createHold,
  deleteHold,
  getDisponibles,
  getHolds
} from './asientosService';

function tokenFor(payload) {
  return `header.${btoa(JSON.stringify(payload))}.signature`;
}

describe('asientos service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('fetches available seats with route/date filters and returns a safe failure shape', async () => {
    api.get.mockResolvedValueOnce({ data: { ok: true, disponibles: [1, 2] } });
    await expect(getDisponibles({ rutaId: 'r1', fecha: '2025-04-01' }))
      .resolves.toEqual({ ok: true, disponibles: [1, 2] });
    expect(api.get).toHaveBeenCalledWith('/asientos/disponibles', {
      params: { rutaId: 'r1', fecha: '2025-04-01' }, timeout: 15000
    });

    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.get.mockRejectedValueOnce({ response: { data: { error: 'seat service unavailable' } }, message: 'offline' });
    await expect(getDisponibles({ rutaId: 'r2', fecha: '2025-04-02' }))
      .resolves.toEqual({ ok: false, error: 'seat service unavailable' });
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('creates a hold using token identity, supports multiple seats, and includes optional company data', async () => {
    localStorage.setItem('token', tokenFor({ id: 'user-7' }));
    api.post.mockResolvedValueOnce({ data: { ok: true, holdId: 'h1' } });
    await expect(createHold({
      rutaId: 'r1', fecha: '2025-04-01', seatNumber: 4, seatNumbers: [4, 5], companyName: 'Acme'
    })).resolves.toEqual({ ok: true, holdId: 'h1' });
    expect(api.post).toHaveBeenCalledWith('/asientos/reservar', {
      rutaId: 'r1', fecha: '2025-04-01', asientos: [4, 5], userId: 'user-7', companyName: 'Acme'
    }, { timeout: 15000 });

    localStorage.setItem('token', 'malformed');
    api.post.mockResolvedValueOnce({ data: { ok: true } });
    await createHold({ rutaId: 'r2', fecha: '2025-04-02', seatNumber: 8, seatNumbers: [] });
    expect(api.post).toHaveBeenLastCalledWith('/asientos/reservar', {
      rutaId: 'r2', fecha: '2025-04-02', asientos: [8], userId: 'guest'
    }, { timeout: 15000 });
    localStorage.removeItem('token');
    api.post.mockResolvedValueOnce({ data: { ok: true } });
    await createHold({ rutaId: 'r3', fecha: '2025-04-03', seatNumber: 9 });
    expect(api.post.mock.calls[2][1].userId).toBe('guest');
  });

  it('returns structured hold errors including backend error codes', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.post.mockRejectedValueOnce({
      response: { data: { error: 'seat taken', details: { code: 'OCCUPIED' } } },
      message: 'request failed'
    });
    await expect(createHold({ rutaId: 'r1', fecha: '2025-04-01', seatNumber: 4 }))
      .resolves.toEqual({ ok: false, error: 'seat taken', code: 'OCCUPIED' });
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('filters hold requests only by supplied trip fields and returns an empty fallback on failure', async () => {
    api.get.mockResolvedValueOnce({ data: { holds: [{ asiento: 3 }] } });
    await expect(getHolds({ rutaId: 'r1', fecha: '2025-04-01' })).resolves.toEqual({ holds: [{ asiento: 3 }] });
    expect(api.get).toHaveBeenCalledWith('/asientos/holds', {
      params: { rutaId: 'r1', fecha: '2025-04-01' }, timeout: 15000
    });
    api.get.mockResolvedValueOnce({ data: [] });
    await getHolds();
    expect(api.get).toHaveBeenLastCalledWith('/asientos/holds', { params: {}, timeout: 15000 });

    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.get.mockRejectedValueOnce(new Error('offline'));
    await expect(getHolds()).resolves.toEqual({ ok: false, holds: [], error: 'offline' });
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('deletes hold batches, individual holds, or uses trip details as a fallback', async () => {
    api.delete.mockResolvedValue({ data: { ok: true } });
    await deleteHold({ holdIds: ['h1', 'h2'], holdId: 'ignored' });
    expect(api.delete).toHaveBeenNthCalledWith(1, '/asientos/holds', {
      data: { holdIds: ['h1', 'h2'] }, timeout: 15000
    });
    await deleteHold({ holdId: 'h3' });
    expect(api.delete).toHaveBeenNthCalledWith(2, '/asientos/holds', {
      data: { holdId: 'h3' }, timeout: 15000
    });
    await deleteHold({ rutaId: 'r1', fecha: '2025-04-01', asiento: 9 });
    expect(api.delete).toHaveBeenNthCalledWith(3, '/asientos/holds', {
      data: { rutaId: 'r1', fecha: '2025-04-01', asiento: 9 }, timeout: 15000
    });
    await expect(deleteHold({ rutaId: 'r1', fecha: '2025-04-01' }))
      .resolves.toEqual({ ok: false, error: 'Se requiere holdId o (rutaId, fecha, asiento)' });
    expect(api.delete).toHaveBeenCalledTimes(3);
  });

  it('returns a structured failure when deleting a hold fails', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.delete.mockRejectedValueOnce({ response: { data: { error: 'hold expired' } }, message: 'offline' });
    await expect(deleteHold({ holdId: 'h1' })).resolves.toEqual({ ok: false, error: 'hold expired' });
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('validates required reservation fields before calling the API and confirms complete details', async () => {
    await expect(confirmReserva({ rutaId: 'r1', asiento: 3 })).resolves.toEqual({
      ok: false, error: 'Campos requeridos faltantes: fecha, holdId'
    });
    expect(api.post).not.toHaveBeenCalled();
    api.post.mockResolvedValueOnce({ data: { ok: true, reservaId: 'res1' } });
    await expect(confirmReserva({ rutaId: 'r1', fecha: '2025-04-01', asiento: 3, holdId: 'h1' }))
      .resolves.toEqual({ ok: true, reservaId: 'res1' });
    expect(api.post).toHaveBeenCalledWith('/asientos/reservar-definitivo', {
      rutaId: 'r1', fecha: '2025-04-01', asiento: 3, holdId: 'h1'
    }, { timeout: 15000 });
  });

  it('returns a structured error when confirming a reservation fails', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.post.mockRejectedValueOnce(new Error('offline'));
    await expect(confirmReserva({ rutaId: 'r1', fecha: '2025-04-01', asiento: 3, holdId: 'h1' }))
      .resolves.toEqual({ ok: false, error: 'offline' });
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('combines availability and holds into seat statuses, preferring the current user hold', () => {
    const seats = buildSeatMap({
      available: { asientos: [{ numero: 1 }, 2] },
      holds: [
        { asiento: '3', userId: 'other' },
        { asiento: 3, userId: 'me' },
        { asiento: 4, clientId: 'other' }
      ],
      total: 5,
      myUserId: 'me'
    });
    expect(seats).toEqual([
      { number: 1, status: 'available', holdInfo: null },
      { number: 2, status: 'available', holdInfo: null },
      { number: 3, status: 'heldByMe', holdInfo: { asiento: 3, userId: 'me' } },
      { number: 4, status: 'heldByOther', holdInfo: { asiento: 4, clientId: 'other' } },
      { number: 5, status: 'reserved', holdInfo: null }
    ]);

    expect(buildSeatMap({ available: { first: 7, ignored: 'x' }, holds: [null, {}], total: 0 }))
      .toHaveLength(40);
    expect(buildSeatMap({ available: [], total: -1 })).toHaveLength(1);
    expect(buildSeatMap({ available: [], total: 2.9 })[1].number).toBe(2);
  });
});
