import React from 'react';
import { Link } from 'react-router-dom';
import RouteMap from './RouteMap';
import Icon from './Icon';

/** "2 h 21 min" a partir de segundos (Google) o del texto "3 horas" del catálogo. */
export function formatearDuracion(ruta) {
  const segundos = ruta?.duracionEstimada;
  if (typeof segundos === 'number' && Number.isFinite(segundos)) {
    const horas = Math.floor(segundos / 3600);
    const minutos = Math.round((segundos % 3600) / 60);
    return `${horas > 0 ? `${horas} h ` : ''}${minutos} min`;
  }
  return ruta?.duracion || ruta?.duration || '—';
}

function formatearFecha(fecha) {
  if (!fecha) return '—';
  const [y, m, d] = String(fecha).split('-').map(Number);
  if (!y || !m || !d) return fecha;
  return new Date(y, m - 1, d).toLocaleDateString('es-EC', { weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * Trayecto de la ruta elegida, AL LADO de la lista de rutas.
 *
 * Antes el mapa de Google se abría en una ventana aparte desde «Ver trayecto»
 * y tapaba la lista: para comparar dos rutas había que abrir y cerrar. Ahora el
 * panel acompaña a la selección: muestra el trayecto entre terminales, cuándo
 * sale y cuándo llega, y lleva a los hoteles, lugares y recomendaciones del
 * destino con tarjetas grandes en lugar de enlaces de texto.
 */
export default function RoutePreview({
  ruta,
  salida,
  cargando = false,
  fechaSalida,
  fechaLlegada,
  onElegir,
  onCerrar
}) {
  if (!ruta) return null;

  const llegadaTexto = fechaLlegada
    ? new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(fechaLlegada)
    : '—';

  return (
    <aside className="route-preview" aria-label={`Trayecto ${ruta.origen} a ${ruta.destino}`} aria-busy={cargando}>
      <header className="route-preview__head">
        <div>
          <span className="route-preview__eyebrow"><Icon name="route" size={14} /> Tu trayecto</span>
          <h3>{ruta.origen} <Icon name="arrow-right" size={16} /> {ruta.destino}</h3>
        </div>
        <span className="route-preview__precio">
          {ruta.precio}
          <small>por asiento</small>
        </span>
      </header>

      <dl className="route-preview__datos">
        <div>
          <dt><Icon name="clock" size={13} /> Salida</dt>
          <dd>{formatearFecha(salida?.fecha)} · {salida?.horaSalida || ruta.horaSalida || '—'}</dd>
        </div>
        <div>
          <dt><Icon name="pin" size={13} /> Llegada aprox.</dt>
          <dd>{llegadaTexto}</dd>
        </div>
        <div>
          <dt><Icon name="timer" size={13} /> Duración</dt>
          <dd>{formatearDuracion(ruta)}</dd>
        </div>
      </dl>

      <div className="route-preview__descubre route-preview__descubre--fila">
        <span className="route-preview__descubre-titulo">Prepara tu llegada a {ruta.destino}</span>
        <Link className="destino-cta destino-cta--hoteles" to={`/destino?ciudad=${encodeURIComponent(ruta.destino)}`}>
          <span className="destino-cta__icono" aria-hidden="true"><Icon name="bed" size={22} /></span>
          <span className="destino-cta__texto">
            <strong>Hoteles y lugares</strong>
            <small>Dónde dormir y qué visitar en {ruta.destino}</small>
          </span>
          <Icon name="arrow-right" size={16} />
        </Link>
        <Link className="destino-cta destino-cta--recomendados" to={`/recomendados?ciudad=${encodeURIComponent(ruta.destino)}`}>
          <span className="destino-cta__icono" aria-hidden="true"><Icon name="sparkles" size={22} /></span>
          <span className="destino-cta__texto">
            <strong>Recomendados para ti</strong>
            <small>Según tus gustos y lo mejor valorado</small>
          </span>
          <Icon name="arrow-right" size={16} />
        </Link>
      </div>

      <div className="route-preview__mapa">
        {cargando ? (
          <div className="route-map-fallback"><Icon name="loader" size={16} className="spin" /> Trazando el trayecto…</div>
        ) : (
          <RouteMap
            origen={ruta.origen}
            destino={ruta.destino}
            polyline={ruta.polyline}
            terminales={ruta.terminales}
            fechaSalida={fechaSalida ? fechaSalida.toISOString() : null}
            fechaLlegadaEstimada={fechaLlegada ? fechaLlegada.toISOString() : null}
            height={260}
          />
        )}
      </div>

      <button
        type="button"
        className="route-preview__elegir"
        onClick={onElegir}
        disabled={!salida?.fecha}
        title={salida?.fecha ? undefined : 'Esta ruta no tiene una salida programada'}
      >
        <Icon name="seat" size={18} /> Elegir asientos
      </button>

      {onCerrar && (
        <button type="button" className="route-preview__cerrar" onClick={onCerrar}>
          <Icon name="map" size={15} /> Ver mapa de provincias
        </button>
      )}
    </aside>
  );
}
