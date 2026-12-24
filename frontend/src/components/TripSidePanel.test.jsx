import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TripSidePanel from './TripSidePanel';
import { getRutaById } from '../services/rutas';

vi.mock('../services/rutas', () => ({
  getRutaById: vi.fn()
}));

vi.mock('./RouteMap', () => ({
  default: () => null
}));

vi.mock('./RoutePreview', () => ({
  formatearDuracion: (ruta) => ruta.duration || '—'
}));

const ruta = {
  from: 'Quito',
  to: 'Ambato',
  duration: '2,5',
  polyline: 'encoded-line',
  salidas: [{ fecha: '2026-12-20', horaSalida: '08:30' }],
  terminales: {
    salida: { nombre: 'Terminal Quitumbe', direccion: 'Av. Cóndor Ñan' },
    llegada: { nombre: 'Terminal Ambato' }
  }
};

const renderWithRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('TripSidePanel', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows the loading state and skips requests without a route id', () => {
    renderWithRouter(<TripSidePanel rutaId="" fecha="2026-12-20" />);

    expect(screen.getByText(/Cargando tu trayecto/)).toBeTruthy();
    expect(getRutaById).not.toHaveBeenCalled();
  });

  it('renders route terminals and the scheduled departure after loading', async () => {
    getRutaById.mockResolvedValueOnce(ruta);
    renderWithRouter(<TripSidePanel rutaId="ruta-1" fecha="2026-12-20" />);

    expect(await screen.findByRole('complementary', { name: 'Tu viaje' })).toBeTruthy();
    expect(screen.getByText('Terminal Quitumbe')).toBeTruthy();
    expect(screen.getByText('Terminal Ambato')).toBeTruthy();
    expect(screen.getByText('2,5')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Hoteles y lugares/ }).getAttribute('href')).toBe('/destino?ciudad=Ambato');
    expect(getRutaById).toHaveBeenCalledWith('ruta-1');
  });

  it('uses the supplied hour and tolerates routes without terminal or valid duration data', async () => {
    getRutaById.mockResolvedValueOnce({ from: 'Quito', to: 'Baños', duration: 'no disponible' });
    renderWithRouter(<TripSidePanel rutaId="ruta-2" fecha="fecha-inválida" hora="09:15" />);

    expect(await screen.findByRole('complementary', { name: 'Tu viaje' })).toBeTruthy();
    expect(screen.getByText('Quito')).toBeTruthy();
    expect(screen.getByText('Baños')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('shows the request error instead of a partial route', async () => {
    getRutaById.mockRejectedValueOnce(new Error('servicio no disponible'));
    renderWithRouter(<TripSidePanel rutaId="ruta-3" fecha="2026-12-20" />);

    expect(await screen.findByText('No se pudo cargar el trayecto: servicio no disponible')).toBeTruthy();
  });
});
