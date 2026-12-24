const axios = require('axios');
const { terminalDe, terminalesDeRuta } = require('../../utils/terminales');
const { _internals } = require('../../services/agenteService');

describe('Terminales de salida y llegada', () => {
  test('Quito sale siempre del Terminal Terrestre Quitumbe', () => {
    const t = terminalDe('Quito');
    expect(t.nombre).toBe('Terminal Terrestre Quitumbe');
    expect(t.principal).toBe(true);
    expect(t.consulta).toContain('Quitumbe');
  });

  test('ignora tildes y mayúsculas al buscar la ciudad', () => {
    expect(terminalDe('tulcan').nombre).toBe('Terminal Terrestre de Tulcán');
    expect(terminalDe('  BAÑOS ').nombre).toBe('Terminal Terrestre de Baños');
  });

  test('una ciudad sin terminal propio usa su parada principal', () => {
    const t = terminalDe('Montañita');
    expect(t.catalogado).toBe(false);
    expect(t.nombre).toBe('Parada principal de Montañita');
    expect(t.consulta).toBe('Montañita, Ecuador');
  });

  test('devuelve el par salida/llegada de una ruta', () => {
    const { salida, llegada } = terminalesDeRuta({ from: 'Quito', to: 'Ambato' });
    expect(salida.nombre).toBe('Terminal Terrestre Quitumbe');
    expect(llegada.nombre).toBe('Terminal Terrestre de Ambato');
  });
});

describe('Estado del bus para el verificador', () => {
  afterEach(() => jest.restoreAllMocks());

  const { instanteEcuador, horaSalidaDe, proximasSalidas, estadoSalida, parseReservaId } = _internals;

  test('la hora de salida se interpreta en hora de Ecuador (UTC-5)', () => {
    expect(instanteEcuador('2026-12-03', '07:00').toISOString()).toBe('2026-12-03T12:00:00.000Z');
    expect(instanteEcuador('fecha', '07:00')).toBeNull();
  });

  test('usa la salida programada de esa fecha y, si no hay, la hora base', () => {
    const ruta = { horaSalida: '08:00', salidas: [{ fecha: '2026-12-05', horaSalida: '23:30', activo: true }] };
    expect(horaSalidaDe(ruta, '2026-12-05')).toBe('23:30');
    expect(horaSalidaDe(ruta, '2026-12-06')).toBe('08:00');
  });

  test('las próximas salidas excluyen las pasadas y las inactivas', () => {
    const ruta = {
      horaSalida: '08:00',
      salidas: [
        { fecha: '2026-12-01', horaSalida: '07:00' },
        { fecha: '2026-12-09', horaSalida: '07:00' },
        { fecha: '2026-12-04', horaSalida: '09:00', activo: false },
        { fecha: '2026-12-04', horaSalida: '06:00' }
      ]
    };
    expect(proximasSalidas(ruta, '2026-12-03')).toEqual([
      { fecha: '2026-12-04', horaSalida: '06:00' },
      { fecha: '2026-12-09', horaSalida: '07:00' }
    ]);
  });

  test('clasifica el estado según la hora', () => {
    const salida = new Date('2026-12-03T12:00:00Z');
    const llegada = new Date('2026-12-03T15:00:00Z');
    expect(estadoSalida(salida, llegada, new Date('2026-12-03T09:00:00Z')).estado).toBe('programado');
    expect(estadoSalida(salida, llegada, new Date('2026-12-03T11:30:00Z')).estado).toBe('abordando');
    expect(estadoSalida(salida, llegada, new Date('2026-12-03T13:00:00Z')).estado).toBe('en_ruta');
    expect(estadoSalida(salida, llegada, new Date('2026-12-03T16:00:00Z')).estado).toBe('finalizado');
  });

  test('lee el ID de la reserva del QR (JSON) o del código en texto', () => {
    expect(parseReservaId('{"boleto":"abc123","ruta":"Quito -> Ambato"}')).toBe('abc123');
    expect(parseReservaId('  abc123 ')).toBe('abc123');
    expect(parseReservaId('')).toBeNull();
  });

  test('sanitiza datos no confiables antes de escribir un warning', async () => {
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(axios, 'get').mockRejectedValue(new Error('error\r\nentrada falsa'));

    await expect(_internals.holdsDelViaje('ruta\r\nfalsa', '2026-12-03')).resolves.toBeNull();

    expect(warning).toHaveBeenCalledWith(
      '[agenteService] API de asientos sin respuesta para ruta  falsa/2026-12-03: error  entrada falsa'
    );
  });
});
