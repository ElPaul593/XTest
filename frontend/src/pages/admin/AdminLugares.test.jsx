import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminLugares from './AdminLugares';
import { getAllLugaresTuristicos } from '../../services/lugaresTuristicosAdmin';

vi.mock('../../services/lugaresTuristicosAdmin', () => ({
  createLugarTuristico: vi.fn(),
  deleteLugarTuristico: vi.fn(),
  getAllLugaresTuristicos: vi.fn(),
  updateLugarTuristico: vi.fn()
}));

const lugar = {
  _id: 'lugar-1',
  nombre: 'Museo de la Ciudad',
  ciudad: 'Quito',
  direccion: 'Centro Histórico',
  descripcion: 'Museo local',
  tipo: 'Museo',
  horario: '09:00-17:00',
  precioEntrada: 2,
  imagen: ''
};

describe('AdminLugares', () => {
  beforeEach(() => {
    getAllLugaresTuristicos.mockResolvedValue([lugar]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('associates every create-form label with its control', async () => {
    render(<AdminLugares />);

    await screen.findByText('Museo de la Ciudad');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar lugar' }));

    const dialog = screen.getByRole('dialog', { name: 'Agregar lugar turístico' });
    for (const label of [
      'Nombre',
      'Ciudad',
      'Tipo',
      'Precio de entrada',
      'Dirección',
      'Descripción',
      'Horario',
      'Imagen URL'
    ]) {
      expect(within(dialog).getByLabelText(label)).toBeTruthy();
    }
  });

  it('loads the selected place into the edit form', async () => {
    render(<AdminLugares />);

    await screen.findByText('Museo de la Ciudad');
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    const dialog = screen.getByRole('dialog', { name: 'Editar lugar turístico' });
    expect(within(dialog).getByLabelText('Nombre').value).toBe('Museo de la Ciudad');
    expect(within(dialog).getByLabelText('Ciudad').value).toBe('Quito');
    expect(within(dialog).getByLabelText('Dirección').value).toBe('Centro Histórico');
  });
});
