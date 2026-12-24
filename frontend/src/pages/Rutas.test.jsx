import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Rutas from './Rutas';
import { getCurrentUser } from '../services/users';
import { getRutaById, getRutas } from '../services/rutas';

vi.mock('../services/users', () => ({
  getCurrentUser: vi.fn()
}));

vi.mock('../services/rutas', () => ({
  getRutaById: vi.fn(),
  getRutas: vi.fn()
}));

vi.mock('../components/TripPlanner', () => ({
  default: ({ children, onSelect }) => (
    <div>
      <button type="button" onClick={() => onSelect('origen', 'Pichincha')}>Elegir Pichincha</button>
      <button type="button" onClick={() => onSelect('destino', 'Tungurahua')}>Elegir Tungurahua</button>
      {children}
    </div>
  )
}));

vi.mock('../components/RoutePreview', () => ({
  default: ({ ruta, onElegir, onCerrar }) => (
    <aside aria-label={`Trayecto ${ruta.origen} a ${ruta.destino}`}>
      <button type="button" onClick={onElegir}>Elegir asientos del panel</button>
      {onCerrar && <button type="button" onClick={onCerrar}>Cerrar trayecto</button>}
    </aside>
  )
}));

const rutas = [
  {
    _id: 'ruta-1',
    from: 'Quito',
    to: 'Ambato',
    price: 20,
    duration: '3 horas',
    seats: 30,
    horaSalida: '09:00',
    salidas: [
      { fecha: '2026-12-21', horaSalida: '10:00' },
      { fecha: '2026-12-22', horaSalida: '11:00' },
      { fecha: '2026-12-19', horaSalida: '08:00' },
      { fecha: '2026-12-23', horaSalida: '12:00', activo: false },
      { fecha: '2026-12-24', horaSalida: '12:00', activo: false }
    ],
    terminales: { salida: { nombre: 'Terminal Quitumbe' } }
  },
  {
    _id: 'ruta-2',
    from: 'Cuenca',
    to: 'Loja',
    price: 15,
    duration: '2 horas',
    seats: 20,
    salidas: [
      { fecha: '2026-12-21', horaSalida: '08:00' },
      { fecha: '2026-12-24', horaSalida: '09:00' }
    ]
  }
];

function LocationOutput() {
  const location = useLocation();
  return <output aria-label="Ubicación">{location.pathname}{location.search}</output>;
}

function renderRutas(initialEntry = '/boletos?destino=Ambato') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="*" element={<><Rutas /><LocationOutput /></>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Rutas', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));
    localStorage.setItem('token', 'token-de-prueba');
    getCurrentUser.mockResolvedValue({ cedula: '1700000000' });
    getRutas.mockResolvedValue(rutas);
    getRutaById.mockResolvedValue(rutas[0]);
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('filters routes by city, loads the selected route, and opens seat booking', async () => {
    renderRutas();
    fireEvent.change(await screen.findByLabelText('Fecha'), { target: { value: '2026-12-21' } });
    expect(await screen.findByText('Rutas hacia Ambato (1)')).toBeTruthy();
    expect(screen.getByText('¡Bienvenido ciudadano de la provincia de Pichincha!')).toBeTruthy();
    expect(screen.getByText('Sale de Terminal Quitumbe')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Ver en mapa' }));
    expect(await screen.findByRole('complementary', { name: 'Trayecto Quito a Ambato' })).toBeTruthy();
    expect(getRutaById).toHaveBeenCalledWith('ruta-1');

    fireEvent.click(screen.getByRole('button', { name: 'Elegir asientos del panel' }));
    await waitFor(() => expect(screen.getByLabelText('Ubicación').textContent).toBe(
      '/seat-booking?ruta=ruta-1&fecha=2026-12-21&hora=10%3A00'
    ));
  });

  it('switches search mode, filters with province selectors, and clears the selection', async () => {
    renderRutas('/boletos');
    fireEvent.change(await screen.findByLabelText('Fecha'), { target: { value: '2026-12-21' } });
    await screen.findByText(/Todas las rutas/);

    fireEvent.click(screen.getByRole('button', { name: 'Elegir Pichincha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Elegir Tungurahua' }));
    expect(await screen.findByText('Rutas desde Pichincha hacia Tungurahua (1)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Búsqueda rápida' }));
    expect(screen.getByText(/Todas las rutas/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: 'Quito' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: 'Ambato' } });
    expect(await screen.findByText('Rutas desde Quito hacia Ambato (1)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(await screen.findByText('Todas las rutas (2)')).toBeTruthy();
  });

  it('filters purchasable routes by active future departures on the selected date', async () => {
    renderRutas('/boletos');
    const dateInput = await screen.findByLabelText('Fecha');

    expect(await screen.findByText('Todas las rutas (2)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Todas las fechas' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.change(dateInput, { target: { value: '2026-12-24' } });

    expect(await screen.findByText('Todas las rutas (1)')).toBeTruthy();
    expect(screen.getByText('Cuenca → Loja')).toBeTruthy();
    expect(screen.queryByText('Quito → Ambato')).toBeNull();
    expect(screen.getByText('2026-12-24 · 09:00')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Todas las fechas' }).getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Todas las fechas' }));
    expect(await screen.findByText('Todas las rutas (2)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Todas las fechas' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.change(dateInput, { target: { value: '2026-12-19' } });
    expect(await screen.findByText('No hay viajes con esa selección. Prueba con otra ciudad o provincia.')).toBeTruthy();
  });

  it('shows route loading errors and redirects when current-user lookup fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getRutas.mockRejectedValueOnce(new Error('catálogo no disponible'));
    renderRutas();
    expect(await screen.findByText('No pudimos cargar los viajes. Recarga la página para intentarlo de nuevo.')).toBeTruthy();

    cleanup();
    getCurrentUser.mockRejectedValueOnce(new Error('sesión expirada'));
    renderRutas();
    await waitFor(() => expect(screen.getByLabelText('Ubicación').textContent).toBe('/login'));
  });
});
