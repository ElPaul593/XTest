import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn()
  }
}));

import api from './api';
import {
  cambiarEstadoUsuario,
  createUser,
  deleteCurrentUser,
  deleteUser,
  getCurrentUser,
  getUserById,
  getUserCount,
  listUsers,
  restoreUser,
  updateCurrentUser,
  updateUser,
  verifyCurrentPassword
} from './users';

describe('users service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.history.replaceState({}, '', '/profile');
  });

  it('builds list filters into the URL and attaches the current token header', async () => {
    localStorage.setItem('token', 'token-1');
    api.get.mockResolvedValueOnce({ data: { data: [{ id: 'u1' }], pagination: { page: 2 } } });

    await expect(listUsers({
      page: 2, limit: 10, search: 'Ada Lovelace', estado: 'ACTIVO', role: 'VERIFICADOR,USER'
    })).resolves.toEqual({ data: [{ id: 'u1' }], pagination: { page: 2 } });
    expect(api.get).toHaveBeenCalledWith(
      '/users?page=2&limit=10&search=Ada+Lovelace&estado=ACTIVO&role=VERIFICADOR%2CUSER',
      { headers: { Authorization: 'Bearer token-1' } }
    );

    localStorage.removeItem('token');
    api.get.mockResolvedValueOnce({ data: [] });
    await listUsers();
    expect(api.get).toHaveBeenLastCalledWith('/users', { headers: {} });
  });

  it('returns count and detail payloads, and uses the expected HTTP methods for user changes', async () => {
    api.get.mockResolvedValue({ data: { count: 4 } });
    await expect(getUserCount()).resolves.toEqual({ count: 4 });
    expect(api.get).toHaveBeenCalledWith('/users/count');
    api.get.mockResolvedValueOnce({ data: { id: 'u1' } });
    await expect(getUserById('u1')).resolves.toEqual({ id: 'u1' });
    expect(api.get).toHaveBeenLastCalledWith('/users/u1', { headers: {} });

    const user = { nombre: 'Ada' };
    api.post.mockResolvedValueOnce({ data: { id: 'new' } });
    await expect(createUser(user)).resolves.toEqual({ id: 'new' });
    expect(api.post).toHaveBeenCalledWith('/users', user, { headers: {} });
    api.put.mockResolvedValueOnce({ data: { id: 'u1', nombre: 'Ada' } });
    await expect(updateUser('u1', user)).resolves.toEqual({ id: 'u1', nombre: 'Ada' });
    expect(api.put).toHaveBeenCalledWith('/users/u1', user, { headers: {} });
    api.delete.mockResolvedValueOnce({ data: { deleted: true } });
    await expect(deleteUser('u1')).resolves.toEqual({ deleted: true });
    expect(api.delete).toHaveBeenCalledWith('/users/u1', { headers: {} });
    api.post.mockResolvedValueOnce({ data: { restored: true } });
    await expect(restoreUser('u1')).resolves.toEqual({ restored: true });
    expect(api.post).toHaveBeenCalledWith('/users/u1/restore', {}, { headers: {} });
  });

  it('updates account state and profile, verifies passwords, and deletes the current account', async () => {
    api.patch.mockResolvedValueOnce({ data: { estado: 'BLOQUEADO' } });
    await expect(cambiarEstadoUsuario('u1', 'BLOQUEADO', 'review')).resolves.toEqual({ estado: 'BLOQUEADO' });
    expect(api.patch).toHaveBeenCalledWith('/users/u1/estado', { estado: 'BLOQUEADO', motivo: 'review' });

    const profile = { nombre: 'Ada' };
    api.put.mockResolvedValueOnce({ data: profile });
    await expect(updateCurrentUser(profile)).resolves.toEqual(profile);
    expect(api.put).toHaveBeenCalledWith('/users/me', profile, { headers: {} });
    api.post.mockResolvedValueOnce({ data: { valid: false } });
    await expect(verifyCurrentPassword('secret')).resolves.toBe(true);
    expect(api.post).toHaveBeenCalledWith('/users/me/verify-password', { password: 'secret' });
    api.delete.mockResolvedValueOnce({ data: { deleted: true } });
    await expect(deleteCurrentUser()).resolves.toEqual({ deleted: true });
    expect(api.delete).toHaveBeenCalledWith('/users/me');
  });

  it('clears invalid sessions without redirecting from login or register', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem('token', 'expired');
    localStorage.setItem('user', '{"id":"u1"}');
    window.history.replaceState({}, '', '/login');
    api.get.mockRejectedValueOnce({ response: { status: 401 } });

    await expect(getCurrentUser()).resolves.toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(window.location.pathname).toBe('/login');

    localStorage.setItem('token', 'expired');
    localStorage.setItem('user', '{}');
    window.history.replaceState({}, '', '/register');
    api.get.mockRejectedValueOnce({ response: { status: 403 } });
    await expect(getCurrentUser()).resolves.toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
    expect(window.location.pathname).toBe('/register');
    warning.mockRestore();
  });

  it('returns the current user and rejects non-authentication failures with server messages', async () => {
    api.get.mockResolvedValueOnce({ data: { id: 'u1' } });
    await expect(getCurrentUser()).resolves.toEqual({ id: 'u1' });
    expect(api.get).toHaveBeenCalledWith('/users/me', { headers: {} });
    api.get.mockRejectedValueOnce({ response: { status: 500, data: { message: 'profile unavailable' } } });
    await expect(getCurrentUser()).rejects.toThrow('profile unavailable');
  });

  it.each([
    ['list', () => listUsers(), 'get', '/users', 'Error al obtener usuarios'],
    ['count', () => getUserCount(), 'get', '/users/count', 'Error al obtener el total de usuarios'],
    ['create', () => createUser({}), 'post', '/users', 'Error al crear usuario'],
    ['update', () => updateUser('u1', {}), 'put', '/users/u1', 'Error al actualizar usuario'],
    ['delete', () => deleteUser('u1'), 'delete', '/users/u1', 'Error al eliminar usuario'],
    ['restore', () => restoreUser('u1'), 'post', '/users/u1/restore', 'Error al restaurar usuario'],
    ['detail', () => getUserById('u1'), 'get', '/users/u1', 'Error al obtener usuario'],
    ['state', () => cambiarEstadoUsuario('u1', 'ACTIVO'), 'patch', '/users/u1/estado', 'Error al cambiar el estado de la cuenta'],
    ['profile update', () => updateCurrentUser({}), 'put', '/users/me', 'Error al actualizar perfil'],
    ['password verification', () => verifyCurrentPassword('x'), 'post', '/users/me/verify-password', 'No se pudo verificar la contraseña actual'],
    ['account deletion', () => deleteCurrentUser(), 'delete', '/users/me', 'Error al dar de baja la cuenta']
  ])('reports a fallback error for failed %s requests', async (_label, invoke, method, path, fallback) => {
    api[method].mockRejectedValueOnce({});
    await expect(invoke()).rejects.toThrow(fallback);
    expect(api[method].mock.calls[0][0]).toBe(path);
  });

  it('prefers a string API error but falls back to the API message for object errors', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { error: 'specific error', message: 'generic error' } } });
    await expect(listUsers()).rejects.toThrow('specific error');
    api.post.mockRejectedValueOnce({ response: { data: { error: { code: 'BAD' }, message: 'readable message' } } });
    await expect(createUser({})).rejects.toThrow('readable message');
    api.delete.mockRejectedValueOnce(new Error('offline'));
    await expect(deleteCurrentUser()).rejects.toThrow('offline');
  });
});
