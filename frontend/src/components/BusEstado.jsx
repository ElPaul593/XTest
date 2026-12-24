import React, { useMemo, useState } from 'react';
import Icon from './Icon';

const ASIENTOS_POR_FILA = 4;

const ESTADOS = {
  abordo: { etiqueta: 'A bordo', icono: 'check' },
  pendiente: { etiqueta: 'Falta subir', icono: 'hourglass' },
  en_hold: { etiqueta: 'Apartado (pagando)', icono: 'lock' },
  libre: { etiqueta: 'Libre', icono: null }
};

const ESTADO_SALIDA = {
  programado: 'programado',
  abordando: 'abordando',
  en_ruta: 'en-ruta',
  finalizado: 'finalizado',
  sin_horario: 'programado'
};

function tiempoRelativo(minutos) {
  if (minutos == null) return '';
  const abs = Math.abs(minutos);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const texto = h > 0 ? `${h} h ${m} min` : `${m} min`;
  return minutos >= 0 ? `sale en ${texto}` : `salió hace ${texto}`;
}

function fechaLegible(fecha) {
  if (!fecha) return '';
  const [y, mo, d] = String(fecha).split('-').map(Number);
  return new Date(y, mo - 1, d).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' });
}

/**
 * Estado del bus de un viaje para el verificador: cuándo sale, cuántos
 * pasajeros subieron, cuántos faltan y quién ocupa cada asiento.
 *
 * Los asientos apartados ("pagando") salen de la API de asientos en vivo; los
 * vendidos y el abordaje, de la base de datos. Cada estado lleva icono y texto
 * además del color, para leerse igual con daltonismo o al sol en el andén.
 */
export default function BusEstado({ viaje, cargando = false, onToggle, onRefresh, onFechaChange, puedeMarcar = true }) {
  const [filtro, setFiltro] = useState('');
  const [busqueda, setBusqueda] = useState('');

  const filas = useMemo(() => {
    const lista = [];
    const asientos = viaje?.asientos || [];
    for (let i = 0; i < asientos.length; i += ASIENTOS_POR_FILA) lista.push(asientos.slice(i, i + ASIENTOS_POR_FILA));
    return lista;
  }, [viaje]);

  const pasajeros = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return (viaje?.pasajeros || [])
      .filter((p) => (filtro === 'faltan' ? !p.verificado : filtro === 'abordo' ? p.verificado : true))
      .filter((p) => !q
        || (p.nombre || '').toLowerCase().includes(q)
        || (p.cedula || '').toLowerCase().includes(q)
        || (p.asientos || []).some((n) => String(n) === q));
  }, [viaje, filtro, busqueda]);

  if (!viaje) return null;

  const r = viaje.resumen;
  const avance = r.vendidos ? Math.round((r.abordo / r.vendidos) * 100) : 0;
  const claseSalida = ESTADO_SALIDA[viaje.estado] || 'programado';

  return (
    <section className={`bus-estado${cargando ? ' is-cargando' : ''}`} aria-label="Estado del bus">
      <header className="bus-estado__head">
        <div>
          <span className="bus-estado__eyebrow"><Icon name="bus" size={14} /> Estado del bus</span>
          <h2>{viaje.ruta.from} <Icon name="arrow-right" size={16} /> {viaje.ruta.to}</h2>
          <p className="bus-estado__cuando">
            {fechaLegible(viaje.fecha)} · salida <strong>{viaje.horaSalida}</strong>
            {!viaje.esHoy && <span className="bus-estado__otra-fecha"> (no es hoy)</span>}
          </p>
          <p className="bus-estado__terminal">
            <Icon name="pin" size={13} /> Sale de {viaje.terminales?.salida?.nombre || viaje.ruta.from}
            <Icon name="arrow-right" size={12} /> {viaje.terminales?.llegada?.nombre || viaje.ruta.to}
          </p>
        </div>
        <div className="bus-estado__acciones">
          <span className={`bus-estado__salida bus-estado__salida--${claseSalida}`}>
            <Icon name="clock" size={14} /> {viaje.etiqueta}
            {viaje.minutosParaSalida != null && viaje.estado !== 'finalizado' && <small>{tiempoRelativo(viaje.minutosParaSalida)}</small>}
          </span>
          {Array.isArray(viaje.salidas) && viaje.salidas.length > 0 && onFechaChange && (
            <select
              className="input bus-estado__fechas"
              value={viaje.fecha}
              onChange={(e) => onFechaChange(e.target.value)}
              aria-label="Cambiar de salida"
            >
              {!viaje.salidas.some((s) => s.fecha === viaje.fecha) && <option value={viaje.fecha}>{viaje.fecha} · {viaje.horaSalida}</option>}
              {viaje.salidas.map((s) => <option key={`${s.fecha}-${s.horaSalida}`} value={s.fecha}>{s.fecha} · {s.horaSalida}</option>)}
            </select>
          )}
          {onRefresh && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh} disabled={cargando}>
              <Icon name="refresh" size={14} className={cargando ? 'spin' : ''} /> Actualizar
            </button>
          )}
        </div>
      </header>

      <div className="bus-estado__kpis">
        <div className="bus-estado__kpi bus-estado__kpi--abordo">
          <strong>{r.abordo}<small>/{r.vendidos}</small></strong>
          <span><Icon name="check" size={12} /> A bordo</span>
        </div>
        <div className="bus-estado__kpi bus-estado__kpi--faltan">
          <strong>{r.faltan}</strong>
          <span><Icon name="hourglass" size={12} /> Faltan por subir</span>
        </div>
        <div className="bus-estado__kpi">
          <strong>{r.libres}</strong>
          <span>Asientos libres</span>
        </div>
        <div className="bus-estado__kpi">
          <strong>{r.ocupacionPct}%</strong>
          <span>Ocupación ({r.vendidos}/{r.capacidad})</span>
        </div>
      </div>

      <div className="bus-estado__progreso" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={avance} aria-label="Pasajeros a bordo">
        <span style={{ width: `${avance}%` }} />
      </div>

      {viaje.seatApi !== 'conectada' && (
        <p className="bus-estado__aviso">
          <Icon name="info" size={13} /> La API de asientos no respondió: no se muestran los asientos que alguien esté pagando ahora mismo. Pasajeros y abordaje sí están al día.
        </p>
      )}

      <div className="bus-estado__cuerpo">
        <div className="bus-estado__mapa" role="group" aria-label="Mapa de asientos">
          <div className="bus-estado__frente"><Icon name="wheel" size={14} /> Frente</div>
          {filas.map((fila, i) => (
            <div key={i} className="bus-estado__fila">
              {fila.slice(0, 2).map((a) => <Asiento key={a.numero} asiento={a} />)}
              <span className="bus-estado__pasillo" aria-hidden="true" />
              {fila.slice(2).map((a) => <Asiento key={a.numero} asiento={a} />)}
            </div>
          ))}
          <ul className="bus-estado__leyenda">
            {Object.entries(ESTADOS).map(([clave, info]) => (
              <li key={clave}>
                <span className={`bus-asiento bus-asiento--${clave} bus-asiento--mini`} aria-hidden="true">
                  {info.icono && <Icon name={info.icono} size={9} />}
                </span>
                {info.etiqueta}
              </li>
            ))}
          </ul>
        </div>

        <div className="bus-estado__pasajeros">
          <div className="bus-estado__pasajeros-head">
            <h3>Pasajeros ({viaje.pasajeros.length})</h3>
            <div className="viz-segmentado" role="group" aria-label="Filtrar pasajeros">
              <button type="button" aria-pressed={filtro === ''} onClick={() => setFiltro('')}>Todos</button>
              <button type="button" aria-pressed={filtro === 'faltan'} onClick={() => setFiltro('faltan')}>Faltan</button>
              <button type="button" aria-pressed={filtro === 'abordo'} onClick={() => setFiltro('abordo')}>A bordo</button>
            </div>
          </div>
          <input
            className="input"
            placeholder="Buscar por nombre, cédula o asiento…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            aria-label="Buscar pasajero"
          />
          {pasajeros.length === 0 ? (
            <p className="bus-estado__vacio">
              {viaje.pasajeros.length === 0 ? 'Todavía no hay boletos vendidos para este viaje.' : 'Ningún pasajero coincide.'}
            </p>
          ) : (
            <ul className="bus-estado__lista">
              {pasajeros.map((p) => (
                <li key={p.reservaId} className={p.verificado ? 'is-abordo' : ''}>
                  <span className={`bus-estado__marca ${p.verificado ? 'is-abordo' : ''}`} aria-hidden="true">
                    <Icon name={p.verificado ? 'check' : 'hourglass'} size={13} />
                  </span>
                  <div className="bus-estado__persona">
                    <strong>{p.nombre}</strong>
                    <small>{p.cedula || 'Sin documento'} · asiento{p.asientos.length > 1 ? 's' : ''} {p.asientos.join(', ')}</small>
                  </div>
                  {puedeMarcar && onToggle ? (
                    <button
                      type="button"
                      className={`btn btn-sm ${p.verificado ? 'btn-secondary' : 'btn-primary'}`}
                      onClick={() => onToggle(p.reservaId, !p.verificado)}
                    >
                      {p.verificado ? 'Desmarcar' : 'Abordó'}
                    </button>
                  ) : (
                    <span className="bus-estado__tag">{p.verificado ? 'A bordo' : 'Falta'}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function Asiento({ asiento }) {
  const info = ESTADOS[asiento.estado] || ESTADOS.libre;
  return (
    <span
      className={`bus-asiento bus-asiento--${asiento.estado}`}
      title={`Asiento ${asiento.numero} · ${info.etiqueta}${asiento.pasajero ? ` · ${asiento.pasajero}` : ''}`}
    >
      {asiento.numero}
      {info.icono && <Icon name={info.icono} size={9} className="bus-asiento__icono" />}
    </span>
  );
}
