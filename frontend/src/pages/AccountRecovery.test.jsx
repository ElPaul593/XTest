import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/api', () => ({
  default: { post: vi.fn() }
}));

import api from '../services/api';
import AccountRecovery from './AccountRecovery';

describe('AccountRecovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the server error when the recovery request fails', async () => {
    api.post.mockRejectedValueOnce({
      response: { data: { message: 'No se pudo enviar el código de recuperación.' } }
    });

    render(
      <MemoryRouter>
        <AccountRecovery />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Tipo de documento'), {
      target: { value: 'pasaporte' }
    });
    fireEvent.change(screen.getByLabelText('Número de pasaporte'), {
      target: { value: 'AB123456' }
    });
    fireEvent.change(screen.getByLabelText('Correo registrado'), {
      target: { value: 'user@example.com' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar código' }));

    expect(await screen.findByText('No se pudo enviar el código de recuperación.')).toBeTruthy();
    expect(screen.queryByText('No se pudo procesar la solicitud.')).toBeNull();
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(
      '/auth/recovery/request',
      { email: 'user@example.com', purpose: 'account', pasaporte: 'AB123456' }
    ));
  });
});
