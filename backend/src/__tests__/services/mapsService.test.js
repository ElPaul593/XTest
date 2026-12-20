jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../models/rutaModel', () => ({
  findByIdAndUpdate: jest.fn()
}));

const axios = require('axios');
const Ruta = require('../../models/rutaModel');
const MapsService = require('../../services/mapsService');

describe('MapsService', () => {
  const originalApiKey = process.env.GOOGLE_MAPS_SERVER_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.GOOGLE_MAPS_SERVER_KEY = 'test-google-key';
  });

  afterAll(() => {
    if (originalApiKey === undefined) delete process.env.GOOGLE_MAPS_SERVER_KEY;
    else process.env.GOOGLE_MAPS_SERVER_KEY = originalApiKey;
  });

  test('uses the cached current-version map without calling Google', async () => {
    const ruta = {
      _id: 'route-1',
      from: 'Quito',
      to: 'Guayaquil',
      mapVersion: MapsService.MAP_VERSION,
      polyline: 'cached-polyline',
      duracionEstimada: 7200
    };

    const result = await MapsService.ensureRouteMapData(ruta);

    expect(axios.get).not.toHaveBeenCalled();
    expect(Ruta.findByIdAndUpdate).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      polyline: 'cached-polyline',
      duracionEstimada: 7200,
      mapAvailable: true,
      mapNoDisponible: false,
      terminales: {
        salida: { nombre: 'Terminal Terrestre Quitumbe', lat: null, lng: null },
        llegada: { nombre: 'Terminal Terrestre de Guayaquil', lat: null, lng: null }
      }
    });
  });

  test('retries city directions when a catalogued terminal has no driving route', async () => {
    const missingTerminal = new Error('No existe ruta en auto entre estos puntos');
    missingTerminal.directionsStatus = 'ZERO_RESULTS';
    axios.get
      .mockRejectedValueOnce(missingTerminal)
      .mockResolvedValueOnce({
        data: {
          status: 'OK',
          routes: [{
            overview_polyline: { points: 'city-route' },
            legs: [{
              duration: { value: 3600, text: '1 hora' },
              start_location: { lat: -0.2, lng: -78.5 },
              start_address: 'Quito, Ecuador',
              end_location: { lat: -1.8, lng: -79.9 },
              end_address: 'Guayaquil, Ecuador'
            }]
          }]
        }
      });

    const result = await MapsService.ensureRouteMapData({
      _id: 'route-2',
      from: 'Quito',
      to: 'Guayaquil'
    });

    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(axios.get.mock.calls[0][1].params.origin).toContain('Quitumbe');
    expect(axios.get.mock.calls[1][1].params).toMatchObject({
      origin: 'Quito, Ecuador',
      destination: 'Guayaquil, Ecuador',
      key: 'test-google-key',
      language: 'es',
      region: 'ec'
    });
    expect(Ruta.findByIdAndUpdate).toHaveBeenCalledWith('route-2', {
      $set: expect.objectContaining({
        polyline: 'city-route',
        duracionEstimada: 3600,
        mapVersion: MapsService.MAP_VERSION,
        mapNoDisponible: false,
        terminalSalida: expect.objectContaining({ lat: -0.2, lng: -78.5 }),
        terminalLlegada: expect.objectContaining({ lat: -1.8, lng: -79.9 })
      })
    });
    expect(result).toMatchObject({
      polyline: 'city-route',
      mapAvailable: true,
      mapNoDisponible: false
    });
  });

  test('keeps an existing map when Google denies the request', async () => {
    const error = new Error('API denied');
    error.directionsStatus = 'REQUEST_DENIED';
    axios.get.mockRejectedValue(error);
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await MapsService.ensureRouteMapData({
      _id: 'route-3',
      from: 'Quito',
      to: 'Cuenca',
      polyline: 'old-map',
      duracionEstimada: 4000,
      mapVersion: 1
    });

    expect(result).toMatchObject({
      polyline: 'old-map',
      duracionEstimada: 4000,
      mapAvailable: true,
      mapNoDisponible: false
    });
    expect(Ruta.findByIdAndUpdate).not.toHaveBeenCalled();
    warning.mockRestore();
  });

  test('records unavailable routes and reuses a fresh unavailable marker', async () => {
    const error = new Error('No existe ruta en auto entre estos puntos');
    error.directionsStatus = 'NOT_FOUND';
    axios.get.mockRejectedValue(error);
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const first = await MapsService.ensureRouteMapData({
      _id: 'route-4',
      from: 'Quito',
      to: 'Cuenca'
    });

    expect(first).toMatchObject({
      mapAvailable: false,
      mapNoDisponible: true,
      mapError: 'No existe ruta en auto entre estos puntos'
    });
    expect(Ruta.findByIdAndUpdate).toHaveBeenCalledWith('route-4', {
      $set: { mapNoDisponible: true, mapNoDisponibleAt: expect.any(Date) }
    });

    axios.get.mockClear();
    const second = await MapsService.ensureRouteMapData({
      _id: 'route-4',
      from: 'Quito',
      to: 'Cuenca',
      mapNoDisponible: true,
      mapNoDisponibleAt: new Date().toISOString()
    });
    expect(axios.get).not.toHaveBeenCalled();
    expect(second).toMatchObject({ mapAvailable: false, mapNoDisponible: true });
    warning.mockRestore();
  });
});
