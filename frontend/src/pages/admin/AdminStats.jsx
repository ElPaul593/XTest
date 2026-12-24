import React, { useEffect, useState, useCallback } from 'react';
import { getPanelStats } from '../../services/stats';
import Icon from '../../components/Icon';
import {
  VizCard,
  HBarChart,
  ColumnChart,
  StatusBar,
  StatTile,
  formatoUSD,
  formatoEntero
} from '../../components/charts/Charts';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// $dayOfWeek de Mongo: 1 = domingo … 7 = sábado.
const DIAS = ['', 'Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

const ESTADOS_PAGO = {
  PAGADO: { label: 'Pagados', tono: 'bien', icono: <Icon name="check-circle" size={13} /> },
  EN_REVISION: { label: 'En revisión', tono: 'aviso', icono: <Icon name="hourglass" size={13} /> },
  RECHAZADO: { label: 'Rechazados', tono: 'critico', icono: <Icon name="x-circle" size={13} /> },
  CREADA: { label: 'Sin completar', tono: 'neutro', icono: <Icon name="clock" size={13} /> }
};

const pct = (v) => `${Number(v || 0).toLocaleString('es-EC', { maximumFractionDigits: 1 })} %`;

/**
 * Estadísticas del sistema en gráficos.
 *
 * Antes eran tres tablas (por ruta, por mes) y cuatro tarjetas de colores. Para
 * decidir algo hacían falta las preguntas de negocio a la vista: qué ruta se
 * vende más, cuánto deja, qué meses y días se viaja, cuánto se descuenta y
 * cómo están repartidos los precios del catálogo. Los datos salen de
 * `/api/stats/panel`, que lo calcula todo en una sola llamada.
 */
export default function AdminStats() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [metricaRuta, setMetricaRuta] = useState('asientos');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setStats(await getPanelStats({ from: from || undefined, to: to || undefined }));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  const g = stats?.general || {};
  const rutaTop = stats?.porRuta?.[0];

  const datosRutas = (stats?.porRuta || [])
    .map((r) => ({
      label: `${r.from} → ${r.to}`,
      value: metricaRuta === 'ingresos' ? r.ingresos : r.asientos,
      sub: `$${Number(r.precio || 0).toFixed(2)} por asiento`
    }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);

  const datosDestinos = (stats?.porDestino || []).map((d) => ({ label: d.ciudad, value: d.asientos }));
  const datosMesIngresos = (stats?.porMes || []).map((m) => ({ label: `${MESES[m.month - 1]} ${String(m.year).slice(2)}`, value: m.ingresos }));
  const datosMesReservas = (stats?.porMes || []).map((m) => ({ label: `${MESES[m.month - 1]} ${String(m.year).slice(2)}`, value: m.reservas }));
  const datosDias = [2, 3, 4, 5, 6, 7, 1].map((dia) => ({
    label: DIAS[dia],
    value: (stats?.porDiaSemana || []).find((d) => d.dia === dia)?.asientos || 0
  }));
  const datosDescuentos = (stats?.descuentos || []).map((d) => ({
    label: d.porcentaje > 0 ? `${Math.round(d.porcentaje * 10) / 10} % de descuento` : 'Sin descuento',
    value: d.reservas,
    sub: d.ahorro > 0 ? `${formatoUSD(d.ahorro)} ahorrados` : null
  }));
  const datosPrecios = (stats?.catalogo?.porRango || []).map((r) => ({ label: r.etiqueta, value: r.rutas }));
  const datosPagos = Object.entries(ESTADOS_PAGO).map(([estado, info]) => {
    const p = (stats?.pagos || []).find((x) => x.estado === estado);
    return { ...info, value: p?.cantidad || 0, extra: p ? formatoUSD(p.total) : null };
  });

  return (
    <div className="admin-stats">
      <div className="dashboard-section admin-stats__filtros">
        <div>
          <label htmlFor="stats-desde">Desde</label>
          <input id="stats-desde" className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label htmlFor="stats-hasta">Hasta</label>
          <input id="stats-hasta" className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {(from || to) && (
          <button type="button" className="btn btn-secondary" onClick={() => { setFrom(''); setTo(''); }}>
            Todo el historial
          </button>
        )}
        <span className="admin-stats__periodo">
          {from || to ? `Reservas creadas ${from ? `desde ${from}` : ''} ${to ? `hasta ${to}` : ''}` : 'Todo el historial'}
        </span>
      </div>

      {error && <div className="error-message">{error}</div>}

      {loading && !stats ? (
        <div className="loading-spinner" />
      ) : stats ? (
        <div className={loading ? 'admin-stats__cuerpo is-cargando' : 'admin-stats__cuerpo'}>
          <div className="viz-stats-fila">
            <StatTile destacado icono={<Icon name="banknote" size={14} />} etiqueta="Ingresos por boletos" valor={formatoUSD(g.ingresos)} nota={`${formatoEntero(g.reservasActivas)} compras activas`} />
            <StatTile icono={<Icon name="seat" size={14} />} etiqueta="Asientos vendidos" valor={formatoEntero(g.asientosVendidos)} nota={`${formatoEntero(g.pasajerosAbordados)} compras ya abordaron`} />
            <StatTile icono={<Icon name="receipt" size={14} />} etiqueta="Ticket promedio" valor={formatoUSD(g.ticketPromedio)} nota={`${formatoUSD(g.precioPromedioAsiento)} por asiento`} />
            <StatTile icono={<Icon name="ban" size={14} />} etiqueta="Cancelación" valor={pct(g.tasaCancelacion)} nota={`${formatoEntero(g.reservasCanceladas)} de ${formatoEntero(g.totalReservas)} reservas`} />
            <StatTile icono={<Icon name="trending-up" size={14} />} etiqueta="Ruta más usada" valor={rutaTop ? `${rutaTop.from} → ${rutaTop.to}` : '—'} nota={rutaTop ? `${formatoEntero(rutaTop.asientos)} asientos · ${formatoUSD(rutaTop.ingresos)}` : 'Sin ventas aún'} />
          </div>

          <div className="viz-grid">
            <VizCard
              className="viz-card--ancha"
              titulo={metricaRuta === 'ingresos' ? 'Rutas que más ingresos dejan' : 'Rutas más usadas'}
              subtitulo={metricaRuta === 'ingresos' ? 'Dólares cobrados por ruta (top 10)' : 'Asientos vendidos por ruta (top 10)'}
              data={datosRutas}
              format={metricaRuta === 'ingresos' ? formatoUSD : formatoEntero}
              columnaValor={metricaRuta === 'ingresos' ? 'Ingresos' : 'Asientos'}
            >
              <div className="viz-segmentado" role="group" aria-label="Medida">
                <button type="button" aria-pressed={metricaRuta === 'asientos'} onClick={() => setMetricaRuta('asientos')}>Asientos</button>
                <button type="button" aria-pressed={metricaRuta === 'ingresos'} onClick={() => setMetricaRuta('ingresos')}>Ingresos</button>
              </div>
              <HBarChart data={datosRutas} format={metricaRuta === 'ingresos' ? formatoUSD : formatoEntero} serie={metricaRuta === 'ingresos' ? 2 : 1} etiquetaAncho={170} />
            </VizCard>

            <VizCard titulo="Ingresos por mes" subtitulo="Cobrado en reservas activas" data={datosMesIngresos} format={formatoUSD} columnaValor="Ingresos">
              <ColumnChart data={datosMesIngresos} format={formatoUSD} serie={2} />
            </VizCard>

            <VizCard titulo="Reservas por mes" subtitulo="Compras registradas (incluye canceladas)" data={datosMesReservas} columnaValor="Reservas">
              <ColumnChart data={datosMesReservas} serie={1} />
            </VizCard>

            <VizCard titulo="Destinos favoritos" subtitulo="Asientos vendidos por ciudad de llegada" data={datosDestinos} columnaValor="Asientos">
              <HBarChart data={datosDestinos} serie={1} etiquetaAncho={120} />
            </VizCard>

            <VizCard titulo="¿Qué día se viaja más?" subtitulo="Asientos vendidos según el día del viaje" data={datosDias} columnaValor="Asientos">
              <ColumnChart data={datosDias} serie={1} alto={150} />
            </VizCard>

            <VizCard titulo="Estado de los pagos" subtitulo="Órdenes de PayPal registradas">
              <StatusBar data={datosPagos} />
            </VizCard>

            <VizCard titulo="Descuentos por volumen" subtitulo={`Los clientes ahorraron ${formatoUSD(g.ahorroClientes)}`} data={datosDescuentos} columnaValor="Reservas">
              <HBarChart data={datosDescuentos} serie={2} etiquetaAncho={140} />
            </VizCard>

            <VizCard
              titulo="Precios del catálogo"
              subtitulo={`${formatoEntero(stats.catalogo?.rutas)} rutas · precio medio ${formatoUSD(stats.catalogo?.precioPromedio)}`}
              data={datosPrecios}
              columnaValor="Rutas"
            >
              <ColumnChart data={datosPrecios} serie={2} alto={150} />
              <dl className="viz-extremos">
                {stats.catalogo?.masBarata && (
                  <div><dt>Más barata</dt><dd>{stats.catalogo.masBarata.from} → {stats.catalogo.masBarata.to} · {formatoUSD(stats.catalogo.masBarata.precio)}</dd></div>
                )}
                {stats.catalogo?.masCara && (
                  <div><dt>Más cara</dt><dd>{stats.catalogo.masCara.from} → {stats.catalogo.masCara.to} · {formatoUSD(stats.catalogo.masCara.precio)}</dd></div>
                )}
                <div><dt>Rutas con ventas</dt><dd>{formatoEntero(stats.catalogo?.rutasConVentas)} de {formatoEntero(stats.catalogo?.rutas)}</dd></div>
              </dl>
            </VizCard>
          </div>
        </div>
      ) : null}
    </div>
  );
}
