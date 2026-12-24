import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Agente from './Agente';
import { isAdmin, isVerificador } from '../services/session';
import { getRutasAsignadas, getViaje, togglePasajero, verificarBoleto } from '../services/agente';

vi.mock('../services/session', () => ({
  isAdmin: vi.fn(),
  isVerificador: vi.fn()
}));

vi.mock('../services/agente', () => ({
  getRutasAsignadas: vi.fn(),
  getViaje: vi.fn(),
  togglePasajero: vi.fn(),
  verificarBoleto: vi.fn()
}));

vi.mock('../components/QrScanner', () => ({
  default: ({ onScan }) => <button type="button" onClick={() => onScan('QR-ESCANEADO')}>Simular escaneo</button>
}));

vi.mock('../components/BusEstado', () => ({
  default: ({ viaje, onToggle, onRefresh, onFechaChange }) => (
    <section data-testid="bus-estado">
      <span>{viaje.ruta.id}</span>
      <button type="button" onClick={() => onToggle('res-1', true)}>Marcar abordaje</button>
      <button type="button" onClick={onRefresh}>Actualizar bus</button>
      <button type="button" onClick={() => onFechaChange('2026-12-21')}>Otra salida</button>
    </section>
  )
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
    id: 'ruta-1',
    from: 'Quito',
    to: 'Ambato',
    proximaSalida: { fecha: '2026-12-20', horaSalida: '10:00', esHoy: true, reservas: 3, verificados: 1 }
  },
  { id: 'ruta-2', from: 'Cuenca', to: 'Loja' }
];

const viaje = { ruta: { id: 'ruta-1' }, fecha: '2026-12-20' };

const resultado = {
  estado: 'VERIFICADO',
  mensaje: 'Boleto válido',
  pasajero: 'Ana Pérez',
  cedula: '0102030405',
  ruta: { from: 'Quito', to: 'Ambato' },
  asientos: [1, 2],
  fechaViaje: '2026-12-20',
  horaSalida: '10:00',
  viaje
};

describe('Agente', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn()
    });
    isAdmin.mockReturnValue(false);
    isVerificador.mockReturnValue(true);
    getRutasAsignadas.mockResolvedValue({ rutas, fallback: false });
    getViaje.mockResolvedValue(viaje);
    verificarBoleto.mockResolvedValue(resultado);
    togglePasajero.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    delete HTMLElement.prototype.scrollIntoView;
    vi.clearAllMocks();
  });

  it('filters assigned routes, opens a trip, verifies a ticket, and toggles boarding', async () => {
    render(<Agente />);
    await screen.findByText('Mis rutas asignadas');

    fireEvent.change(screen.getByLabelText('Filtrar rutas'), { target: { value: 'cuenca' } });
    expect(screen.getByRole('button', { name: /Cuenca.*Loja/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Quito.*Ambato/ })).toBeNull();

    fireEvent.change(screen.getByLabelText('Filtrar rutas'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Quito.*Ambato/ }));
    await screen.findByTestId('bus-estado');
    expect(getViaje).toHaveBeenCalledWith('ruta-1', '2026-12-20');

    fireEvent.click(screen.getByRole('button', { name: 'Marcar abordaje' }));
    await waitFor(() => expect(togglePasajero).toHaveBeenCalledWith('ruta-1', 'res-1', true));

    fireEvent.change(screen.getByLabelText('Código del boleto'), { target: { value: '  QR-001  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verificar' }));
    expect(await screen.findByRole('heading', { name: 'Boleto válido · puede abordar' })).toBeTruthy();
    expect(screen.getByText('Ana Pérez')).toBeTruthy();
    expect(screen.getByText('Quito → Ambato')).toBeTruthy();
    expect(verificarBoleto).toHaveBeenCalledWith('QR-001');

    fireEvent.click(screen.getByRole('button', { name: 'Escanear otro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Simular escaneo' }));
    await waitFor(() => expect(verificarBoleto).toHaveBeenCalledWith('QR-ESCANEADO'));
  }, 15000);

  it('shows assignment fallback and a verification error', async () => {
    getRutasAsignadas.mockResolvedValueOnce({ rutas, fallback: true });
    verificarBoleto.mockRejectedValueOnce(new Error('código no reconocido'));
    render(<Agente />);

    expect(await screen.findByText(/Aún no tienes rutas asignadas/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Código del boleto'), { target: { value: 'INVALIDO' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verificar' }));

    expect(await screen.findByRole('heading', { name: 'No válido' })).toBeTruthy();
    expect(screen.getByText('código no reconocido')).toBeTruthy();
  });

  it('displays an error when trip details cannot be loaded', async () => {
    getViaje.mockRejectedValueOnce(new Error('viaje no disponible'));
    render(<Agente />);

    await screen.findByText('Mis rutas asignadas');
    fireEvent.click(screen.getByRole('button', { name: /Quito.*Ambato/ }));
    expect(await screen.findByRole('alertdialog', { name: 'No se pudo cargar el bus' })).toBeTruthy();
    expect(screen.getByText('viaje no disponible')).toBeTruthy();
  });

  it('shows an error when assigned routes cannot be loaded', async () => {
    getRutasAsignadas.mockRejectedValueOnce(new Error('rutas desconectadas'));
    render(<Agente />);

    expect(await screen.findByText('rutas desconectadas')).toBeTruthy();
  });
});
