import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Profile from './Profile';
import { getCurrentUser } from '../services/users';

vi.mock('../services/users', () => ({
  deleteCurrentUser: vi.fn(),
  getCurrentUser: vi.fn(),
  updateCurrentUser: vi.fn(),
  verifyCurrentPassword: vi.fn()
}));

vi.mock('../services/auth', () => ({
  logout: vi.fn()
}));

const renderProfile = async (user) => {
  getCurrentUser.mockResolvedValueOnce(user);
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Profile />
    </MemoryRouter>
  );
  await screen.findByRole('heading', { name: 'Mi Perfil' });
};

describe('Profile', () => {
  beforeEach(() => {
    localStorage.setItem('token', 'test-token');
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('renders the cédula profile and accessible edit and password fields', async () => {
    await renderProfile({
      cedula: '0102030405',
      email: 'ana@example.com',
      nombre: 'Ana',
      apellido: 'Pérez',
      telefono: '0991234567',
      paisOrigen: 'Ecuador',
      createdAt: '2025-01-15T00:00:00.000Z',
      preferencias: ['Museo']
    });

    expect(screen.getByText('Cédula:')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Editar Perfil' }));

    expect(screen.getByLabelText('Cédula:').disabled).toBe(true);
    expect(screen.getByLabelText('Correo electrónico:').value).toBe('ana@example.com');
    expect(screen.getByText('Preferencias de destinos turísticos:')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Museo' }).checked).toBe(true);

    fireEvent.click(screen.getByRole('checkbox', { name: /¿Deseas cambiar tu contraseña/ }));
    expect(screen.getByLabelText('Contraseña actual:')).toBeTruthy();
    expect(screen.getByLabelText('Nueva Contraseña:')).toBeTruthy();
    expect(screen.getByLabelText('Repetir nueva contraseña:')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Nueva Contraseña:'), { target: { value: 'new-password' } });
    fireEvent.change(screen.getByLabelText('Repetir nueva contraseña:'), { target: { value: 'different' } });
    expect(screen.getByText('Las nuevas contraseñas no coinciden.')).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Playa' }));
    expect(screen.getByRole('checkbox', { name: 'Playa' }).checked).toBe(true);
  });

  it('renders the passport branch and restores profile data when editing is cancelled', async () => {
    await renderProfile({
      pasaporte: 'PA12345',
      email: 'luis@example.com',
      nombre: 'Luis',
      apellido: 'Díaz',
      telefono: '0981234567',
      preferencias: []
    });

    fireEvent.click(screen.getByRole('button', { name: 'Editar Perfil' }));
    expect(screen.getByLabelText('Pasaporte:').value).toBe('PA12345');
    fireEvent.change(screen.getByLabelText('Nombre:'), { target: { value: 'Cambio temporal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => {
      expect(screen.getByText('Luis')).toBeTruthy();
    });
  });
});
