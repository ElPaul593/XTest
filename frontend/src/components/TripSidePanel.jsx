import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getRutaById } from '../services/rutas';
import RouteMap from './RouteMap';
import Icon from './Icon';
import { formatearDuracion } from './RoutePreview';

function combinar(fecha, hora) {
  if (!fecha || !hora) return null;
  const [y, m, d] = String(fecha).split('-').map(Number);
  const [hh, mm] = String(hora).split(':').map(Number);
  if ([y, m, d, hh, mm].some((v) => Number.isNaN(v))) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

function minutosDeDuracion(ruta) {
  if (typeof ruta?.duracionEstimada === 'number' && Number.isFinite(ruta.duracionEstimada)) return ruta.duracionEstimada / 60;
  const valor = Number.parseFloat(String(ruta?.duration || '').replace(',', '.'));
  return Number.isFinite(valor) ? valor * 60 : null;
}

/**
 * Panel del viaje junto al mapa de asientos.
 *
 * Mientras el pasajero elige asiento ve, en la misma pantalla, el trayecto
 * pintado en Google Maps y, sobre todo, DÓNDE tiene que presentarse: los buses
 * son privados y salen siempre del mismo terminal en cada ciudad (en Quito, el
 * Terminal Terrestre Quitumbe).
 */
export default function TripSidePanel({ rutaId, fecha, hora }) {
  const [ruta, setRuta] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!rutaId) return undefined;
    let cancelado = false;
    setError(null);
    getRutaById(rutaId)
      .then((data) => { if (!cancelado) setRuta(data); })
      .catch((err) => { if (!cancelado) setError(err.message); });
    return () => { cancelado = true; };
  }, [rutaId]);

  const horaSalida = useMemo(() => {
    if (hora) return hora;
    const salida = Array.isArray(ruta?.salidas) ? ruta.salidas.find((s) => s.fecha === fecha) : null;
    return salida?.horaSalida || ruta?.horaSalida || null;
  }, [hora, ruta, fecha]);

  const salida = combinar(fecha, horaSalida);
  const duracion = minutosDeDuracion(ruta);
  const llegada = salida && duracion != null ? new Date(salida.getTime() + duracion * 60000) : null;
  const formato = (d) => (d ? new Intl.DateTimeFormat('es-EC', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d) : '—');

  if (error) {
    return <aside className="trip-side trip-side--error">No se pudo cargar el trayecto: {error}</aside>;
  }

  if (!ruta) {
    return (
      <aside className="trip-side" aria-busy="true">
        <div className="route-map-fallback"><Icon name="loader" size={16} className="spin" /> Cargando tu trayecto…</div>
      </aside>
    );
  }

  const terminalSalida = ruta.terminales?.salida;
  const terminalLlegada = ruta.terminales?.llegada;

  return (
    <aside className="trip-side" aria-label="Tu viaje">
      <span className="route-preview__eyebrow"><Icon name="route" size={14} /> Tu viaje</span>
      <h3 className="trip-side__titulo">{ruta.from} <Icon name="arrow-right" size={16} /> {ruta.to}</h3>

      <div className="trip-side__presentate">
        <span className="trip-side__pin" aria-hidden="true"><Icon name="pin" size={20} /></span>
        <div>
          <span className="trip-side__rotulo">Preséntate en</span>
          <strong>{terminalSalida?.nombre || ruta.from}</strong>
          {terminalSalida?.direccion && <small>{terminalSalida.direccion}</small>}
          <small className="trip-side__consejo">Llega 30 minutos antes: el verificador escanea tu QR al subir.</small>
        </div>
      </div>

      <dl className="route-preview__datos">
        <div>
          <dt><Icon name="clock" size={13} /> Sale</dt>
          <dd>{formato(salida)}</dd>
        </div>
        <div>
          <dt><Icon name="pin" size={13} /> Llega aprox.</dt>
          <dd>{formato(llegada)}</dd>
        </div>
        <div>
          <dt><Icon name="timer" size={13} /> Duración</dt>
          <dd>{formatearDuracion(ruta)}</dd>
        </div>
      </dl>

      <RouteMap
        origen={ruta.from}
        destino={ruta.to}
        polyline={ruta.polyline}
        terminales={ruta.terminales}
        fechaSalida={salida ? salida.toISOString() : null}
        fechaLlegadaEstimada={llegada ? llegada.toISOString() : null}
        height={280}
        mostrarResumen={false}
      />

      <p className="trip-side__llegada">
        <Icon name="pin" size={14} /> Bajas en <strong>{terminalLlegada?.nombre || ruta.to}</strong>
      </p>

      <div className="route-preview__descubre">
        <Link className="destino-cta destino-cta--hoteles" to={`/destino?ciudad=${encodeURIComponent(ruta.to)}`}>
          <span className="destino-cta__icono" aria-hidden="true"><Icon name="bed" size={22} /></span>
          <span className="destino-cta__texto">
            <strong>Hoteles y lugares</strong>
            <small>Dónde dormir y qué visitar en {ruta.to}</small>
          </span>
          <Icon name="arrow-right" size={16} />
        </Link>
        <Link className="destino-cta destino-cta--recomendados" to={`/recomendados?ciudad=${encodeURIComponent(ruta.to)}`}>
          <span className="destino-cta__icono" aria-hidden="true"><Icon name="sparkles" size={22} /></span>
          <span className="destino-cta__texto">
            <strong>Recomendados para ti</strong>
            <small>Lo mejor valorado en {ruta.to}</small>
          </span>
          <Icon name="arrow-right" size={16} />
        </Link>
      </div>
    </aside>
  );
}
