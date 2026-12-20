import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BusEstado from './BusEstado';

const viajeBase = {
  ruta: { from: 'Quito', to: 'Ambato' },
  fecha: '2026-12-20',
  horaSalida: '10:00',
  estado: 'abordando',
  etiqueta: 'Abordando',
  minutosParaSalida: 65,
  esHoy: false,
  terminales: {
    salida: { nombre: 'Terminal Quitumbe' },
    llegada: { nombre: 'Terminal Ambato' }
  },
  salidas: [{ fecha: '2026-12-21', horaSalida: '11:00' }],
  resumen: { abordo: 1, vendidos: 3, faltan: 2, libres: 5, ocupacionPct: 38, capacidad: 8 },
  seatApi: 'sin_conexion',
  asientos: [
    { numero: 1, estado: 'abordo', pasajero: 'Ana' },
    { numero: 2, estado: 'pendiente', pasajero: 'Luis' },
    { numero: 3, estado: 'en_hold' },
    { numero: 4, estado: 'libre' },
    { numero: 5, estado: 'desconocido' }
  ],
  pasajeros: [
    { reservaId: 'res-1', nombre: 'Ana', cedula: '0102030405', asientos: [1], verificado: true },
    { reservaId: 'res-2', nombre: 'Luis', cedula: '', asientos: [2, 3], verificado: false },
    { reservaId: 'res-3', nombre: 'Inés', cedula: '0912345678', asientos: [5], verificado: false }
  ]
};

describe('BusEstado', () => {
  afterEach(cleanup);

  it('shows bus occupancy, seat states, and passenger filters/actions', () => {
    const onToggle = vi.fn();
    const onRefresh = vi.fn();
    const onFechaChange = vi.fn();
    render(
      <BusEstado
        viaje={viajeBase}
        onToggle={onToggle}
        onRefresh={onRefresh}
        onFechaChange={onFechaChange}
      />
    );

    expect(screen.getByRole('heading', { name: /Quito.*Ambato/ })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Pasajeros a bordo' }).getAttribute('aria-valuenow')).toBe('33');
    expect(screen.getByText(/API de asientos no respondió/)).toBeTruthy();
    expect(screen.getByTitle('Asiento 1 · A bordo · Ana')).toBeTruthy();
    expect(screen.getByTitle('Asiento 5 · Libre')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Faltan' }));
    expect(screen.queryByText('Ana')).toBeNull();
    expect(screen.getByText('Luis')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Buscar pasajero'), { target: { value: '5' } });
    expect(screen.getByText('Inés')).toBeTruthy();
    expect(screen.queryByText('Luis')).toBeNull();

    fireEvent.change(screen.getByLabelText('Cambiar de salida'), { target: { value: '2026-12-21' } });
    expect(onFechaChange).toHaveBeenCalledWith('2026-12-21');
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect(onRefresh).toHaveBeenCalledOnce();

    fireEvent.change(screen.getByLabelText('Buscar pasajero'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Abordó' })[0]);
    expect(onToggle).toHaveBeenCalledWith('res-2', true);
  });

  it('handles empty trips, zero occupancy, and read-only passenger status', () => {
    const viaje = {
      ...viajeBase,
      estado: 'estado-desconocido',
      minutosParaSalida: null,
      resumen: { ...viajeBase.resumen, abordo: 0, vendidos: 0, ocupacionPct: 0 },
      pasajeros: [],
      asientos: [],
      salidas: [],
      seatApi: 'conectada'
    };
    render(<BusEstado viaje={viaje} puedeMarcar={false} />);

    expect(screen.getByRole('progressbar', { name: 'Pasajeros a bordo' }).getAttribute('aria-valuenow')).toBe('0');
    expect(screen.getByText('Todavía no hay boletos vendidos para este viaje.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Actualizar' })).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Mapa de asientos' })).getByText('Frente')).toBeTruthy();
  });

  it('returns nothing when no trip is selected', () => {
    const { container } = render(<BusEstado viaje={null} />);
    expect(container.firstChild).toBeNull();
  });
});
