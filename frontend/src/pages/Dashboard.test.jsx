import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dashboard from './Dashboard';
import { getUserReservations } from '../services/reservas';
import { getRutas } from '../services/rutas';

vi.mock('../services/reservas', () => ({
  getUserReservations: vi.fn(),
  cancelReserva: vi.fn(),
  createMultiSeatReserva: vi.fn()
}));

vi.mock('../services/rutas', () => ({
  getRutas: vi.fn()
}));

vi.mock('../components/BusSeatSelector', () => ({
  default: ({ rutaId, fecha }) => (
    <div data-testid="seat-selector" data-ruta={rutaId} data-fecha={fecha} />
  )
}));

vi.mock('../components/BoletoQR', () => ({ default: () => null }));

vi.mock('../hooks/useFeedback', () => ({
  default: () => ({
    aviso: null,
    mostrarExito: vi.fn(),
    mostrarError: vi.fn(),
    cerrarAviso: vi.fn()
  })
}));

function renderDashboard() {
  return render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );
}

describe('Dashboard', () => {
  beforeEach(() => {
    localStorage.setItem('token', 'test-token');
    getUserReservations.mockResolvedValue({
      data: [{
        _id: 'reservation-1',
        status: 'reserved',
        seatNumber: 22,
        ruta: { from: 'Quito', to: 'Ambato', price: 6 },
        fecha: '2099-12-24',
        createdAt: '2026-12-20T12:00:00.000Z'
      }],
      pagination: { totalPages: 1 }
    });
    getRutas.mockResolvedValue([
      {
        _id: 'past-route',
        from: 'Quito',
        to: 'November',
        price: 6,
        salidas: [{ fecha: '2000-11-11', horaSalida: '08:00', activo: true }]
      },
      {
        _id: 'future-route',
        from: 'Quito',
        to: 'Ambato',
        price: 6,
        salidas: [
          { fecha: '2000-11-11', horaSalida: '08:00', activo: true },
          { fecha: '2099-12-24', horaSalida: '07:00', activo: true },
          { fecha: '2099-12-25', horaSalida: '09:00', activo: false }
        ]
      }
    ]);
  });

  afterEach(() => {
    cleanup();
    localStorage.removeItem('token');
    vi.clearAllMocks();
  });

  it('only offers routes with upcoming departures in quick reservation', async () => {
    renderDashboard();
    fireEvent.click(await screen.findByRole('button', { name: /Reserva rápida/i }));

    await waitFor(() => expect(screen.getByLabelText('Ruta').options.length).toBe(2));
    expect(screen.queryByRole('option', { name: /November/ })).toBeNull();

    fireEvent.change(screen.getByLabelText('Ruta'), { target: { value: 'future-route' } });
    const departures = screen.getByLabelText('Salida disponible');
    expect([...departures.options].map((option) => option.value)).toEqual(['', '2099-12-24']);

    fireEvent.click(screen.getByRole('button', { name: 'Ver asientos disponibles' }));
    const selector = await screen.findByTestId('seat-selector');
    expect(selector.getAttribute('data-fecha')).toBe('2099-12-24');
  });

  it('suggests matching future routes while typing in quick reservation', async () => {
    renderDashboard();
    fireEvent.click(await screen.findByRole('button', { name: /Reserva rápida/i }));

    fireEvent.change(await screen.findByLabelText('Buscar ruta por ciudad'), {
      target: { value: 'Amba' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Seleccionar ruta Quito a Ambato' }));

    expect(screen.getByLabelText('Ruta').value).toBe('future-route');
    expect(screen.getByLabelText('Salida disponible').value).toBe('2099-12-24');
  });

  it('requests reservations by travel date and restores the unfiltered view', async () => {
    renderDashboard();
    await screen.findByText('Asiento(s):');

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2099-12-01' } });
    await waitFor(() => {
      expect(getUserReservations).toHaveBeenLastCalledWith(1, 10, {
        fechaDesde: '2099-12-01',
        fechaHasta: ''
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas' }));
    await waitFor(() => {
      expect(getUserReservations).toHaveBeenLastCalledWith(1, 10, {
        fechaDesde: '',
        fechaHasta: ''
      });
    });
  });

  it('does not expose the unsafe seat-change action on existing reservations', async () => {
    renderDashboard();

    expect(await screen.findByText('Asiento(s):')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Cambiar Asiento/i })).toBeNull();
  });
});
