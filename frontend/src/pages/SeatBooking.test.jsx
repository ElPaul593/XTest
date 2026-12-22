import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SeatBooking from './SeatBooking';
import { getCurrentUser } from '../services/users';
import { getRutas } from '../services/rutas';
import { capturarPago } from '../services/pagos';
import { reenviarBoletoCorreo } from '../services/boletos';

vi.mock('../services/users', () => ({
  getCurrentUser: vi.fn()
}));

vi.mock('../services/rutas', () => ({
  getRutas: vi.fn()
}));

vi.mock('../services/pagos', () => ({
  capturarPago: vi.fn()
}));

vi.mock('../services/boletos', () => ({
  reenviarBoletoCorreo: vi.fn()
}));

vi.mock('../components/BusSeatSelector', () => ({
  default: ({ rutaId, fecha, onClose }) => (
    <section aria-label="Selector de asientos">
      <span>{rutaId} · {fecha}</span>
      <button type="button" onClick={onClose}>Cerrar selector</button>
    </section>
  )
}));

vi.mock('../components/TripSidePanel', () => ({
  default: () => null
}));

vi.mock('../components/Popup', () => ({
  AlertPopup: ({ open, title, message, onClose }) => open ? (
    <div role="alertdialog" aria-label={title}>
      <p>{message}</p>
      <button type="button" onClick={onClose}>Cerrar aviso</button>
    </div>
  ) : null
}));

const rutas = [
  {
    _id: 'ruta-1',
    from: 'Quito',
    to: 'Ambato',
    price: 20,
    salidas: [
      { fecha: '2099-12-21', horaSalida: '10:00' },
      { fecha: '2099-12-22', horaSalida: '11:00' },
      { fecha: '2099-12-21', horaSalida: '12:00', activo: false }
    ]
  },
  { _id: 'ruta-sin-salida', from: 'Cuenca', to: 'Loja', price: 15, salidas: [] }
];

function LocationOutput() {
  const location = useLocation();
  return <output aria-label="Ubicación">{location.pathname}{location.search}</output>;
}

function renderBooking(initialEntry = '/seat-booking') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="*" element={<><SeatBooking /><LocationOutput /></>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('SeatBooking', () => {
  beforeEach(() => {
    localStorage.setItem('token', 'token-de-prueba');
    getCurrentUser.mockResolvedValue({ _id: 'user-1' });
    getRutas.mockResolvedValue(rutas);
    capturarPago.mockResolvedValue({
      enRevision: false,
      asientos: [1, 2],
      cobro: { valor: 40 },
      reservaId: 'res-1',
      boletoCorreo: { enviado: false }
    });
    reenviarBoletoCorreo.mockResolvedValue({ data: { ok: true } });
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('selects a valid route and date, opens seats, and can return to the booking form', async () => {
    renderBooking();
    await screen.findByRole('option', { name: /Quito.*Ambato/ });

    fireEvent.change(screen.getByLabelText('Ruta:'), { target: { value: 'ruta-1' } });
    fireEvent.change(screen.getByLabelText('Fecha de Viaje:'), { target: { value: '2099-12-21' } });
    fireEvent.click(screen.getByRole('button', { name: /Reservar Ahora/ }));
    expect(await screen.findByRole('region', { name: 'Selector de asientos' })).toBeTruthy();
    expect(screen.getByText('ruta-1 · 2099-12-21')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar selector' }));
    expect(await screen.findByLabelText('Ruta:')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Selector de asientos' })).toBeNull();
  });

  it('offers only routes with active future departures for the selected date', async () => {
    renderBooking();
    const routeSelect = await screen.findByLabelText('Ruta:');
    expect(screen.getByRole('option', { name: /Quito.*Ambato/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Cuenca.*Loja/ })).toBeNull();

    fireEvent.change(screen.getByLabelText('Fecha de Viaje:'), { target: { value: '2099-12-22' } });
    expect(screen.queryByRole('option', { name: /Quito.*Ambato/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Fecha de Viaje:'), { target: { value: '2099-12-23' } });
    expect(screen.queryByRole('option', { name: /Quito.*Ambato/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Reservar Ahora/ }).disabled).toBe(true);
    expect(routeSelect).toBeTruthy();
  });

  it('does not open seat selection for a past or unscheduled booking URL', async () => {
    renderBooking('/seat-booking?ruta=ruta-1&fecha=2000-12-21&hora=10%3A00');
    expect(await screen.findByText('No hay una salida activa y futura para esta ruta en la fecha seleccionada.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Selector de asientos' })).toBeNull();
    expect(screen.getByRole('button', { name: /Reservar Ahora/ }).disabled).toBe(true);
  });

  it('confirms an approved PayPal order and supports resending its ticket', async () => {
    renderBooking('/seat-booking?orden=ORDER-1&estado=aprobada');
    expect(await screen.findByText('¡Pago confirmado!')).toBeTruthy();
    expect(capturarPago).toHaveBeenCalledWith('ORDER-1');
    expect(screen.getByText(/Asientos 1, 2 · Total \$40/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Intentar envío del boleto' }));
    await waitFor(() => expect(reenviarBoletoCorreo).toHaveBeenCalledWith('res-1'));
    expect(await screen.findByRole('button', { name: 'Reenviar boleto por correo' })).toBeTruthy();
  });

  it('shows capture errors and a cancelled payment result', async () => {
    capturarPago.mockRejectedValueOnce(new Error('PayPal no responde'));
    renderBooking('/seat-booking?orden=ORDER-2&estado=aprobada');
    expect(await screen.findByText('No pudimos confirmar el pago')).toBeTruthy();
    expect(screen.getByText('PayPal no responde')).toBeTruthy();

    cleanup();
    renderBooking('/seat-booking?orden=ORDER-3&estado=cancelada');
    expect(await screen.findByText('Pago cancelado')).toBeTruthy();
    expect(screen.getByText('No se realizó ningún cobro.')).toBeTruthy();
  });

  it('displays the route loading error and redirects when authentication is missing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getRutas.mockRejectedValueOnce(new Error('catálogo no disponible'));
    renderBooking();
    expect(await screen.findByText('Error al cargar rutas: catálogo no disponible')).toBeTruthy();

    cleanup();
    localStorage.removeItem('token');
    renderBooking();
    await waitFor(() => expect(screen.getByLabelText('Ubicación').textContent).toBe('/login'));
  });
});
