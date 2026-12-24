import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }
}));

import api from './api';
import {
  createRuta,
  deleteRuta,
  getCiudadesRutas,
  getRutaById,
  getRutas,
  getTerminales,
  terminalDeCiudad,
  updateRuta
} from './rutas';

describe('rutas service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns route lists and city catalogs from their endpoints', async () => {
    api.get.mockResolvedValueOnce({ data: [{ id: 'r1' }] });
    await expect(getRutas()).resolves.toEqual([{ id: 'r1' }]);
    expect(api.get).toHaveBeenCalledWith('/rutas');

    api.get.mockResolvedValueOnce({ data: ['Quito', 'Cuenca'] });
    await expect(getCiudadesRutas()).resolves.toEqual(['Quito', 'Cuenca']);
    expect(api.get).toHaveBeenCalledWith('/rutas/ciudades');

    api.get.mockResolvedValueOnce({ data: { id: 'r1' } });
    await expect(getRutaById('r1')).resolves.toEqual({ id: 'r1' });
    expect(api.get).toHaveBeenCalledWith('/rutas/r1');
  });

  it('creates, updates, and deletes routes with the requested payloads', async () => {
    const route = { origen: 'Quito', destino: 'Cuenca' };
    api.post.mockResolvedValueOnce({ data: { id: 'r1' } });
    await expect(createRuta(route)).resolves.toEqual({ id: 'r1' });
    expect(api.post).toHaveBeenCalledWith('/rutas', route);
    api.put.mockResolvedValueOnce({ data: { id: 'r1', ...route } });
    await expect(updateRuta('r1', route)).resolves.toEqual({ id: 'r1', ...route });
    expect(api.put).toHaveBeenCalledWith('/rutas/r1', route);
    api.delete.mockResolvedValueOnce({ data: { deleted: true } });
    await expect(deleteRuta('r1')).resolves.toEqual({ deleted: true });
    expect(api.delete).toHaveBeenCalledWith('/rutas/r1');
  });

  it('returns only array terminal catalogs and falls back on invalid or failed responses', async () => {
    api.get.mockResolvedValueOnce({ data: [{ ciudad: 'Quito' }] });
    await expect(getTerminales()).resolves.toEqual([{ ciudad: 'Quito' }]);
    api.get.mockResolvedValueOnce({ data: { ciudad: 'Quito' } });
    await expect(getTerminales()).resolves.toEqual([]);
    api.get.mockRejectedValueOnce(new Error('offline'));
    await expect(getTerminales()).resolves.toEqual([]);
    expect(api.get).toHaveBeenLastCalledWith('/rutas/terminales');
  });

  it('matches terminal cities without case or accent differences and provides a fallback stop', () => {
    const terminal = { ciudad: 'Quito', nombre: 'Terminal Norte' };
    expect(terminalDeCiudad([terminal], ' quíto ')).toBe(terminal);
    expect(terminalDeCiudad([], 'Loja')).toEqual({
      ciudad: 'Loja',
      nombre: 'Parada principal de Loja',
      direccion: 'Centro de Loja',
      catalogado: false
    });
    expect(terminalDeCiudad([], '')).toBeNull();
  });

  it('converts route request errors into their API messages and logs fetch failures', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.get.mockRejectedValueOnce({ response: { data: { error: 'route service failed' } } });
    await expect(getRutas()).rejects.toThrow('route service failed');
    expect(errorLog).toHaveBeenCalledWith('Error fetching rutas:', expect.any(Object));

    api.get.mockRejectedValueOnce(new Error('route missing'));
    await expect(getRutaById('missing')).rejects.toThrow('route missing');
    expect(errorLog).toHaveBeenLastCalledWith('Error fetching ruta missing:', expect.any(Error));
    api.get.mockRejectedValueOnce(new Error('city failure'));
    await expect(getCiudadesRutas()).rejects.toThrow('city failure');
    api.post.mockRejectedValueOnce({ response: { data: { message: 'invalid route' } } });
    await expect(createRuta({})).rejects.toThrow('invalid route');
    api.put.mockRejectedValueOnce(new Error('update failed'));
    await expect(updateRuta('r1', {})).rejects.toThrow('update failed');
    api.delete.mockRejectedValueOnce(new Error('delete failed'));
    await expect(deleteRuta('r1')).rejects.toThrow('delete failed');
    errorLog.mockRestore();
  });
});
