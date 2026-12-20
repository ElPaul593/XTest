import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BoletoQR from './BoletoQR';

describe('BoletoQR', () => {
  afterEach(cleanup);

  it('shows the reservation in an accessible dialog and closes from the backdrop', () => {
    const onClose = vi.fn();

    render(
      <BoletoQR
        reserva={{
          _id: 'reservation-1',
          seatNumber: 8,
          ruta: { from: 'Quito', to: 'Cuenca', price: 18 },
          status: 'reserved',
          fecha: '2026-12-20'
        }}
        onClose={onClose}
      />
    );

    expect(screen.getByRole('dialog', { name: 'Tu boleto' })).toBeTruthy();
    expect(screen.getByText('Quito', { exact: false })).toBeTruthy();
    expect(screen.getByText('8')).toBeTruthy();
    expect(screen.getByText('Confirmada')).toBeTruthy();
    expect(screen.getByText('$18.00')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar boleto' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does not render a dialog without a reservation', () => {
    const { container } = render(<BoletoQR reserva={null} onClose={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });
});
