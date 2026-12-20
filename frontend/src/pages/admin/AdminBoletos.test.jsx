import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminBoletos from './AdminBoletos';
import { getBoletosAdmin, reenviarBoleto } from '../../services/boletos';
import { cancelReserva } from '../../services/reservas';
import { togglePasajero } from '../../services/agente';

vi.mock('../../services/boletos', () => ({
  getBoletosAdmin: vi.fn(),
  reenviarBoleto: vi.fn()
}));

vi.mock('../../services/reservas', () => ({
  cancelReserva: vi.fn()
}));

vi.mock('../../services/agente', () => ({
  togglePasajero: vi.fn()
}));

const boleto = {
  id: 'res-1',
  codigo: 'BOL-001',
  estado: 'ACTIVO',
  fecha: '2026-12-20',
  horaSalida: '10:00',
  asientos: [1, 2],
  pasajero: { nombre: 'Ana Pérez', documento: '0102030405', email: 'ana@example.com' },
  ruta: { id: 'ruta-1', from: 'Quito', to: 'Ambato' },
  total: 20,
  descuento: 10,
  abordaje: { verificadoEn: '2026-12-20T10:00:00Z', verificadoPor: 'Verificador' }
};

const respuesta = {
  data: [boleto],
  pagination: { page: 1, totalPages: 1, total: 1 },
  resumen: { boletos: 1, asientos: 2, activos: 1, abordados: 0, cancelados: 0, ingresos: 20 }
};

describe('AdminBoletos', () => {
  beforeEach(() => {
    getBoletosAdmin.mockResolvedValue(respuesta);
    togglePasajero.mockResolvedValue({});
    reenviarBoleto.mockResolvedValue({});
    cancelReserva.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('displays a ticket QR and supports boarding, email resend, and cancellation', async () => {
    render(<AdminBoletos />);
    expect(await screen.findByText('#BOL-001')).toBeTruthy();
    expect(screen.getByText('Ana Pérez')).toBeTruthy();
    expect(screen.getByText(/Verificador/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /QR/ }));
    expect(screen.getByRole('dialog', { name: 'Tu boleto' })).toBeTruthy();
    expect(screen.getByText('res-1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    fireEvent.click(screen.getByRole('button', { name: 'Abordó' }));
    await waitFor(() => expect(togglePasajero).toHaveBeenCalledWith('ruta-1', 'res-1', true));

    fireEvent.click(screen.getByRole('button', { name: 'Reenviar' }));
    await waitFor(() => expect(reenviarBoleto).toHaveBeenCalledWith('res-1'));

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar', exact: true }));
    expect(screen.getByRole('dialog', { name: '¿Cancelar este boleto?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar boleto' }));
    await waitFor(() => expect(cancelReserva).toHaveBeenCalledWith('res-1'));
    expect(await screen.findByText('Boleto cancelado')).toBeTruthy();
  });

  it('applies and clears filters, and changes pages', async () => {
    getBoletosAdmin.mockResolvedValue({
      ...respuesta,
      data: [],
      pagination: { page: 1, totalPages: 2, total: 11 }
    });
    render(<AdminBoletos />);
    await screen.findByText('Todavía no se ha vendido ningún boleto.');

    fireEvent.click(screen.getByRole('button', { name: 'Cancelados' }));
    await waitFor(() => expect(getBoletosAdmin).toHaveBeenLastCalledWith({
      q: '',
      estado: 'cancelado',
      fecha: '',
      page: 1,
      limit: 10
    }));
    expect(screen.getByText('Ningún boleto coincide con los filtros.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Fecha del viaje'), {
      target: { value: '2026-12-21' }
    });
    await waitFor(() => expect(getBoletosAdmin).toHaveBeenLastCalledWith({
      q: '',
      estado: 'cancelado',
      fecha: '2026-12-21',
      page: 1,
      limit: 10
    }));

    fireEvent.change(screen.getByLabelText('Buscar boletos'), { target: { value: ' Ana ' } });
    await waitFor(() => expect(getBoletosAdmin).toHaveBeenLastCalledWith({
      q: 'Ana',
      estado: 'cancelado',
      fecha: '2026-12-21',
      page: 1,
      limit: 10
    }), { timeout: 1500 });

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(getBoletosAdmin).toHaveBeenLastCalledWith({
      q: 'Ana',
      estado: 'cancelado',
      fecha: '2026-12-21',
      page: 2,
      limit: 10
    }));

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));
    await waitFor(() => expect(getBoletosAdmin).toHaveBeenLastCalledWith({
      q: '',
      estado: '',
      fecha: '',
      page: 1,
      limit: 10
    }));
    expect(screen.queryByRole('button', { name: 'Limpiar' })).toBeNull();
  });

  it('shows an action error and clears the processing state', async () => {
    togglePasajero.mockRejectedValueOnce(new Error('servicio no disponible'));
    render(<AdminBoletos />);
    await screen.findByText('#BOL-001');

    fireEvent.click(screen.getByRole('button', { name: 'Abordó' }));
    expect(await screen.findByText('servicio no disponible')).toBeTruthy();
    expect(screen.getByText('No se pudo completar la acción')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Abordó' }).disabled).toBe(false));
  });

  it('shows a service error while retaining the empty state', async () => {
    getBoletosAdmin.mockRejectedValueOnce(new Error('servicio no disponible'));
    render(<AdminBoletos />);

    expect(await screen.findByText('servicio no disponible')).toBeTruthy();
    expect(screen.getByText('Todavía no se ha vendido ningún boleto.')).toBeTruthy();
  });
});
