import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn() }
}));

import api from './api';
import {
  getGoogleConfig,
  login,
  loginConGoogle,
  logout,
  reenviarVerificacion,
  register,
  requestPasswordReset,
  resetPassword,
  validatePasswordResetToken
} from './auth';

describe('auth service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('sends login credentials with the cold-start timeout and returns response data', async () => {
    api.post.mockResolvedValueOnce({ data: { token: 'jwt', role: 'user' } });

    await expect(login({ cedula: '123', pasaporte: undefined, password: 'secret' }))
      .resolves.toEqual({ token: 'jwt', role: 'user' });
    expect(api.post).toHaveBeenCalledWith(
      '/auth/login',
      { cedula: '123', pasaporte: undefined, password: 'secret' },
      { timeout: 60000 }
    );
  });

  it.each([
    [{ response: { data: { error: 'invalid credentials' } }, message: 'fallback' }, 'invalid credentials'],
    [{ response: { data: { message: 'account locked' } }, message: 'fallback' }, 'account locked'],
    [new Error('offline'), 'offline']
  ])('uses the server or network error message for login', async (failure, message) => {
    api.post.mockRejectedValueOnce(failure);
    await expect(login({ password: 'secret' })).rejects.toThrow(message);
  });

  it('registers the supplied payload and forwards API data', async () => {
    const payload = { nombre: 'Ada', email: 'ada@example.com' };
    api.post.mockResolvedValueOnce({ data: { id: 'user-1' } });

    await expect(register(payload)).resolves.toEqual({ id: 'user-1' });
    expect(api.post).toHaveBeenCalledWith('/auth/register', payload);
  });

  it('converts registration and password-reset failures into user-facing errors', async () => {
    api.post.mockRejectedValueOnce({ response: { data: { error: 'registration denied' } } });
    await expect(register({ email: 'ada@example.com' })).rejects.toThrow('registration denied');

    api.post.mockRejectedValueOnce(new Error('reset service offline'));
    await expect(requestPasswordReset({ email: 'ada@example.com' })).rejects.toThrow('reset service offline');

    api.post.mockRejectedValueOnce({});
    await expect(requestPasswordReset('ada@example.com'))
      .rejects.toThrow('No se pudo solicitar la recuperación de contraseña');
  });

  it('accepts reset details or wraps a legacy email string', async () => {
    api.post.mockResolvedValue({ data: { message: 'If registered, an email was sent' } });

    await requestPasswordReset({ cedula: '123' });
    await requestPasswordReset('ada@example.com');

    expect(api.post).toHaveBeenNthCalledWith(1, '/auth/forgot-password', { cedula: '123' });
    expect(api.post).toHaveBeenNthCalledWith(2, '/auth/forgot-password', { email: 'ada@example.com' });
  });

  it('validates and consumes the one-time password reset token through the backend', async () => {
    api.get.mockResolvedValueOnce({ data: { valid: true } });
    await expect(validatePasswordResetToken('reset-token'))
      .resolves.toEqual({ valid: true });
    expect(api.get).toHaveBeenCalledWith('/auth/reset-password/reset-token');

    api.post.mockResolvedValueOnce({ data: { ok: true } });
    await expect(resetPassword('reset-token', 'new-password'))
      .resolves.toEqual({ ok: true });
    expect(api.post).toHaveBeenCalledWith(
      '/auth/reset-password/reset-token',
      { password: 'new-password' }
    );
  });

  it('surfaces server validation errors from the password reset endpoints', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Expired reset link' } } });
    await expect(validatePasswordResetToken('expired')).rejects.toThrow('Expired reset link');

    api.post.mockRejectedValueOnce({ response: { data: { message: 'Password is too weak' } } });
    await expect(resetPassword('valid', 'weak')).rejects.toThrow('Password is too weak');
  });

  it('returns Google configuration, stops retrying on server responses, and falls back after network retries', async () => {
    api.get.mockResolvedValueOnce({ data: { habilitado: true, clientId: 'client-id' } });
    await expect(getGoogleConfig()).resolves.toEqual({ habilitado: true, clientId: 'client-id' });
    expect(api.get).toHaveBeenCalledWith('/auth/google/config', { timeout: 60000 });

    api.get.mockRejectedValueOnce({ response: { status: 503 } });
    await expect(getGoogleConfig({ reintentos: 2 }))
      .resolves.toEqual({ habilitado: false, clientId: null });
    expect(api.get).toHaveBeenCalledTimes(2);

    api.get.mockRejectedValueOnce(new Error('timeout')).mockRejectedValueOnce(new Error('offline'));
    await expect(getGoogleConfig({ reintentos: 1 }))
      .resolves.toEqual({ habilitado: false, clientId: null, sinRespuesta: true });
    expect(api.get).toHaveBeenCalledTimes(4);
  });

  it('posts Google credentials and verification email, surfacing API error text', async () => {
    api.post.mockResolvedValueOnce({ data: { requiereRegistro: true } });
    await expect(loginConGoogle('id-token')).resolves.toEqual({ requiereRegistro: true });
    expect(api.post).toHaveBeenCalledWith('/auth/google', { credential: 'id-token' }, { timeout: 60000 });

    api.post.mockResolvedValueOnce({ data: { ok: true } });
    await expect(reenviarVerificacion('ada@example.com')).resolves.toEqual({ ok: true });
    expect(api.post).toHaveBeenLastCalledWith('/auth/resend-verification', { email: 'ada@example.com' });

    api.post.mockRejectedValueOnce({ response: { data: { message: 'Google rejected' } } });
    await expect(loginConGoogle('bad-token')).rejects.toThrow('Google rejected');
    api.post.mockRejectedValueOnce(new Error('mail unavailable'));
    await expect(reenviarVerificacion('ada@example.com')).rejects.toThrow('mail unavailable');
  });

  it('clears all locally stored session values on logout', () => {
    localStorage.setItem('token', 'token');
    localStorage.setItem('role', 'admin');
    localStorage.setItem('user', '{"id":"1"}');

    logout();

    expect(localStorage.length).toBe(0);
  });
});
