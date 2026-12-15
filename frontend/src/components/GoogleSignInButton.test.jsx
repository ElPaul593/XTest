import React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GoogleSignInButton from './GoogleSignInButton';
import { getGoogleConfig } from '../services/auth';

vi.mock('../services/auth', () => ({
  getGoogleConfig: vi.fn()
}));

describe('GoogleSignInButton', () => {
  beforeEach(() => {
    localStorage.clear();
    getGoogleConfig.mockReset();
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn(),
          renderButton: vi.fn()
        }
      }
    };
  });

  afterEach(() => {
    cleanup();
    delete window.google;
  });

  it('reports an error when the backend configuration request fails', async () => {
    getGoogleConfig.mockRejectedValueOnce(new Error('network failure'));
    const onError = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<GoogleSignInButton onCredential={vi.fn()} onError={onError} />);

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith('No se pudo verificar la configuración de Google.');
    });
    expect(document.querySelector('.google-signin .error')).toBeTruthy();
  });

  it('disables the button when the backend is unavailable and no cached id exists', async () => {
    getGoogleConfig.mockResolvedValueOnce({ sinRespuesta: true });

    const { container } = render(<GoogleSignInButton onCredential={vi.fn()} />);

    await waitFor(() => {
      expect(container.firstChild).toBeNull();
    });
  });

  it('disables the button when Google sign-in is not configured', async () => {
    getGoogleConfig.mockResolvedValueOnce({ habilitado: false, clientId: null });

    const { container } = render(<GoogleSignInButton onCredential={vi.fn()} />);

    await waitFor(() => {
      expect(container.firstChild).toBeNull();
    });
  });

  it('initializes GIS from the backend config without persisting the client id', async () => {
    getGoogleConfig.mockResolvedValue({
      habilitado: true,
      clientId: 'public-client-id'
    });
    const onCredential = vi.fn();

    render(<GoogleSignInButton onCredential={onCredential} />);

    await waitFor(() => {
      expect(window.google.accounts.id.renderButton).toHaveBeenCalledOnce();
    });

    expect(window.google.accounts.id.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ client_id: 'public-client-id' })
    );
    expect(localStorage.getItem('googleClientId')).toBeNull();

    const { callback } = window.google.accounts.id.initialize.mock.calls[0][0];
    callback({ credential: 'google-id-token' });
    expect(onCredential).toHaveBeenCalledWith('google-id-token');
  });
});
