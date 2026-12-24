import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RoutePreview, { formatearDuracion } from './RoutePreview';

const routeMapBoundary = vi.hoisted(() => ({ render: vi.fn() }));

vi.mock('./RouteMap', async () => {
  const ReactModule = await import('react');
  return {
    default: (props) => {
      routeMapBoundary.render(props);
      return ReactModule.createElement('div', { 'data-testid': 'route-map-boundary' });
    }
  };
});

const ruta = {
  origen: 'Quito',
  destino: 'Baños & Aventura',
  precio: '$12',
  horaSalida: '08:30',
  duracionEstimada: 8460,
  polyline: 'encoded-route',
  terminales: { salida: { nombre: 'Quitumbe' }, llegada: { nombre: 'Terminal Baños' } }
};

const renderPreview = (props) => render(
  <MemoryRouter>
    <RoutePreview {...props} />
  </MemoryRouter>
);

describe('RoutePreview', () => {
  beforeEach(() => routeMapBoundary.render.mockClear());
  afterEach(cleanup);

  it('renders nothing until a route is selected', () => {
    const { container } = renderPreview({});

    expect(container.firstChild).toBeNull();
    expect(routeMapBoundary.render).not.toHaveBeenCalled();
  });

  it('formats Google duration seconds and falls back to catalog duration labels', () => {
    expect(formatearDuracion({ duracionEstimada: 8460 })).toBe('2 h 21 min');
    expect(formatearDuracion({ duracionEstimada: 300 })).toBe('5 min');
    expect(formatearDuracion({ duracionEstimada: Infinity, duracion: '3 horas' })).toBe('3 horas');
    expect(formatearDuracion({ duration: '2,5' })).toBe('2,5');
    expect(formatearDuracion(null)).toBe('—');
  });

  it('shows route details, encoded destination links, and forwards map data', () => {
    const salida = { fecha: '2026-12-20', horaSalida: '09:15' };
    const fechaSalida = new Date('2026-12-20T14:15:00.000Z');
    const fechaLlegada = new Date('2026-12-20T16:36:00.000Z');
    const onElegir = vi.fn();
    renderPreview({ ruta, salida, fechaSalida, fechaLlegada, onElegir });

    expect(screen.getByRole('complementary', { name: 'Trayecto Quito a Baños & Aventura' })).toBeTruthy();
    expect(screen.getByText('2 h 21 min')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Hoteles y lugares/ }).getAttribute('href'))
      .toBe('/destino?ciudad=Ba%C3%B1os%20%26%20Aventura');
    expect(screen.getByRole('link', { name: /Recomendados para ti/ }).getAttribute('href'))
      .toBe('/recomendados?ciudad=Ba%C3%B1os%20%26%20Aventura');
    expect(screen.getByRole('button', { name: /Elegir asientos/ }).disabled).toBe(false);
    expect(routeMapBoundary.render).toHaveBeenCalledWith(expect.objectContaining({
      origen: 'Quito',
      destino: 'Baños & Aventura',
      polyline: 'encoded-route',
      terminales: ruta.terminales,
      fechaSalida: fechaSalida.toISOString(),
      fechaLlegadaEstimada: fechaLlegada.toISOString(),
      height: 260
    }));

    fireEvent.click(screen.getByRole('button', { name: /Elegir asientos/ }));
    expect(onElegir).toHaveBeenCalledOnce();
  });

  it('keeps the map boundary out while loading and prevents choosing an unscheduled route', () => {
    const onElegir = vi.fn();
    const onCerrar = vi.fn();
    renderPreview({ ruta, cargando: true, onElegir, onCerrar });

    expect(screen.getByText(/Trazando el trayecto/)).toBeTruthy();
    expect(routeMapBoundary.render).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Elegir asientos/ }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: /Ver mapa de provincias/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Elegir asientos/ }));
    fireEvent.click(screen.getByRole('button', { name: /Ver mapa de provincias/ }));
    expect(onElegir).not.toHaveBeenCalled();
    expect(onCerrar).toHaveBeenCalledOnce();
  });

  it('falls back to route time and date text when departure data is incomplete', () => {
    renderPreview({
      ruta: { origen: 'Cuenca', destino: 'Loja', precio: '$8', horaSalida: '10:00', duration: '4 horas' },
      salida: { fecha: 'fecha-inválida' }
    });

    expect(screen.getByText('fecha-inválida · 10:00')).toBeTruthy();
    expect(screen.getByText('4 horas')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Ver mapa de provincias/ })).toBeNull();
  });

  it('uses a dash when neither departure nor route has a scheduled hour', () => {
    renderPreview({
      ruta: { origen: 'Cuenca', destino: 'Loja', precio: '$8' },
      salida: { fecha: '2026-12-20' }
    });

    expect(screen.getByText('dom, 20 dic · —')).toBeTruthy();
  });
});
