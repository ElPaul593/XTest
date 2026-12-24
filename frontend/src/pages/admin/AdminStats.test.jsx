import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminStats from './AdminStats';
import { getPanelStats } from '../../services/stats';

vi.mock('../../services/stats', () => ({
  getPanelStats: vi.fn()
}));

const stats = {
  general: {
    ingresos: 120,
    reservasActivas: 6,
    asientosVendidos: 8,
    pasajerosAbordados: 3,
    ticketPromedio: 20,
    precioPromedioAsiento: 15,
    tasaCancelacion: 5,
    reservasCanceladas: 1,
    totalReservas: 20,
    ahorroClientes: 4
  },
  porRuta: [
    { from: 'Quito', to: 'Ambato', asientos: 8, ingresos: 120, precio: 15 },
    { from: 'Quito', to: 'Cuenca', asientos: 0, ingresos: 0, precio: 12 }
  ],
  porDestino: [{ ciudad: 'Ambato', asientos: 8 }],
  porMes: [{ month: 12, year: 2026, ingresos: 120, reservas: 6 }],
  porDiaSemana: [{ dia: 2, asientos: 3 }],
  descuentos: [
    { porcentaje: 0.1, reservas: 2, ahorro: 4 },
    { porcentaje: 0, reservas: 4, ahorro: 0 }
  ],
  pagos: [
    { estado: 'PAGADO', cantidad: 5, total: 100 },
    { estado: 'EN_REVISION', cantidad: 1, total: 20 }
  ],
  catalogo: {
    porRango: [{ etiqueta: '$0–$25', rutas: 4 }],
    rutas: 10,
    precioPromedio: 15,
    rutasConVentas: 3,
    masBarata: { from: 'Quito', to: 'Ambato', precio: 10 },
    masCara: { from: 'Quito', to: 'Cuenca', precio: 30 }
  }
};

describe('AdminStats', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders dashboard metrics and switches route measurements', async () => {
    getPanelStats.mockResolvedValueOnce(stats);
    render(<AdminStats />);

    expect(await screen.findByText('Rutas más usadas')).toBeTruthy();
    expect(screen.getAllByText('Quito → Ambato').length).toBeGreaterThan(0);
    expect(screen.getByText('Destinos favoritos')).toBeTruthy();
    expect(screen.getByText('Más barata')).toBeTruthy();
    expect(screen.getByText('Rutas con ventas')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Ingresos' }));
    expect(screen.getByText('Rutas que más ingresos dejan')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Asientos' }));
    expect(screen.getByText('Rutas más usadas')).toBeTruthy();
  });

  it('reloads by date range and returns to the complete history', async () => {
    getPanelStats.mockResolvedValue(stats);
    render(<AdminStats />);
    await screen.findByText('Rutas más usadas');

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-12-31' } });
    await waitFor(() => expect(getPanelStats).toHaveBeenLastCalledWith({
      from: '2026-12-01',
      to: '2026-12-31'
    }));

    fireEvent.click(screen.getByRole('button', { name: 'Todo el historial' }));
    await waitFor(() => expect(getPanelStats).toHaveBeenLastCalledWith({
      from: undefined,
      to: undefined
    }));
    expect(screen.getByText('Todo el historial')).toBeTruthy();
  });

  it('shows a service error without rendering empty statistics', async () => {
    getPanelStats.mockRejectedValueOnce(new Error('estadísticas no disponibles'));
    render(<AdminStats />);

    expect(await screen.findByText('estadísticas no disponibles')).toBeTruthy();
    expect(screen.queryByText('Rutas más usadas')).toBeNull();
  });
});
