import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RegisterForm from './RegisterForm';
import { loginConGoogle, register } from '../services/auth';
import { homePathForRole, setSession } from '../services/session';

vi.mock('../services/auth', () => ({
  loginConGoogle: vi.fn(),
  register: vi.fn()
}));

vi.mock('../services/session', () => ({
  homePathForRole: vi.fn(),
  setSession: vi.fn()
}));

vi.mock('../services/cedula', () => ({
  validarCedula: vi.fn()
}));

vi.mock('./GoogleSignInButton', () => ({
  default: ({ onCredential, onError }) => (
    <div>
      <button type="button" onClick={() => onCredential('google-credential')}>Continuar con Google</button>
      <button type="button" onClick={() => onError('Google no disponible')}>Error de Google</button>
    </div>
  )
}));

function LocationOutput() {
  const location = useLocation();
  return <output aria-label="Ubicación">{location.pathname}</output>;
}

function renderRegister(initialEntry = '/register') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/register" element={<><RegisterForm /><LocationOutput /></>} />
        <Route path="/dashboard" element={<LocationOutput />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('RegisterForm', () => {
  beforeEach(() => {
    register.mockResolvedValue({});
    loginConGoogle.mockResolvedValue({ requiereRegistro: true, perfil: {} });
    homePathForRole.mockReturnValue('/dashboard');
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('registers a foreign user with country code and selected preferences', async () => {
    renderRegister();
    fireEvent.click(screen.getByRole('button', { name: 'Extranjeros' }));

    const phone = screen.getByLabelText('Teléfono');
    expect(phone.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Pasaporte'), { target: { value: 'AB123456' } });
    fireEvent.change(screen.getByLabelText('País de Origen'), { target: { value: 'Colombia' } });
    await waitFor(() => expect(screen.getByText('+57')).toBeTruthy());
    fireEvent.change(phone, { target: { value: '300 123-4567' } });
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'maria@example.com' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'María' } });
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Vera' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave123' } });
    fireEvent.click(screen.getByLabelText('Museo'));

    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    await waitFor(() => expect(register).toHaveBeenCalledWith({
      pasaporte: 'AB123456',
      nombre: 'María',
      apellido: 'Vera',
      email: 'maria@example.com',
      telefono: '573001234567',
      paisOrigen: 'Colombia',
      password: 'clave123',
      preferencias: ['Museo']
    }));
    expect(await screen.findByText(/Usuario registrado con éxito/)).toBeTruthy();
  });

  it('prefills a Google profile and completes login for an existing account', async () => {
    loginConGoogle.mockResolvedValueOnce({ token: 'token-google', role: 'USER' });
    renderRegister();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }));

    await waitFor(() => expect(setSession).toHaveBeenCalledWith({ token: 'token-google', role: 'USER' }));
    expect(homePathForRole).toHaveBeenCalledWith('USER');
    expect(screen.getByLabelText('Ubicación').textContent).toBe('/dashboard');
  });

  it('prefills verified Google details and reports Google errors', async () => {
    loginConGoogle.mockResolvedValueOnce({
      requiereRegistro: true,
      perfil: { nombre: 'Ana', apellido: 'Paz', email: 'ana@example.com' }
    });
    renderRegister();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }));

    expect(await screen.findByText(/Tu cuenta de Google se verificó correctamente/)).toBeTruthy();
    expect(screen.getByLabelText('Nombre').value).toBe('Ana');
    expect(screen.getByLabelText('Apellido').value).toBe('Paz');
    expect(screen.getByLabelText('Correo electrónico').value).toBe('ana@example.com');

    cleanup();
    renderRegister();
    fireEvent.click(screen.getByRole('button', { name: 'Error de Google' }));
    expect(await screen.findByText('Google no disponible')).toBeTruthy();
  });
});
