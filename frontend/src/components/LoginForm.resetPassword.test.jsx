import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  requestPasswordReset: vi.fn(),
  loginConGoogle: vi.fn(),
  reenviarVerificacion: vi.fn(),
  validatePasswordResetToken: vi.fn(),
  resetPassword: vi.fn()
}));
vi.mock('../services/session', () => ({
  setSession: vi.fn(),
  homePathForRole: vi.fn(() => '/')
}));
vi.mock('./GoogleSignInButton', () => ({ default: () => null }));
vi.mock('./Popup', () => ({
  default: () => null,
  AlertPopup: () => null
}));

import { resetPassword, validatePasswordResetToken } from '../services/auth';
import LoginForm from './LoginForm';

describe('LoginForm password reset link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validatePasswordResetToken.mockResolvedValue({ valid: true });
    resetPassword.mockResolvedValue({ ok: true });
  });

  it('validates the emailed token before allowing one-time password reset', async () => {
    render(
      <MemoryRouter initialEntries={['/login?resetToken=secure-token']}>
        <LoginForm />
      </MemoryRouter>
    );

    expect(await screen.findByLabelText('Nueva contraseña')).toBeTruthy();
    expect(validatePasswordResetToken).toHaveBeenCalledWith('secure-token');

    fireEvent.change(screen.getByLabelText('Nueva contraseña'), {
      target: { value: 'new-password' }
    });
    fireEvent.change(screen.getByLabelText('Confirma la nueva contraseña'), {
      target: { value: 'new-password' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    expect(await screen.findByText('Contraseña actualizada correctamente. Ya puedes iniciar sesión.')).toBeTruthy();
    expect(resetPassword).toHaveBeenCalledWith('secure-token', 'new-password');
  });
});
