import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RouteMap from './RouteMap';

const mapApi = vi.hoisted(() => ({
  loader: vi.fn(),
  fitBounds: vi.fn(),
  bounds: []
}));

vi.mock('@react-google-maps/api', async () => {
  const ReactModule = await import('react');
  return {
    useJsApiLoader: mapApi.loader,
    GoogleMap: ({ children, center, zoom, options, mapContainerStyle, onLoad }) => {
      onLoad?.({ fitBounds: mapApi.fitBounds });
      return ReactModule.createElement('div', {
        'data-testid': 'google-map',
        'data-center': JSON.stringify(center),
        'data-zoom': zoom,
        'data-options': JSON.stringify(options),
        'data-style': JSON.stringify(mapContainerStyle)
      }, children);
    },
    Polyline: ({ path, options }) => ReactModule.createElement('div', {
      'data-testid': 'route-polyline',
      'data-path': JSON.stringify(path),
      'data-options': JSON.stringify(options)
    }),
    Marker: ({ position, title, icon, zIndex }) => ReactModule.createElement('div', {
      'data-testid': title === 'Bus en movimiento' ? 'bus-marker' : 'route-marker',
      'data-position': JSON.stringify(position),
      'data-title': title,
      'data-icon': JSON.stringify(icon),
      'data-z-index': zIndex
    })
  };
});

const pathPoints = [
  { lat: -0.2, lng: -78.5 },
  { lat: -1.2, lng: -79.5 }
];

const terminals = {
  salida: { nombre: 'Terminal Norte', direccion: 'Av. Principal', lat: -0.25, lng: -78.55 },
  llegada: { nombre: 'Terminal Sur', direccion: 'Calle 2', lat: -1.25, lng: -79.55 }
};

function installGoogleBoundary(decodedPoints = pathPoints) {
  const decodePath = vi.fn(() => decodedPoints.map((point) => ({
    lat: () => point.lat,
    lng: () => point.lng
  })));
  vi.stubGlobal('google', {
    maps: {
      geometry: { encoding: { decodePath } },
      SymbolPath: { CIRCLE: 'circle' },
      LatLngBounds: class {
        constructor() {
          this.points = [];
          mapApi.bounds.push(this);
        }

        extend(point) {
          this.points.push(point);
        }
      },
      Size: class {
        constructor(width, height) {
          this.width = width;
          this.height = height;
        }
      },
      Point: class {
        constructor(x, y) {
          this.x = x;
          this.y = y;
        }
      }
    }
  });
  return decodePath;
}

describe('RouteMap', () => {
  beforeEach(() => {
    mapApi.loader.mockReset();
    mapApi.fitBounds.mockReset();
    mapApi.bounds.length = 0;
    vi.stubEnv('VITE_GOOGLE_MAPS_BROWSER_KEY', 'test-map-key');
    installGoogleBoundary();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('keeps terminal details visible when the browser key is missing', () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_BROWSER_KEY', '');
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    render(<RouteMap origen="Quito" destino="Ambato" polyline="encoded" terminales={terminals} />);

    expect(screen.getByText('Terminal Norte')).toBeTruthy();
    expect(screen.getByText('Av. Principal')).toBeTruthy();
    expect(screen.getByText(/No se pudo cargar Google Maps/)).toBeTruthy();
    expect(screen.queryByTestId('google-map')).toBeNull();
    expect(mapApi.loader).toHaveBeenCalledWith({ googleMapsApiKey: '', libraries: ['geometry'] });
  });

  it('shows a loading fallback while the map library is not ready', () => {
    mapApi.loader.mockReturnValue({ isLoaded: false, loadError: null });
    render(<RouteMap origen="Quito" destino="Ambato" polyline="encoded" />);

    expect(screen.getByText('Cargando mapa...')).toBeTruthy();
    expect(screen.getByText('Sales de Quito')).toBeTruthy();
    expect(screen.queryByTestId('google-map')).toBeNull();
  });

  it('shows a safe fallback for missing or undecodable route geometry', () => {
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    const decodePath = installGoogleBoundary();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    decodePath.mockImplementation(() => { throw new Error('polyline inválida'); });

    render(<RouteMap origen="Quito" destino="Ambato" polyline="bad-geometry" />);

    expect(screen.getByText('No hay datos de mapa disponibles para esta ruta.')).toBeTruthy();
    expect(screen.getByText('Llegas a Ambato')).toBeTruthy();
    expect(warning).toHaveBeenCalledWith('No se pudo decodificar la polyline:', 'polyline inválida');
    warning.mockRestore();
  });

  it('falls back when the loaded map boundary does not expose polyline geometry', () => {
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    vi.stubGlobal('google', { maps: {} });
    render(<RouteMap origen="Quito" destino="Ambato" polyline="encoded-route" />);

    expect(screen.getByText('No hay datos de mapa disponibles para esta ruta.')).toBeTruthy();
    expect(screen.queryByTestId('google-map')).toBeNull();
  });

  it('renders the decoded route, terminal coordinates, map bounds, and requested size', () => {
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    render(
      <RouteMap
        origen="Quito"
        destino="Ambato"
        polyline="encoded-route"
        terminales={terminals}
        height={260}
      />
    );

    const map = screen.getByTestId('google-map');
    expect(JSON.parse(map.getAttribute('data-center'))).toEqual({ lat: terminals.salida.lat, lng: terminals.salida.lng });
    expect(JSON.parse(map.getAttribute('data-style'))).toMatchObject({ height: '260px', width: '100%' });
    expect(screen.getByTestId('route-polyline').getAttribute('data-path')).toBe(JSON.stringify(pathPoints));
    expect(screen.getAllByTestId('route-marker').map((marker) => ({
      position: JSON.parse(marker.getAttribute('data-position')),
      title: marker.getAttribute('data-title')
    }))).toEqual([
      { position: { lat: terminals.salida.lat, lng: terminals.salida.lng }, title: 'Salida: Terminal Norte' },
      { position: { lat: terminals.llegada.lat, lng: terminals.llegada.lng }, title: 'Llegada: Terminal Sur' }
    ]);
    expect(mapApi.bounds[0].points).toEqual(pathPoints);
    expect(mapApi.fitBounds).toHaveBeenCalledWith(mapApi.bounds[0], 80);
  });

  it('uses the path endpoints if terminal coordinates are invalid and accepts string heights', () => {
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    render(
      <RouteMap
        origen="Quito"
        destino="Ambato"
        polyline="encoded-route"
        terminales={{
          salida: { nombre: 'Sin coordenadas', lat: '0', lng: NaN },
          llegada: { nombre: 'Sin coordenadas', lat: Infinity, lng: 2 }
        }}
        height="40vh"
        mostrarResumen={false}
      />
    );

    expect(JSON.parse(screen.getByTestId('google-map').getAttribute('data-center'))).toEqual(pathPoints[0]);
    expect(JSON.parse(screen.getByTestId('google-map').getAttribute('data-style')).height).toBe('40vh');
    expect(screen.queryByText('Sales de Quito')).toBeNull();
    expect(screen.getAllByTestId('route-marker').map((marker) => JSON.parse(marker.getAttribute('data-position'))))
      .toEqual(pathPoints);
  });

  it('renders the bus at the time-based midpoint and hides it outside the trip window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T10:00:00.000Z'));
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    render(
      <RouteMap
        origen="Quito"
        destino="Ambato"
        polyline="encoded-route"
        fechaSalida="2026-12-20T09:00:00.000Z"
        fechaLlegadaEstimada="2026-12-20T11:00:00.000Z"
      />
    );

    const bus = screen.getByTestId('bus-marker');
    expect(JSON.parse(bus.getAttribute('data-position')).lat).toBeCloseTo((pathPoints[0].lat + pathPoints[1].lat) / 2);
    expect(JSON.parse(bus.getAttribute('data-position')).lng).toBeCloseTo((pathPoints[0].lng + pathPoints[1].lng) / 2);
    expect(JSON.parse(bus.getAttribute('data-icon'))).toMatchObject({
      scaledSize: { width: 36, height: 36 },
      anchor: { x: 18, y: 18 }
    });
    expect(bus.getAttribute('data-z-index')).toBe('999');

    vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));
    act(() => vi.advanceTimersByTime(30000));
    expect(screen.queryByTestId('bus-marker')).toBeNull();
  });

  it('advances across route segments when placing the bus along a multi-point path', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    installGoogleBoundary([{ lat: 0, lng: 0 }, { lat: 0, lng: 2 }, { lat: 0, lng: 4 }]);
    render(
      <RouteMap
        origen="Quito"
        destino="Ambato"
        polyline="encoded-route"
        fechaSalida="2026-12-20T09:00:00.000Z"
        fechaLlegadaEstimada="2026-12-20T13:00:00.000Z"
      />
    );

    expect(JSON.parse(screen.getByTestId('bus-marker').getAttribute('data-position')).lng).toBeCloseTo(3);
  });

  it('keeps the bus at the sole position of a zero-distance route', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T10:00:00.000Z'));
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    installGoogleBoundary([{ lat: -1, lng: -78 }, { lat: -1, lng: -78 }]);
    render(
      <RouteMap
        origen="Quito"
        destino="Ambato"
        polyline="encoded-route"
        fechaSalida="2026-12-20T09:00:00.000Z"
        fechaLlegadaEstimada="2026-12-20T11:00:00.000Z"
      />
    );

    expect(JSON.parse(screen.getByTestId('bus-marker').getAttribute('data-position'))).toEqual({ lat: -1, lng: -78 });
  });

  it.each([
    ['invalid dates', 'not-a-date', 'also-invalid'],
    ['non-positive duration', '2026-12-20T11:00:00.000Z', '2026-12-20T10:00:00.000Z'],
    ['only one route point', '2026-12-20T09:00:00.000Z', '2026-12-20T11:00:00.000Z', [{ lat: 1, lng: 1 }]]
  ])('does not show a moving bus for %s', (_case, fechaSalida, fechaLlegadaEstimada, points = pathPoints) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T10:00:00.000Z'));
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    installGoogleBoundary(points);
    render(
      <RouteMap
        origen="Quito"
        destino="Ambato"
        polyline="encoded-route"
        fechaSalida={fechaSalida}
        fechaLlegadaEstimada={fechaLlegadaEstimada}
      />
    );

    expect(screen.queryByTestId('bus-marker')).toBeNull();
  });

  it.each([
    ['departure', '2026-12-20T09:00:00.000Z', { lat: pathPoints[0].lat, lng: pathPoints[0].lng }],
    ['arrival', '2026-12-20T11:00:00.000Z', { lat: pathPoints[1].lat, lng: pathPoints[1].lng }]
  ])('places the bus at a route endpoint at the exact %s time', (_endpoint, now, expectedPosition) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    mapApi.loader.mockReturnValue({ isLoaded: true, loadError: null });
    render(
      <RouteMap
        origen="Quito"
        destino="Ambato"
        polyline="encoded-route"
        fechaSalida="2026-12-20T09:00:00.000Z"
        fechaLlegadaEstimada="2026-12-20T11:00:00.000Z"
      />
    );

    expect(JSON.parse(screen.getByTestId('bus-marker').getAttribute('data-position'))).toEqual(expectedPosition);
  });

  it('shows the load error fallback without attempting to render map layers', () => {
    mapApi.loader.mockReturnValue({ isLoaded: false, loadError: new Error('maps unavailable') });
    render(<RouteMap origen="Quito" destino="Ambato" polyline="encoded-route" />);

    expect(screen.getByText(/No se pudo cargar Google Maps/)).toBeTruthy();
    expect(screen.queryByTestId('google-map')).toBeNull();
  });
});
