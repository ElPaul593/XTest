const axios = require('axios');
const AppError = require('../utils/AppError');
const Ruta = require('../models/rutaModel');
const { terminalesDeRuta } = require('../utils/terminales');
const sanitizeLogValue = require('../utils/sanitizeLogValue');

const GOOGLE_DIRECTIONS_URL = 'https://maps.googleapis.com/maps/api/directions/json';
const MAP_NO_DISPONIBLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Versión del cálculo del trayecto guardado en cada ruta.
 *
 * 1 — entre los centros de las ciudades ("Quito, Ecuador" → "Ambato, Ecuador").
 * 2 — entre los terminales terrestres (Quito sale de Quitumbe). Las rutas con
 *     versión 1 se recalculan la próxima vez que se piden por ID; si Google no
 *     responde, se conserva el trayecto anterior, así que nunca se pierde el
 *     mapa que ya había.
 */
const MAP_VERSION = 2;

function buildDirectionsParams(origen, destino) {
  const apiKey = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!apiKey) {
    throw new AppError('GOOGLE_MAPS_SERVER_KEY no está configurada', 500);
  }

  const origin = typeof origen === 'string' ? origen.trim() : '';
  const destination = typeof destino === 'string' ? destino.trim() : '';

  if (!origin || !destination) {
    throw new AppError('Origen y destino son requeridos para consultar Google Maps', 400);
  }

  return {
    origin: /ecuador/i.test(origin) ? origin : `${origin}, Ecuador`,
    destination: /ecuador/i.test(destination) ? destination : `${destination}, Ecuador`,
    key: apiKey,
    language: 'es',
    region: 'ec'
  };
}

async function fetchDirections(origen, destino) {
  const params = buildDirectionsParams(origen, destino);

  const response = await axios.get(GOOGLE_DIRECTIONS_URL, {
    params,
    timeout: 10000
  });

  const status = response.data?.status;

  if (status === 'ZERO_RESULTS' || status === 'NOT_FOUND') {
    const error = new Error('No existe ruta en auto entre estos puntos');
    error.directionsStatus = status;
    throw error;
  }

  if (status === 'OVER_QUERY_LIMIT' || status === 'REQUEST_DENIED') {
    const error = new Error('Cuota o permisos de Google Directions agotados/inválidos');
    error.directionsStatus = status;
    throw error;
  }

  if (status && status !== 'OK') {
    const error = new Error(`Google Directions respondió con estado inesperado: ${status}`);
    error.directionsStatus = status;
    throw error;
  }

  const route = response.data?.routes?.[0];
  const leg = route?.legs?.[0];

  if (!route || !leg) {
    throw new Error('No se encontraron rutas en Google Directions');
  }

  return {
    polyline: route.overview_polyline?.points || null,
    duracionEstimada: leg.duration?.value ?? null,
    duracionTexto: leg.duration?.text || null,
    inicio: leg.start_location ? { ...leg.start_location, direccion: leg.start_address || null } : null,
    fin: leg.end_location ? { ...leg.end_location, direccion: leg.end_address || null } : null
  };
}

/**
 * Trayecto entre terminales; si Google no encuentra alguno de los terminales,
 * se repite con los nombres de las ciudades, que es lo que hacía la versión 1.
 */
async function fetchDirectionsEntreTerminales(ruta) {
  const { salida, llegada } = terminalesDeRuta(ruta);
  try {
    return { ...(await fetchDirections(salida.consulta, llegada.consulta)), conTerminales: true };
  } catch (error) {
    const sinResultado = error?.directionsStatus === 'ZERO_RESULTS' || error?.directionsStatus === 'NOT_FOUND';
    if (!sinResultado || (!salida.catalogado && !llegada.catalogado)) throw error;
    return { ...(await fetchDirections(ruta.from, ruta.to)), conTerminales: false };
  }
}

/** Punto del terminal con el nombre del catálogo y las coordenadas de Google. */
function puntoTerminal(catalogo, punto) {
  return {
    nombre: catalogo.nombre,
    direccion: punto?.direccion || catalogo.direccion,
    lat: Number.isFinite(punto?.lat) ? punto.lat : null,
    lng: Number.isFinite(punto?.lng) ? punto.lng : null
  };
}

/**
 * Información de terminales que acompaña siempre a una ruta: nombres del
 * catálogo y, si ya se calcularon, las coordenadas exactas guardadas.
 */
function conTerminales(ruta) {
  const catalogo = terminalesDeRuta(ruta);
  return {
    ...ruta,
    terminales: {
      salida: { ...catalogo.salida, lat: ruta?.terminalSalida?.lat ?? null, lng: ruta?.terminalSalida?.lng ?? null },
      llegada: { ...catalogo.llegada, lat: ruta?.terminalLlegada?.lat ?? null, lng: ruta?.terminalLlegada?.lng ?? null }
    }
  };
}

async function ensureRouteMapData(rutaEntrada) {
  // Al crear o editar llega un documento de Mongoose; esparcirlo con `...`
  // copia sus internos y no sus campos, así que se pasa a objeto plano.
  const ruta = rutaEntrada && typeof rutaEntrada.toObject === 'function' ? rutaEntrada.toObject() : rutaEntrada;
  const rutaId = ruta?._id || ruta?.id;
  const existingPolyline = ruta?.polyline || null;
  const existingDuration = ruta?.duracionEstimada ?? null;
  const versionActual = Number(ruta?.mapVersion) || 1;
  const mapNoDisponible = Boolean(ruta?.mapNoDisponible);
  const mapNoDisponibleAt = ruta?.mapNoDisponibleAt ? new Date(ruta.mapNoDisponibleAt) : null;
  const mapNoDisponibleVigente = mapNoDisponible
    && mapNoDisponibleAt instanceof Date
    && !Number.isNaN(mapNoDisponibleAt.getTime())
    && (Date.now() - mapNoDisponibleAt.getTime()) < MAP_NO_DISPONIBLE_TTL_MS;

  const respuestaConMapaExistente = () => conTerminales({
    ...ruta,
    polyline: existingPolyline,
    duracionEstimada: existingDuration,
    mapAvailable: true,
    mapNoDisponible: false,
    mapNoDisponibleAt: null
  });

  // Trayecto ya calculado entre terminales: no se vuelve a pedir a Google.
  if (existingPolyline && existingDuration != null && versionActual >= MAP_VERSION) {
    return respuestaConMapaExistente();
  }

  if (!existingPolyline && mapNoDisponibleVigente) {
    return conTerminales({
      ...ruta,
      polyline: existingPolyline,
      duracionEstimada: existingDuration,
      mapAvailable: false,
      mapNoDisponible: true,
      mapNoDisponibleAt: mapNoDisponibleAt.toISOString()
    });
  }

  try {
    const directions = await fetchDirectionsEntreTerminales(ruta);
    const catalogo = terminalesDeRuta(ruta);
    const terminalSalida = puntoTerminal(catalogo.salida, directions.inicio);
    const terminalLlegada = puntoTerminal(catalogo.llegada, directions.fin);

    if (rutaId && directions.polyline && directions.duracionEstimada != null) {
      await Ruta.findByIdAndUpdate(rutaId, {
        $set: {
          polyline: directions.polyline,
          duracionEstimada: directions.duracionEstimada,
          mapNoDisponible: false,
          mapNoDisponibleAt: null,
          mapVersion: MAP_VERSION,
          terminalSalida,
          terminalLlegada
        }
      });
    }

    return conTerminales({
      ...ruta,
      polyline: directions.polyline,
      duracionEstimada: directions.duracionEstimada,
      mapVersion: MAP_VERSION,
      terminalSalida,
      terminalLlegada,
      mapAvailable: Boolean(directions.polyline && directions.duracionEstimada != null),
      mapNoDisponible: false,
      mapNoDisponibleAt: null
    });
  } catch (error) {
    const isZeroResults = error?.directionsStatus === 'ZERO_RESULTS' || error?.message === 'No existe ruta en auto entre estos puntos';
    const isQuotaOrPermissions = error?.directionsStatus === 'OVER_QUERY_LIMIT' || error?.directionsStatus === 'REQUEST_DENIED';

    console.warn(`[mapsService] No se pudo obtener mapa para ${sanitizeLogValue(ruta?.from)} -> ${sanitizeLogValue(ruta?.to)}: ${sanitizeLogValue(error?.message || error)}`);

    // Había un trayecto de la versión anterior: se sigue usando. Recalcular es
    // una mejora, no una condición para mostrar el mapa.
    if (existingPolyline && existingDuration != null) {
      return respuestaConMapaExistente();
    }

    if (rutaId && isZeroResults) {
      await Ruta.findByIdAndUpdate(rutaId, {
        $set: {
          mapNoDisponible: true,
          mapNoDisponibleAt: new Date()
        }
      });
    }

    return conTerminales({
      ...ruta,
      polyline: existingPolyline,
      duracionEstimada: existingDuration,
      mapAvailable: Boolean(existingPolyline && existingDuration != null),
      mapNoDisponible: isZeroResults ? true : Boolean(mapNoDisponibleVigente),
      mapNoDisponibleAt: isZeroResults
        ? new Date().toISOString()
        : (mapNoDisponibleAt ? mapNoDisponibleAt.toISOString() : null),
      mapError: isQuotaOrPermissions
        ? 'Cuota o permisos de Google Directions agotados/inválidos'
        : isZeroResults
          ? 'No existe ruta en auto entre estos puntos'
          : 'No hay datos de mapa disponibles'
    });
  }
}

module.exports = {
  MAP_VERSION,
  fetchDirections,
  ensureRouteMapData,
  conTerminales
};
