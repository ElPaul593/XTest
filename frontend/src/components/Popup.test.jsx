import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Popup from './Popup';

describe('Popup', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('closes through the dedicated backdrop button, not by clicking dialog content', () => {
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const onClose = vi.fn();

    render(
      <Popup open onClose={onClose} title="Confirmar acción">
        <p>Contenido del diálogo</p>
      </Popup>
    );

    expect(screen.getByRole('dialog', { name: 'Confirmar acción' })).toBeTruthy();
    fireEvent.click(screen.getByText('Contenido del diálogo'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar diálogo' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
