import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSession,
  getRole,
  homePathForRole,
  isAdmin,
  isAuthenticated,
  setSession
} from './session';

function createToken(payload) {
  const encoded = btoa(JSON.stringify(payload))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `header.${encoded}.signature`;
}

describe('session storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('stores the token but derives an allow-listed role from its claims', () => {
    const token = createToken({ role: 'ADMIN' });

    setSession({ token, role: 'ADMIN' });

    expect(localStorage.getItem('token')).toBe(token);
    expect(localStorage.getItem('role')).toBeNull();
    expect(getRole()).toBe('admin');
    expect(isAuthenticated()).toBe(true);
    expect(isAdmin()).toBe(true);
  });

  it('rejects malformed tokens and roles without partially writing a session', () => {
    expect(() => setSession({ token: 'not-a-jwt', role: 'admin' })).toThrow(TypeError);
    expect(() => setSession({ token: createToken({ role: 'admin' }), role: 'owner' })).toThrow(TypeError);
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('ignores malformed and unsupported role claims', () => {
    setSession({ token: createToken({ role: 'owner' }) });
    expect(getRole()).toBeNull();

    localStorage.setItem('token', createToken({}));
    expect(getRole()).toBeNull();

    localStorage.setItem('token', 'header.invalid.signature');
    expect(getRole()).toBeNull();
  });

  it('routes each supported role and clears the session', () => {
    expect(homePathForRole('admin')).toBe('/admin');
    expect(homePathForRole('agente')).toBe('/agente');
    expect(homePathForRole('verificador')).toBe('/agente');
    expect(homePathForRole('user')).toBe('/dashboard');

    localStorage.setItem('token', 'token');
    localStorage.setItem('role', 'admin');
    localStorage.setItem('user', '{}');
    clearSession();

    expect(localStorage.length).toBe(0);
    expect(isAuthenticated()).toBe(false);
  });
});
