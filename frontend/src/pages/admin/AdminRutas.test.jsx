import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminRutas from './AdminRutas';
import { createRuta, getCiudadesRutas, getRutas, getTerminales, updateRuta } from '../../services/rutas';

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
    getCiudadesRutas.mockResolvedValue(['Quito', 'Ambato']);
    getTerminales.mockResolvedValue([]);
    createRuta.mockResolvedValue({});
    updateRuta.mockResolvedValue({});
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

  it('locks route capacity at 40 and submits 40 when creating a route', async () => {
    render(<AdminRutas />);
    const seats = await screen.findByLabelText('Asientos');
    expect(seats.value).toBe('40');
    expect(seats.readOnly).toBe(true);
    expect(screen.queryByLabelText('Hora de salida')).toBeNull();

    fireEvent.change(screen.getByLabelText('Origen'), { target: { value: 'Quito' } });
    fireEvent.change(screen.getByLabelText('Destino'), { target: { value: 'Ambato' } });
    fireEvent.change(screen.getByLabelText('Precio (USD)'), { target: { value: '5.26' } });
    fireEvent.change(screen.getByLabelText('Duración (horas)'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear ruta' }));

    await waitFor(() => expect(createRuta).toHaveBeenCalledWith(expect.objectContaining({
      from: 'Quito',
      to: 'Ambato',
      seats: 40
    })));
    expect(createRuta.mock.calls[0][0]).not.toHaveProperty('horaSalida');
  });

  it('requires a date and time for each scheduled departure', async () => {
    render(<AdminRutas />);
    await screen.findByLabelText('Asientos');
    fireEvent.change(screen.getByLabelText('Origen'), { target: { value: 'Quito' } });
    fireEvent.change(screen.getByLabelText('Destino'), { target: { value: 'Ambato' } });
    fireEvent.change(screen.getByLabelText('Precio (USD)'), { target: { value: '5.26' } });
    fireEvent.change(screen.getByLabelText('Duración (horas)'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar salida' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crear ruta' }));

    expect(await screen.findByText('Salida incompleta')).toBeTruthy();
    expect(createRuta).not.toHaveBeenCalled();
  });

  it('preserves historical departures while locking them against edits', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const date = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    getRutas.mockResolvedValueOnce([{
      _id: 'ruta-1',
      from: 'Quito',
      to: 'Ambato',
      price: 5.26,
      duration: 2,
      horaSalida: '08:00',
      seats: 55,
      salidas: [{ fecha: date, horaSalida: '08:00', activo: false }]
    }]);

    render(<AdminRutas />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    const historicalDate = screen.getByLabelText('Fecha (histórica)');
    expect(historicalDate.disabled).toBe(true);
    expect(screen.getByLabelText('Hora').disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(updateRuta).toHaveBeenCalledWith('ruta-1', expect.objectContaining({
      seats: 40,
      salidas: [{ fecha: date, horaSalida: '08:00', activo: false }]
    })));
  });

  it('rejects a newly scheduled departure in the past', async () => {
    render(<AdminRutas />);
    await screen.findByLabelText('Asientos');
    fireEvent.change(screen.getByLabelText('Origen'), { target: { value: 'Quito' } });
    fireEvent.change(screen.getByLabelText('Destino'), { target: { value: 'Ambato' } });
    fireEvent.change(screen.getByLabelText('Precio (USD)'), { target: { value: '5.26' } });
    fireEvent.change(screen.getByLabelText('Duración (horas)'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar salida' }));

    const currentDay = new Date().getDate();
    fireEvent.click(screen.getByRole('button', { name: 'Fecha' }));
    fireEvent.click(await screen.findByRole('button', { name: String(currentDay), exact: true }));
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '00:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear ruta' }));

    expect(await screen.findByText('Fecha de salida no válida')).toBeTruthy();
    expect(createRuta).not.toHaveBeenCalled();
  });
});
