import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LugaresTuristicos from './LugaresTuristicos';
import { getLugaresTuristicos } from '../services/lugaresTuristicos';

vi.mock('../services/lugaresTuristicos', () => ({
  getLugaresTuristicos: vi.fn()
}));

describe('LugaresTuristicos', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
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
