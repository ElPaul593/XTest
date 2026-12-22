import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminVerificadores from './AdminVerificadores';
import { createUser, listUsers, updateUser } from '../../services/users';
import { getRutas } from '../../services/rutas';

vi.mock('../../services/users', () => ({
  createUser: vi.fn(),
  listUsers: vi.fn(),
  updateUser: vi.fn()
}));

vi.mock('../../services/rutas', () => ({
  getRutas: vi.fn()
}));

const rutas = [
  { _id: 'ruta-1', from: 'Quito', to: 'Ambato' },
  { _id: 'ruta-2', from: 'Cuenca', to: 'Loja' }
];

const completarCamposComunes = () => {
  fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'María' } });
  fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Vera' } });
  fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'maria@example.com' } });
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '09 1234-5678' } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave123' } });
};

describe('AdminVerificadores', () => {
  beforeEach(() => {
    listUsers.mockResolvedValue([]);
    getRutas.mockResolvedValue(rutas);
    createUser.mockResolvedValue({});
    updateUser.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('creates a verifier with a normalized Ecuadorian ID and selected routes', async () => {
    render(<AdminVerificadores />);
    await screen.findByText('Todavía no hay verificadores. Crea el primero arriba.');

    fireEvent.change(screen.getByLabelText('Cédula'), { target: { value: '01 0203 0405' } });
    completarCamposComunes();
    fireEvent.change(screen.getByPlaceholderText('Buscar ruta para asignar (p. ej. Quito)'), {
      target: { value: 'Quito' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Quito → Ambato' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crear verificador' }));

    await waitFor(() => expect(createUser).toHaveBeenCalledWith({
      nombre: 'María',
      apellido: 'Vera',
      email: 'maria@example.com',
      telefono: '0912345678',
      password: 'clave123',
      role: 'VERIFICADOR',
      assignedRutas: ['ruta-1'],
      cedula: '0102030405',
      paisOrigen: 'Ecuador'
    }));
    expect(await screen.findByText('Verificador creado')).toBeTruthy();
    expect(listUsers).toHaveBeenCalledWith({ role: 'VERIFICADOR,AGENTE', page: 1, limit: 50 });
  });

  it('creates a verifier with a passport and selected country', async () => {
    render(<AdminVerificadores />);
    await screen.findByText('Todavía no hay verificadores. Crea el primero arriba.');

    fireEvent.click(screen.getByRole('button', { name: 'Pasaporte' }));
    fireEvent.change(screen.getByLabelText('Pasaporte'), { target: { value: 'AB123456' } });
    fireEvent.change(screen.getByLabelText('País'), { target: { value: 'Chile' } });
    completarCamposComunes();
    fireEvent.click(screen.getByRole('button', { name: 'Crear verificador' }));

    await waitFor(() => expect(createUser).toHaveBeenCalledWith(expect.objectContaining({
      role: 'VERIFICADOR',
      pasaporte: 'AB123456',
      paisOrigen: 'Chile',
      telefono: '0912345678'
    })));
    expect(createUser.mock.calls[0][0]).not.toHaveProperty('cedula');
  });

  it('shows a user-facing error when verifier creation fails', async () => {
    createUser.mockRejectedValueOnce(new Error('correo duplicado'));
    render(<AdminVerificadores />);
    await screen.findByText('Todavía no hay verificadores. Crea el primero arriba.');

    fireEvent.change(screen.getByLabelText('Cédula'), { target: { value: '0102030405' } });
    completarCamposComunes();
    fireEvent.click(screen.getByRole('button', { name: 'Crear verificador' }));

    expect(await screen.findByText('No se pudo crear el verificador')).toBeTruthy();
    expect(screen.getByText('correo duplicado')).toBeTruthy();
  });

  it('explains that a registered identity cannot be reused without bypassing uniqueness', async () => {
    createUser.mockRejectedValueOnce(new Error('Ya existe una cuenta con esa cédula.'));
    render(<AdminVerificadores />);
    await screen.findByText('Todavía no hay verificadores. Crea el primero arriba.');

    fireEvent.change(screen.getByLabelText('Cédula'), { target: { value: '0102030405' } });
    completarCamposComunes();
    fireEvent.click(screen.getByRole('button', { name: 'Crear verificador' }));

    expect(await screen.findByText('Dato ya registrado')).toBeTruthy();
    expect(screen.getByText('Ya existe una cuenta con esa cédula.')).toBeTruthy();
    expect(createUser).toHaveBeenCalledTimes(1);
  });

  it('shows when a stale database index is blocking a new passport verifier', async () => {
    createUser.mockRejectedValueOnce(new Error(
      'La base de datos tiene desactualizado el índice de cédula y está bloqueando pasaportes nuevos.'
    ));
    render(<AdminVerificadores />);
    await screen.findByText('Todavía no hay verificadores. Crea el primero arriba.');

    fireEvent.click(screen.getByRole('button', { name: 'Pasaporte' }));
    fireEvent.change(screen.getByLabelText('Pasaporte'), { target: { value: 'AB123456' } });
    completarCamposComunes();
    fireEvent.click(screen.getByRole('button', { name: 'Crear verificador' }));

    expect(await screen.findByText('Índice de base de datos desactualizado')).toBeTruthy();
    expect(screen.getByText(/está bloqueando pasaportes nuevos/)).toBeTruthy();
  });

  it('discards route edits or saves the selected assignment', async () => {
    listUsers.mockResolvedValue([{
      _id: 'user-1',
      nombre: 'Luis',
      apellido: 'Paz',
      cedula: '0102030405',
      email: 'luis@example.com',
      role: 'verificador',
      assignedRutas: ['ruta-1']
    }]);
    render(<AdminVerificadores />);
    await screen.findByText('Luis Paz');
    const tarjeta = screen.getByText('Luis Paz').closest('article');
    const card = within(tarjeta);

    fireEvent.change(card.getByPlaceholderText('Buscar ruta para asignar (p. ej. Quito)'), {
      target: { value: 'Cuenca' }
    });
    fireEvent.click(card.getByRole('button', { name: 'Cuenca → Loja' }));
    fireEvent.click(card.getByRole('button', { name: 'Descartar' }));
    expect(card.queryByRole('button', { name: 'Guardar rutas' })).toBeNull();

    fireEvent.change(card.getByPlaceholderText('Buscar ruta para asignar (p. ej. Quito)'), {
      target: { value: 'Cuenca' }
    });
    fireEvent.click(card.getByRole('button', { name: 'Cuenca → Loja' }));
    fireEvent.click(card.getByRole('button', { name: 'Guardar rutas' }));

    await waitFor(() => expect(updateUser).toHaveBeenCalledWith('user-1', {
      role: 'VERIFICADOR',
      assignedRutas: ['ruta-1', 'ruta-2']
    }));
    expect(await screen.findByText('Rutas actualizadas')).toBeTruthy();
  });

  it('shows an error when saving route assignments fails', async () => {
    listUsers.mockResolvedValue([{
      _id: 'user-2',
      nombre: 'Eva',
      apellido: 'Luz',
      email: 'eva@example.com',
      role: 'VERIFICADOR',
      assignedRutas: []
    }]);
    updateUser.mockRejectedValueOnce(new Error('no se pudo guardar'));
    render(<AdminVerificadores />);
    await screen.findByText('Eva Luz');
    const tarjeta = screen.getByText('Eva Luz').closest('article');
    const card = within(tarjeta);

    fireEvent.change(card.getByPlaceholderText('Buscar ruta para asignar (p. ej. Quito)'), {
      target: { value: 'Cuenca' }
    });
    fireEvent.click(card.getByRole('button', { name: 'Cuenca → Loja' }));
    fireEvent.click(card.getByRole('button', { name: 'Guardar rutas' }));

    expect(await screen.findByText('No se pudieron guardar las rutas')).toBeTruthy();
    expect(screen.getByText('no se pudo guardar')).toBeTruthy();
  });

  it('reports an error when the verifier list cannot be loaded', async () => {
    listUsers.mockRejectedValueOnce(new Error('servicio no disponible'));
    render(<AdminVerificadores />);

    expect(await screen.findByText('No se pudieron cargar los verificadores')).toBeTruthy();
    expect(screen.getByText('servicio no disponible')).toBeTruthy();
  });
});
