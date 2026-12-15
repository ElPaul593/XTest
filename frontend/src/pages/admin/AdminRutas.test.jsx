import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminRutas from './AdminRutas';
import { getCiudadesRutas, getRutas, getTerminales } from '../../services/rutas';

vi.mock('../../services/rutas', () => ({
  createRuta: vi.fn(),
  deleteRuta: vi.fn(),
  getCiudadesRutas: vi.fn(),
  getRutas: vi.fn(),
  getTerminales: vi.fn(),
  terminalDeCiudad: vi.fn(),
  updateRuta: vi.fn()
}));

describe('AdminRutas', () => {
  beforeEach(() => {
    getRutas.mockResolvedValue([]);
    getCiudadesRutas.mockResolvedValue([]);
    getTerminales.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows a clear error if route terminals cannot be loaded', async () => {
    getTerminales.mockRejectedValueOnce(new Error('service unavailable'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<AdminRutas />);

    expect(await screen.findByText('No se pudieron cargar las terminales.')).toBeTruthy();
    expect(screen.getByText('Salidas programadas')).toBeTruthy();
  });
});
