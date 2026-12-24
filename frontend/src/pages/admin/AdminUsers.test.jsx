import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminUsers from './AdminUsers';
import { getUserCount, listUsers, updateUser } from '../../services/users';
import { getRutas } from '../../services/rutas';

vi.mock('../../services/users', () => ({
  cambiarEstadoUsuario: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  getUserCount: vi.fn(),
  listUsers: vi.fn(),
  updateUser: vi.fn()
}));

vi.mock('../../services/rutas', () => ({ getRutas: vi.fn() }));

describe('AdminUsers', () => {
  beforeEach(() => {
    listUsers.mockResolvedValue({
      data: [{
        _id: 'user-1',
        cedula: '0102030405',
        nombre: 'Ana',
        apellido: 'Paz',
        email: 'ana@example.com',
        telefono: '0912345678',
        provincia: 'Azuay',
        role: 'USER'
      }],
      pagination: { page: 1, totalPages: 1 }
    });
    getUserCount.mockResolvedValue({ total: 1 });
    getRutas.mockResolvedValue([]);
    updateUser.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('keeps province visible but does not allow editing or send it in row updates', async () => {
    render(<AdminUsers />);
    const row = (await screen.findByText('ana@example.com')).closest('tr');
    const provinceCell = within(row).getByText('Azuay').closest('td');

    fireEvent.click(within(row).getByRole('button', { name: 'Editar' }));

    expect(provinceCell.textContent).toBe('Azuay');
    expect(within(provinceCell).queryByRole('textbox')).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(updateUser).toHaveBeenCalledWith('user-1', expect.objectContaining({
      email: 'ana@example.com',
      nombre: 'Ana',
      apellido: 'Paz',
      telefono: '0912345678',
      role: 'USER'
    })));
    expect(updateUser.mock.calls[0][1]).not.toHaveProperty('provincia');
  });
});
