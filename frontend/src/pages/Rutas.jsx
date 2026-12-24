import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getCurrentUser } from '../services/users';
import {
  getCiudadesDeProvincia,
  getProvinciaFromCedula,
  getProvinciaDeCiudad
} from '../constants/provincias';
import { getRutas, getRutaById } from '../services/rutas';
import { getFechaHoyEcuador, getFutureDepartures } from '../utils/bookingDates';
import TripPlanner from '../components/TripPlanner';
import RoutePreview from '../components/RoutePreview';
import Icon from '../components/Icon';

function combineDateAndTime(fecha, horaSalida) {
  if (!fecha || !horaSalida) return null;
  const [year, month, day] = fecha.split('-').map(Number);
  const [hours, minutes] = horaSalida.split(':').map(Number);
  if ([year, month, day, hours, minutes].some((value) => Number.isNaN(value))) return null;
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

function parseDurationToMinutes(duration) {
  if (!duration) return null;
  const text = String(duration).trim().toLowerCase();
  const compact = text.split(' ').join('');
  let splitAt = -1;

  for (let index = 0; index < compact.length; index += 1) {
    const char = compact[index];
    const isNumeric = char >= '0' && char <= '9';
    const isDecimalSeparator = char === '.' || char === ',';
    if (!isNumeric && !isDecimalSeparator) {
      splitAt = index;
      break;
    }
  }

  if (splitAt <= 0) return null;

  const value = Number(compact.slice(0, splitAt).replace(',', '.'));
  if (Number.isNaN(value)) return null;

  const unit = compact.slice(splitAt);
  if (unit.startsWith('h')) return value * 60;
  if (unit.startsWith('m')) return value;
  return null;
}

function getRouteDurationMinutes(ruta) {
  if (typeof ruta.duracionEstimada === 'number' && Number.isFinite(ruta.duracionEstimada)) {
    return ruta.duracionEstimada / 60;
  }
  return parseDurationToMinutes(ruta.duration);
}

function agruparPorProvincia(rutas, provinciaKey, ciudadKey) {
  const grupos = new Map();
  rutas.forEach((ruta) => {
    const provincia = ruta[provinciaKey];
    if (!provincia) return;
    if (!grupos.has(provincia)) grupos.set(provincia, new Set());
    grupos.get(provincia).add(ruta[ciudadKey]);
  });
  return grupos;
}

function ciudadesUnicas(rutas, ciudadKey) {
  return [...new Set(rutas.map((ruta) => ruta[ciudadKey]))].sort((a, b) => a.localeCompare(b, 'es'));
}

function compararRutasPorPreferencia(a, b, provinciaPreferida) {
  if (!provinciaPreferida) return 0;

  const prioridad = (ruta) => {
    if (ruta.provinciaOrigen === provinciaPreferida) return 0;
    if (ruta.provinciaDestino === provinciaPreferida) return 1;
    return 2;
  };

  const diferenciaPrioridad = prioridad(a) - prioridad(b);
  if (diferenciaPrioridad !== 0) return diferenciaPrioridad;

  const ciudadesOrdenadas = getCiudadesDeProvincia(provinciaPreferida);
  const indiceCiudad = (ciudad) => {
    const indice = ciudadesOrdenadas.indexOf(ciudad);
    return indice === -1 ? Number.MAX_SAFE_INTEGER : indice;
  };

  const ciudadClave = prioridad(a) === 0 ? 'origen' : 'destino';
  const diferenciaCiudad = indiceCiudad(a[ciudadClave]) - indiceCiudad(b[ciudadClave]);
  if (diferenciaCiudad !== 0) return diferenciaCiudad;

  return `${a.origen} ${a.destino}`.localeCompare(`${b.origen} ${b.destino}`, 'es');
}

function coincide(ruta, { origen, destino, ciudadOrigen, ciudadDestino }) {
  return (!origen || ruta.provinciaOrigen === origen)
    && (!destino || ruta.provinciaDestino === destino)
    && (!ciudadOrigen || ruta.origen === ciudadOrigen)
    && (!ciudadDestino || ruta.destino === ciudadDestino);
}

const claveSalida = (salida) => `${salida.fecha}|${salida.horaSalida}`;

export default function Rutas() {
  // Desde Lugares se llega con el destino ya elegido
  const [searchParams] = useSearchParams();
  const destinoInicial = searchParams.get('destino') || '';
  const [loading, setLoading] = useState(true);
  const [loadingRutas, setLoadingRutas] = useState(true);
  const [errorRutas, setErrorRutas] = useState(false);
  const [loadingMapaId, setLoadingMapaId] = useState(null);
  // Ruta cuyo trayecto se muestra AL LADO de la lista (antes, en una ventana
  // emergente que tapaba los resultados).
  const [rutaFoco, setRutaFoco] = useState(null);
  const [salidaFoco, setSalidaFoco] = useState(null);
  const pedidoFoco = useRef(0);
  const [provinciaOrigen, setProvinciaOrigen] = useState('');
  const [provinciaUsuario, setProvinciaUsuario] = useState('');
  const [provinciaDestino, setProvinciaDestino] = useState('');
  const [pasoActivo, setPasoActivo] = useState('origen');
  const [modo, setModo] = useState(destinoInicial ? 'rapida' : 'mapa');
  const [rutasBase, setRutasBase] = useState([]);
  const [ciudadOrigen, setCiudadOrigen] = useState('');
  const [ciudadDestino, setCiudadDestino] = useState(destinoInicial);
  const [fechaViajeMapa, setFechaViajeMapa] = useState('');
  const [salidaPorRuta, setSalidaPorRuta] = useState({});
  const [ahora, setAhora] = useState(() => new Date());
  const navigate = useNavigate();
  const token = localStorage.getItem('token');

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }

    void (async () => {
      try {
        const me = await getCurrentUser();

        // Si el usuario es ecuatoriano (tiene cédula), su provincia es la salida
        if (me.cedula) {
          const provincia = getProvinciaFromCedula(me.cedula);
          setProvinciaUsuario(provincia || '');
        }
      } catch (err) {
        console.error('Error al obtener usuario actual:', err.message);
        localStorage.removeItem('token');
        navigate('/login');
      } finally {
        setLoading(false);
      }
    })();
  }, [token, navigate]);

  useEffect(() => {
    getRutas()
      .then(setRutasBase)
      .catch((err) => {
        console.error('Error al cargar rutas:', err);
        setErrorRutas(true);
      })
      .finally(() => setLoadingRutas(false));
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setAhora(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  const formatearObjRuta = (ruta) => ({
    id: ruta._id || ruta.id,
    origen: ruta.from,
    destino: ruta.to,
    provinciaOrigen: getProvinciaDeCiudad(ruta.from),
    provinciaDestino: getProvinciaDeCiudad(ruta.to),
    nombre: ruta.name,
    asientos: ruta.seats,
    precio: ruta.price ? `$${ruta.price}` : 'Consultar precio',
    duracion: ruta.duration || 'Consultar duración',
    horaSalida: ruta.horaSalida || '08:00',
    salidas: Array.isArray(ruta.salidas)
      ? ruta.salidas.filter((salida) => salida.activo !== false && salida.fecha && salida.horaSalida)
      : [],
    duracionEstimada: ruta.duracionEstimada || null,
    polyline: ruta.polyline || null,
    terminales: ruta.terminales || null,
    mapNoDisponible: ruta.mapNoDisponible || false,
    mapError: ruta.mapError || null,
    empresa: 'Varias empresas'
  });

  const todasLasRutas = useMemo(() => rutasBase.map(formatearObjRuta), [rutasBase]);
  const rutasConSalidasFuturas = useMemo(() => todasLasRutas
    .map((ruta) => ({ ...ruta, salidas: getFutureDepartures(ruta.salidas, '', ahora) }))
    .filter((ruta) => ruta.salidas.length > 0),
  [todasLasRutas, ahora]);

  // La búsqueda rápida ignora las provincias del mapa: solo filtra por ciudad
  const origen = modo === 'mapa' ? provinciaOrigen : '';
  const destino = modo === 'mapa' ? provinciaDestino : '';

  const opcionesProvincia = useMemo(() => ({
    origen: agruparPorProvincia(rutasConSalidasFuturas, 'provinciaOrigen', 'origen'),
    destino: agruparPorProvincia(
      rutasConSalidasFuturas.filter((ruta) => coincide(ruta, { origen })),
      'provinciaDestino',
      'destino'
    ),
  }), [rutasConSalidasFuturas, origen]);

  const ciudadesSalida = ciudadesUnicas(rutasConSalidasFuturas.filter((ruta) => coincide(ruta, { origen, destino })), 'origen');
  const ciudadesLlegada = ciudadesUnicas(
    rutasConSalidasFuturas.filter((ruta) => coincide(ruta, { origen, destino, ciudadOrigen })),
    'destino'
  );

  const rutasMostradas = useMemo(() => rutasConSalidasFuturas
    .map((ruta) => ({ ...ruta, salidas: getFutureDepartures(ruta.salidas, fechaViajeMapa, ahora) }))
    .filter((ruta) => ruta.salidas.length > 0)
    .filter((ruta) => coincide(ruta, { origen, destino, ciudadOrigen, ciudadDestino }))
    .sort((a, b) => compararRutasPorPreferencia(a, b, provinciaUsuario)),
  [rutasConSalidasFuturas, fechaViajeMapa, ahora, origen, destino, ciudadOrigen, ciudadDestino, provinciaUsuario]);

  const cambiarModo = (nuevoModo) => {
    setModo(nuevoModo);
    setCiudadOrigen('');
    setCiudadDestino('');
  };

  const seleccionarProvincia = (paso, provincia) => {
    setCiudadOrigen('');
    setCiudadDestino('');

    if (paso === 'origen') {
      setProvinciaOrigen(provincia);
      const destinoValido = !provincia || rutasConSalidasFuturas.some((ruta) =>
        coincide(ruta, { origen: provincia, destino: provinciaDestino }));
      if (!destinoValido) setProvinciaDestino('');
      if (provincia) setPasoActivo('destino');
      return;
    }

    setProvinciaDestino(provincia);
    if (provincia && !provinciaOrigen) setPasoActivo('origen');
  };

  /** Salida elegida en una fila (o la primera disponible). */
  const salidaDeRuta = (ruta) => {
    return ruta.salidas.find((item) => claveSalida(item) === salidaPorRuta[ruta.id]) || ruta.salidas[0];
  };

  /**
   * Muestra el trayecto de una ruta en el panel lateral.
   *
   * Se pinta al instante con los datos de la lista y después se completa con la
   * ruta fresca del backend, que trae el trayecto entre terminales (Quitumbe en
   * Quito). `pedidoFoco` evita que una respuesta lenta pise a una más nueva si
   * el usuario cambia de ruta rápido.
   */
  const enfocarRuta = async (ruta, salida = null) => {
    const rutaId = ruta.id || ruta._id;
    const pedido = ++pedidoFoco.current;
    setRutaFoco(ruta);
    setSalidaFoco(salida || salidaDeRuta(ruta));
    setLoadingMapaId(rutaId);
    try {
      const freshRuta = await getRutaById(rutaId);
      if (pedido !== pedidoFoco.current) return;
      setRutaFoco({ ...formatearObjRuta(freshRuta), salidas: ruta.salidas });
    } catch (err) {
      console.error('Error al obtener datos frescos de la ruta:', err);
    } finally {
      if (pedido === pedidoFoco.current) setLoadingMapaId(null);
    }
  };

  const fechaSalidaReal = rutaFoco && salidaFoco
    ? combineDateAndTime(salidaFoco.fecha || fechaViajeMapa, salidaFoco.horaSalida || rutaFoco.horaSalida || '08:00')
    : null;

  const fechaLlegadaReal = fechaSalidaReal && rutaFoco
    ? new Date(fechaSalidaReal.getTime() + (getRouteDurationMinutes(rutaFoco) || 0) * 60 * 1000)
    : null;

  // Con origen y destino ya elegidos (provincias o ciudades), el trayecto de la
  // primera ruta aparece solo: el usuario ve el mapa sin tener que buscarlo. Si
  // la ruta enfocada deja de estar en la lista, se quita.
  const busquedaConcreta = (modo === 'mapa' && provinciaOrigen && provinciaDestino) || (ciudadOrigen && ciudadDestino);
  useEffect(() => {
    if (rutaFoco) {
      const rutaActual = rutasMostradas.find((ruta) => ruta.id === rutaFoco.id);
      if (!rutaActual) {
        setRutaFoco(null);
        setSalidaFoco(null);
      } else if (!salidaFoco || !getFutureDepartures([salidaFoco], fechaViajeMapa, ahora).length) {
        setRutaFoco(rutaActual);
        setSalidaFoco(salidaDeRuta(rutaActual));
      }
      return;
    }
    if (!rutaFoco && busquedaConcreta && rutasMostradas.length > 0) {
      void enfocarRuta(rutasMostradas[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rutasMostradas, busquedaConcreta]);

  const irAElegirAsientos = (ruta, salida) => {
    if (!salida?.fecha || !getFutureDepartures([salida], fechaViajeMapa, new Date()).length) return;
    navigate(`/seat-booking?ruta=${encodeURIComponent(ruta.id)}&fecha=${encodeURIComponent(salida.fecha)}&hora=${encodeURIComponent(salida.horaSalida)}`);
  };

  const panelTrayecto = rutaFoco ? (
    <RoutePreview
      ruta={rutaFoco}
      salida={salidaFoco}
      cargando={loadingMapaId === rutaFoco.id && !rutaFoco.terminales}
      fechaSalida={fechaSalidaReal}
      fechaLlegada={fechaLlegadaReal}
      onElegir={() => irAElegirAsientos(rutaFoco, salidaFoco)}
      onCerrar={modo === 'mapa' ? () => { pedidoFoco.current += 1; setRutaFoco(null); setSalidaFoco(null); } : null}
    />
  ) : null;

  if (!token) {
    return null;
  }

  if (loading) {
    return (
      <div className="rutas-container">
        <div className="loading-container">
          <div className="loading-spinner"></div>
          <p>Cargando rutas...</p>
        </div>
      </div>
    );
  }

  const salidaTexto = ciudadOrigen || origen;
  const llegadaTexto = ciudadDestino || destino;
  const tituloResultados = salidaTexto || llegadaTexto
    ? `Rutas${salidaTexto ? ` desde ${salidaTexto}` : ''}${llegadaTexto ? ` hacia ${llegadaTexto}` : ''}`
    : 'Todas las rutas';

  const camposCiudad = (
    <>
      <div className="rutas-city-search__fields">
        <label>
          <span>Desde</span>
          <select value={ciudadOrigen} onChange={(e) => { setCiudadOrigen(e.target.value); setCiudadDestino(''); }}>
            <option value="">Cualquier ciudad</option>
            {ciudadesSalida.map((ciudad) => <option key={`origen-${ciudad}`} value={ciudad}>{ciudad}</option>)}
          </select>
        </label>
        <label>
          <span>Hasta</span>
          <select value={ciudadDestino} onChange={(e) => setCiudadDestino(e.target.value)}>
            <option value="">Cualquier ciudad</option>
            {ciudadesLlegada.map((ciudad) => <option key={`destino-${ciudad}`} value={ciudad}>{ciudad}</option>)}
          </select>
        </label>
      </div>
      {(ciudadOrigen || ciudadDestino) && (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => { setCiudadOrigen(''); setCiudadDestino(''); }}
        >
          Limpiar
        </button>
      )}
    </>
  );

  const resultados = (
    <section className="rutas-resultados" aria-label="Viajes encontrados">
      {!loadingRutas && !errorRutas && (
        <h3>{tituloResultados} ({rutasMostradas.length})</h3>
      )}

      {loadingRutas && <p className="rutas-resultados__aviso">Cargando viajes...</p>}
      {errorRutas && (
        <p className="rutas-resultados__aviso">No pudimos cargar los viajes. Recarga la página para intentarlo de nuevo.</p>
      )}
      {!loadingRutas && !errorRutas && rutasMostradas.length === 0 && (
        <p className="rutas-resultados__aviso">No hay viajes con esa selección. Prueba con otra ciudad o provincia.</p>
      )}

      <div className="rutas-resultados__lista">
        {rutasMostradas.map((ruta) => {
            const salidas = ruta.salidas;
            const salida = salidaDeRuta(ruta);
          const activa = rutaFoco?.id === ruta.id;
          return (
            <article key={ruta.id} className={`ruta-fila${activa ? ' ruta-fila--activa' : ''}`}>
              <div className="ruta-fila__info">
                <strong>{ruta.origen} → {ruta.destino}</strong>
                <span>
                  {ruta.salidas.length ? (
                    <label>
                      Salida:{' '}
                      <select
                        value={salida.fecha}
                        onChange={(event) => {
                          const clave = event.target.value;
                          setSalidaPorRuta((current) => ({ ...current, [ruta.id]: clave }));
                          if (activa) setSalidaFoco(salidas.find((item) => claveSalida(item) === clave) || salida);
                        }}
                        aria-label={`Salida de ${ruta.origen} a ${ruta.destino}`}
                      >
                        {salidas.map((item) => <option key={claveSalida(item)} value={claveSalida(item)}>{item.fecha} · {item.horaSalida}</option>)}
                      </select>
                    </label>
                  ) : `${salida.fecha} · ${salida.horaSalida}`} · {ruta.duracion} · {ruta.asientos} asientos
                </span>
                {ruta.terminales?.salida?.nombre && (
                  <span className="ruta-fila__terminal">
                    <Icon name="pin" size={12} /> Sale de {ruta.terminales.salida.nombre}
                  </span>
                )}
                <span className="ruta-fila__enlaces">
                  <Link className="ruta-chip ruta-chip--hoteles" to={`/destino?ciudad=${encodeURIComponent(ruta.destino)}`}>
                    <Icon name="bed" size={13} /> Hoteles y lugares
                  </Link>
                  <Link className="ruta-chip ruta-chip--recomendados" to={`/recomendados?ciudad=${encodeURIComponent(ruta.destino)}`}>
                    <Icon name="sparkles" size={13} /> Recomendados
                  </Link>
                </span>
              </div>
              <span className="ruta-fila__precio">{ruta.precio}</span>
              <div className="ruta-fila__acciones">
                <button
                  type="button"
                  className="ruta-fila__btn ruta-fila__btn--principal"
                  disabled={!salida?.fecha || !getFutureDepartures([salida], fechaViajeMapa, ahora).length}
                  title={salida?.fecha ? undefined : 'Esta ruta no tiene una salida futura programada para la fecha elegida'}
                  onClick={() => irAElegirAsientos(ruta, salida)}
                >
                  Elegir
                </button>
                <button
                  type="button"
                  className={`ruta-fila__btn${activa ? ' ruta-fila__btn--activo' : ''}`}
                  onClick={() => enfocarRuta(ruta, salida)}
                  aria-pressed={activa}
                  disabled={loadingMapaId === ruta.id}
                >
                  <Icon name="map" size={14} /> {loadingMapaId === ruta.id ? 'Cargando…' : activa ? 'En el mapa' : 'Ver en mapa'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );

  return (
    <div className="rutas-container">
      <div className="container">
        <div className="rutas-header">
          <h1>Comprar boletos</h1>
          {provinciaUsuario && (
            <div className="rutas-welcome" role="status">
              <strong>¡Bienvenido ciudadano de la provincia de {provinciaUsuario}!</strong>
              <span>Explora las rutas disponibles para tu viaje.</span>
            </div>
          )}
          <div className="compra-barra">
            <div className="compra-modos" role="group" aria-label="Forma de buscar">
              <button type="button" aria-pressed={modo === 'mapa'} onClick={() => cambiarModo('mapa')}>Con mapa</button>
              <button type="button" aria-pressed={modo === 'rapida'} onClick={() => cambiarModo('rapida')}>Búsqueda rápida</button>
            </div>
            <label className="compra-fecha">
              <span>Fecha</span>
              <input
                type="date"
                value={fechaViajeMapa}
                min={getFechaHoyEcuador(ahora)}
                onChange={(e) => setFechaViajeMapa(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="compra-fecha__todas"
              aria-pressed={!fechaViajeMapa}
              onClick={() => setFechaViajeMapa('')}
            >
              Todas las fechas
            </button>
          </div>
        </div>

        {modo === 'mapa' ? (
          <TripPlanner
            origen={provinciaOrigen}
            destino={provinciaDestino}
            paso={pasoActivo}
            opciones={opcionesProvincia}
            onPasoChange={setPasoActivo}
            onSelect={seleccionarProvincia}
            aside={panelTrayecto}
          >
            <details className="rutas-city-search">
              <summary className="rutas-city-search__title">Buscar por ciudad</summary>
              {camposCiudad}
            </details>
            {resultados}
          </TripPlanner>
        ) : (
          <div className={`compra-rapida${panelTrayecto ? ' compra-rapida--con-mapa' : ''}`}>
            <div className="compra-rapida__lista">
              <div className="rutas-city-search">{camposCiudad}</div>
              {resultados}
            </div>
            {panelTrayecto}
          </div>
        )}

      </div>
    </div>
  );
}
