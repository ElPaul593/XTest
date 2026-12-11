import React, { useState } from 'react';

/**
 * Gráficos ligeros para el panel de administración, sin librerías externas.
 *
 * Criterios (los mismos en todos):
 *  - Una sola serie por gráfico y un solo eje: dos magnitudes distintas
 *    (dinero y cantidad) van en gráficos separados, nunca en doble eje.
 *  - El título nombra la serie, así que no hace falta leyenda.
 *  - Barras finas con el extremo redondeado y apoyadas en la línea base.
 *  - Cada barra es enfocable y muestra su valor al pasar el ratón o el foco.
 *  - Siempre hay una vista de tabla, para no depender solo del color.
 */

export const formatoUSD = (valor) =>
  Number(valor || 0).toLocaleString('es-EC', { style: 'currency', currency: 'USD' });

export const formatoEntero = (valor) => Number(valor || 0).toLocaleString('es-EC');

function TablaDatos({ titulo, data, format, columnaValor }) {
  return (
    <table className="viz-tabla">
      <caption className="sr-only">{titulo}</caption>
      <thead>
        <tr><th scope="col">Elemento</th><th scope="col">{columnaValor}</th></tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.label}>
            <th scope="row">{d.label}{d.sub ? ` · ${d.sub}` : ''}</th>
            <td>{format(d.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Cabecera de tarjeta con el conmutador gráfico / tabla. */
export function VizCard({ titulo, subtitulo, children, data, format = formatoEntero, columnaValor = 'Valor', className = '' }) {
  const [tabla, setTabla] = useState(false);
  return (
    <section className={`viz-card ${className}`.trim()}>
      <header className="viz-card__head">
        <div>
          <h3>{titulo}</h3>
          {subtitulo && <p>{subtitulo}</p>}
        </div>
        {data && data.length > 0 && (
          <button type="button" className="viz-card__toggle" onClick={() => setTabla((t) => !t)} aria-pressed={tabla}>
            {tabla ? 'Ver gráfico' : 'Ver tabla'}
          </button>
        )}
      </header>
      {data && data.length === 0 ? (
        <p className="viz-vacio">Sin datos en este periodo.</p>
      ) : tabla && data ? (
        <TablaDatos titulo={titulo} data={data} format={format} columnaValor={columnaValor} />
      ) : (
        children
      )}
    </section>
  );
}

/**
 * Ranking en barras horizontales (rutas, destinos). Valor rotulado al final de
 * cada barra: en un top 10 la cifra exacta es parte de lo que se lee.
 */
export function HBarChart({ data, format = formatoEntero, serie = 1, etiquetaAncho = 150 }) {
  const max = Math.max(...data.map((d) => Number(d.value) || 0), 1);
  return (
    <ul className="viz-hbar" style={{ '--viz-label-w': `${etiquetaAncho}px` }}>
      {data.map((d) => {
        const pct = Math.max(((Number(d.value) || 0) / max) * 100, d.value > 0 ? 1.5 : 0);
        return (
          <li key={d.label} className="viz-hbar__fila" tabIndex={0} title={`${d.label}: ${format(d.value)}${d.sub ? ` · ${d.sub}` : ''}`}>
            <span className="viz-hbar__label">
              {d.label}
              {d.sub && <small>{d.sub}</small>}
            </span>
            <span className="viz-hbar__pista">
              <span className={`viz-hbar__barra viz-serie-${serie}`} style={{ width: `${pct}%` }} />
            </span>
            <span className="viz-hbar__valor">{format(d.value)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Columnas verticales (evolución por mes, día de la semana). La cifra solo se
 * rotula en la columna más alta; el resto, al pasar el ratón o con la tabla.
 */
export function ColumnChart({ data, format = formatoEntero, serie = 1, alto = 180 }) {
  const [activo, setActivo] = useState(null);
  const max = Math.max(...data.map((d) => Number(d.value) || 0), 1);
  const idxMax = data.reduce((best, d, i) => ((Number(d.value) || 0) > (Number(data[best]?.value) || 0) ? i : best), 0);

  return (
    <div className="viz-col" style={{ '--viz-alto': `${alto}px` }} onMouseLeave={() => setActivo(null)}>
      <div className="viz-col__grid" aria-hidden="true">
        <span /><span /><span /><span />
      </div>
      <div className="viz-col__barras">
        {data.map((d, i) => {
          const pct = ((Number(d.value) || 0) / max) * 100;
          const mostrar = activo === i || (activo === null && i === idxMax && d.value > 0);
          return (
            <div
              key={d.label}
              className="viz-col__item"
              tabIndex={0}
              onMouseEnter={() => setActivo(i)}
              onFocus={() => setActivo(i)}
              onBlur={() => setActivo(null)}
              aria-label={`${d.label}: ${format(d.value)}`}
            >
              <div className="viz-col__zona">
                {mostrar && <span className="viz-col__valor">{format(d.value)}</span>}
                <span
                  className={`viz-col__barra viz-serie-${serie}${activo === i ? ' is-activa' : ''}`}
                  style={{ height: `${Math.max(pct, d.value > 0 ? 2 : 0)}%` }}
                />
              </div>
              <span className="viz-col__label">{d.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Reparto por estado (pagos): una fila por estado con su icono, nombre, cifra
 * y una barra de proporción. Los estados no se apilan en una sola barra porque
 * verde y ámbar contiguos son indistinguibles con daltonismo rojo-verde; así el
 * color solo acompaña y la identidad la dan el icono y el texto.
 */
export function StatusBar({ data, format = formatoEntero }) {
  const total = data.reduce((t, d) => t + (Number(d.value) || 0), 0) || 1;
  return (
    <ul className="viz-status">
      {data.map((d) => (
        <li key={d.label} className="viz-status__fila" tabIndex={0} title={`${d.label}: ${format(d.value)}${d.extra ? ` · ${d.extra}` : ''}`}>
          <span className={`viz-status__nombre viz-status-texto--${d.tono}`}>{d.icono} {d.label}</span>
          <span className="viz-hbar__pista">
            <span className={`viz-hbar__barra viz-status--${d.tono}`} style={{ width: `${(Number(d.value) || 0) / total * 100}%` }} />
          </span>
          <span className="viz-status__cifras">
            <strong>{format(d.value)}</strong>
            {d.extra && <small>{d.extra}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Cifra protagonista: un número que no necesita gráfico. */
export function StatTile({ etiqueta, valor, nota, icono, destacado = false }) {
  return (
    <div className={`viz-stat${destacado ? ' viz-stat--destacado' : ''}`}>
      <span className="viz-stat__etiqueta">{icono}{etiqueta}</span>
      <strong className="viz-stat__valor">{valor}</strong>
      {nota && <small className="viz-stat__nota">{nota}</small>}
    </div>
  );
}
