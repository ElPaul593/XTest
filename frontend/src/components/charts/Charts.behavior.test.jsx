import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ColumnChart,
  formatoEntero,
  formatoUSD,
  HBarChart,
  StatTile,
  StatusBar,
  VizCard
} from './Charts';

describe('Charts behavior', () => {
  afterEach(cleanup);

  it('formats currency and integer values, including falsy input', () => {
    expect(formatoEntero(1234)).toContain('1');
    expect(formatoEntero(0)).toBe('0');
    expect(formatoUSD(0)).toContain('$');
    expect(formatoUSD(null)).toContain('$');
  });

  it('switches between a chart and an accessible data table', () => {
    render(
      <VizCard
        titulo="Ventas"
        subtitulo="Este mes"
        data={[
          { label: 'Enero', sub: 'Quito', value: 12 },
          { label: 'Febrero', value: 4 }
        ]}
        format={(value) => `$${value}`}
        columnaValor="Ingresos"
      >
        <p>Gráfico de ventas</p>
      </VizCard>
    );

    expect(screen.getByText('Este mes')).toBeTruthy();
    expect(screen.getByText('Gráfico de ventas')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ver tabla' }));
    expect(screen.getByRole('table').querySelector('caption').textContent).toBe('Ventas');
    expect(screen.getByRole('columnheader', { name: 'Ingresos' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'Enero · Quito' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'Febrero' })).toBeTruthy();
    expect(screen.getByText('$12')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Ver gráfico' }));
    expect(screen.getByText('Gráfico de ventas')).toBeTruthy();
  });

  it('shows an empty-state message and omits the table toggle when data is empty', () => {
    render(<VizCard titulo="Sin resultados" data={[]}><p>No se dibuja</p></VizCard>);

    expect(screen.getByText('Sin datos en este periodo.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Ver tabla/ })).toBeNull();
    expect(screen.queryByText('No se dibuja')).toBeNull();
  });

  it('scales horizontal bars to the maximum and keeps zero or negative values visible', () => {
    render(
      <HBarChart
        data={[
          { label: 'Mayor', value: 8, sub: 'Quito' },
          { label: 'Menor', value: 2 },
          { label: 'Cero', value: 0 },
          { label: 'Negativo', value: -2 }
        ]}
        format={(value) => `${value} viajes`}
        serie={3}
        etiquetaAncho={180}
      />
    );

    const rows = screen.getAllByRole('listitem');
    const bars = rows.map((row) => row.querySelector('.viz-hbar__barra'));
    expect(rows[0].getAttribute('title')).toBe('Mayor: 8 viajes · Quito');
    expect(bars.map((bar) => bar.style.width)).toEqual(['100%', '25%', '0%', '0%']);
    expect(bars[0].className).toContain('viz-serie-3');
    expect(screen.getByText('Quito')).toBeTruthy();
    expect(screen.getByRole('list').style.getPropertyValue('--viz-label-w')).toBe('180px');
  });

  it('uses a nonzero scale for empty-value bars and status bars with no total', () => {
    const { rerender } = render(<HBarChart data={[{ label: 'Cero', value: 0 }]} />);
    expect(screen.getByRole('listitem').querySelector('.viz-hbar__barra').style.width).toBe('0%');

    rerender(
      <StatusBar
        data={[
          { label: 'Pagado', value: 2, tono: 'verde', icono: '✓', extra: 'confirmado' },
          { label: 'Pendiente', value: 2, tono: 'ambar', icono: '…' }
        ]}
        format={(value) => `${value} boletos`}
      />
    );

    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('.viz-hbar__barra').style.width)).toEqual(['50%', '50%']);
    expect(rows[0].getAttribute('title')).toBe('Pagado: 2 boletos · confirmado');
    expect(screen.getByText('confirmado')).toBeTruthy();

    rerender(<StatusBar data={[{ label: 'Sin pagos', value: 0, tono: 'gris', icono: '—' }]} />);
    expect(screen.getByRole('listitem').querySelector('.viz-hbar__barra').style.width).toBe('0%');
  });

  it('shows the highest column by default, reveals hovered values, and clears on blur or mouse leave', () => {
    const { container } = render(
      <ColumnChart
        data={[{ label: 'Enero', value: 2 }, { label: 'Febrero', value: 0 }, { label: 'Marzo', value: 5 }]}
        format={(value) => `${value} unidades`}
      />
    );

    expect(screen.getByText('5 unidades')).toBeTruthy();
    expect(screen.queryByText('2 unidades')).toBeNull();
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Enero: 2 unidades' }));
    expect(screen.getByText('2 unidades')).toBeTruthy();
    fireEvent.blur(screen.getByRole('button', { name: 'Enero: 2 unidades' }));
    expect(screen.getByText('5 unidades')).toBeTruthy();

    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Febrero: 0 unidades' }));
    expect(screen.getByText('0 unidades')).toBeTruthy();
    fireEvent.mouseLeave(container.querySelector('.viz-col'));
    expect(screen.queryByText('0 unidades')).toBeNull();
    expect(screen.getByText('5 unidades')).toBeTruthy();
  });

  it('renders an empty column chart without selecting a nonexistent maximum', () => {
    const { container } = render(<ColumnChart data={[]} />);

    expect(container.querySelectorAll('.viz-col__item')).toHaveLength(0);
    expect(container.querySelector('.viz-col__barras')).toBeTruthy();
  });

  it('renders stat tiles with optional notes and emphasis styling', () => {
    const { rerender } = render(<StatTile etiqueta="Reservas" valor="12" icono="★" />);

    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText(/★/)).toBeTruthy();
    expect(screen.queryByText('Subieron')).toBeNull();
    expect(screen.getByText(/Reservas/).className).toContain('viz-stat__etiqueta');

    rerender(<StatTile etiqueta="Reservas" valor="12" nota="Subieron" destacado />);
    expect(screen.getByText('Subieron')).toBeTruthy();
    expect(screen.getByText(/Reservas/).closest('.viz-stat').className).toContain('viz-stat--destacado');
  });
});
