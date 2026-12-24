import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LugaresTuristicos from './LugaresTuristicos';
import { getLugaresTuristicos } from '../services/lugaresTuristicos';

vi.mock('../services/lugaresTuristicos', () => ({
  getLugaresTuristicos: vi.fn()
}));

describe('LugaresTuristicos', () => {
  beforeEach(() => {
    getLugaresTuristicos.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('opens the place detail in an accessible dialog and closes it from the backdrop', async () => {
    getLugaresTuristicos.mockResolvedValueOnce([{
      _id: 'place-1',
      nombre: 'Museo de la Ciudad',
      ciudad: 'Quito',
      descripcion: 'Historia de Quito',
      tipo: 'Museo',
      precioEntrada: 5,
      imagen: ''
    }]);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <LugaresTuristicos />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Museo de la Ciudad/ }));
    const dialog = screen.getByRole('dialog', { name: 'Museo de la Ciudad' });
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('Historia de Quito');

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar detalle de Museo de la Ciudad' }));
    expect(screen.queryByRole('dialog', { name: 'Museo de la Ciudad' })).toBeNull();
  });

  it('shows a user-facing error when the catalog request fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getLugaresTuristicos.mockRejectedValueOnce(new Error('network failure'));

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <LugaresTuristicos />
      </MemoryRouter>
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No se pudieron cargar los lugares turísticos.');
  });
});
