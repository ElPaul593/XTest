import React, { useCallback, useEffect, useState } from 'react';
import { getBoletosAdmin, reenviarBoleto } from '../../services/boletos';
import { cancelReserva } from '../../services/reservas';
import { togglePasajero } from '../../services/agente';
import BoletoQR from '../../components/BoletoQR';
import { ConfirmPopup } from '../../components/Popup';
import Icon from '../../components/Icon';
import { StatTile, formatoUSD, formatoEntero } from '../../components/charts/Charts';
import useFeedback from '../../hooks/useFeedback';

const FILTROS_ESTADO = [
  { valor: '', etiqueta: 'Todos' },
  { valor: 'activo', etiqueta: 'Por abordar' },
  { valor: 'abordado', etiqueta: 'Abordaron' },
  { valor: 'cancelado', etiqueta: 'Cancelados' }
];

const ESTADO_UI = {
  ACTIVO: { texto: 'Válido · por abordar', icono: 'ticket', clase: 'activo' },
  ABORDADO: { texto: 'Abordó', icono: 'check-circle', clase: 'abordado' },
  CANCELADO: { texto: 'Cancelado', icono: 'ban', clase: 'cancelado' }
};

function fechaLegible(fecha) {
  if (!fecha) return 'Sin fecha';
  const [y, m, d] = String(fecha).split('-').map(Number);
  if (!y || !m || !d) return fecha;
  return new Date(y, m - 1, d).toLocaleDateString('es-EC', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Boletos vendidos.
 *
 * La pestaña anterior "emitía" boletos a mano eligiendo una reserva y un
 * asiento, sin relación con lo que el pasajero tiene en el móvil, y mostraba
 * una tabla de identificadores. El boleto real es la reserva con su QR: es lo
 * que se paga en PayPal, lo que llega por correo y lo que escanea el
 * verificador. Aquí se ve cada boleto como tal —viaje, asientos, pasajero,
 * importe y si ya abordó— y se puede actuar sobre él: ver o reimprimir su QR,
 * marcar el abordaje, reenviarlo por correo o cancelarlo.
 */
export default function AdminBoletos() {
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [estado, setEstado] = useState('');
  const [fecha, setFecha] = useState('');
  const [pagina, setPagina] = useState(1);
  const [qr, setQr] = useState(null);
  const [procesando, setProcesando] = useState(null);
  const [aCancelar, setACancelar] = useState(null);
  const { aviso, mostrarExito, mostrarError } = useFeedback();

  // La búsqueda se lanza al dejar de escribir, no en cada tecla.
  useEffect(() => {
    const t = setTimeout(() => { setBusqueda(q.trim()); setPagina(1); }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const cargar = useCallback(async () => {
    try {
      setCargando(true);
      setError(null);
      setDatos(await getBoletosAdmin({ q: busqueda, estado, fecha, page: pagina, limit: 10 }));
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }, [busqueda, estado, fecha, pagina]);

  useEffect(() => { cargar(); }, [cargar]);

  const accion = async (id, fn, exito) => {
    setProcesando(id);
    try {
      await fn();
      if (exito) mostrarExito(exito.mensaje, exito.titulo);
      await cargar();
    } catch (e) {
      mostrarError(e, 'No se pudo completar la acción');
    } finally {
      setProcesando(null);
    }
  };

  const resumen = datos?.resumen || {};
  const boletos = datos?.data || [];
  const paginacion = datos?.pagination || { page: 1, totalPages: 1, total: 0 };
  const hayFiltros = Boolean(busqueda || estado || fecha);

  return (
    <div className="admin-boletos">
      {aviso && (
        <div className={`admin-feedback admin-feedback--${aviso.variant}`} role="status">
          <strong>{aviso.title}</strong>
          <span>{aviso.message}</span>
        </div>
      )}

      <ConfirmPopup
        open={Boolean(aCancelar)}
        onCancel={() => setACancelar(null)}
        onConfirm={() => {
          const b = aCancelar;
          setACancelar(null);
          void accion(b.id, () => cancelReserva(b.id), { titulo: 'Boleto cancelado', mensaje: `El boleto ${b.codigo} ya no es válido para abordar.` });
        }}
        title="¿Cancelar este boleto?"
        message={aCancelar ? `${aCancelar.pasajero?.nombre || 'Pasajero'} · ${aCancelar.ruta?.from} → ${aCancelar.ruta?.to} · asientos ${aCancelar.asientos.join(', ')}` : ''}
        note="El QR dejará de ser válido y el verificador lo verá como CANCELADO. Si se cobró por PayPal, la devolución se gestiona aparte."
        confirmLabel="Cancelar boleto"
        cancelLabel="Volver"
        destructive
      />

      {qr && (
        <BoletoQR
          reserva={{ id: qr.id, seatNumbers: qr.asientos, ruta: qr.ruta, fecha: qr.fecha, status: qr.status, pricing: { total: qr.total } }}
          onClose={() => setQr(null)}
        />
      )}

      <div className="viz-stats-fila">
        <StatTile destacado icono={<Icon name="ticket" size={14} />} etiqueta="Boletos vendidos" valor={formatoEntero(resumen.boletos)} nota={`${formatoEntero(resumen.asientos)} asientos`} />
        <StatTile icono={<Icon name="hourglass" size={14} />} etiqueta="Por abordar" valor={formatoEntero(resumen.activos)} nota="QR válidos sin escanear" />
        <StatTile icono={<Icon name="user-check" size={14} />} etiqueta="Abordaron" valor={formatoEntero(resumen.abordados)} nota="Verificados en el terminal" />
        <StatTile icono={<Icon name="ban" size={14} />} etiqueta="Cancelados" valor={formatoEntero(resumen.cancelados)} />
        <StatTile icono={<Icon name="banknote" size={14} />} etiqueta="Ingresos" valor={formatoUSD(resumen.ingresos)} nota={hayFiltros ? 'Según los filtros' : 'Boletos activos'} />
      </div>

      <div className="dashboard-section admin-boletos__filtros">
        <label className="admin-boletos__buscar">
          <Icon name="search" size={16} />
          <input
            className="input"
            placeholder="Buscar por pasajero, cédula, correo, ciudad o código"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Buscar boletos"
          />
        </label>
        <div className="viz-segmentado" role="group" aria-label="Estado del boleto">
          {FILTROS_ESTADO.map((f) => (
            <button key={f.valor || 'todos'} type="button" aria-pressed={estado === f.valor} onClick={() => { setEstado(f.valor); setPagina(1); }}>
              {f.etiqueta}
            </button>
          ))}
        </div>
        <label className="admin-boletos__fecha">
          <span>Fecha del viaje</span>
          <input className="input" type="date" value={fecha} onChange={(e) => { setFecha(e.target.value); setPagina(1); }} />
        </label>
        {hayFiltros && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setQ(''); setBusqueda(''); setEstado(''); setFecha(''); setPagina(1); }}>
            Limpiar
          </button>
        )}
      </div>

      {error && <div className="error-message">{error}</div>}

      {cargando && !datos ? (
        <div className="loading-spinner" />
      ) : boletos.length === 0 ? (
        <div className="empty-state"><p>{hayFiltros ? 'Ningún boleto coincide con los filtros.' : 'Todavía no se ha vendido ningún boleto.'}</p></div>
      ) : (
        <div className={`admin-boletos__lista${cargando ? ' is-cargando' : ''}`}>
          {boletos.map((b) => {
            const ui = ESTADO_UI[b.estado] || ESTADO_UI.ACTIVO;
            const ocupado = procesando === b.id;
            return (
              <article key={b.id} className={`boleto-card boleto-card--${ui.clase}`}>
                <div className="boleto-card__talon">
                  <span className="boleto-card__codigo">#{b.codigo}</span>
                  <span className={`boleto-card__estado boleto-card__estado--${ui.clase}`}>
                    <Icon name={ui.icono} size={13} /> {ui.texto}
                  </span>
                  {b.abordaje?.verificadoEn && (
                    <small>
                      {new Date(b.abordaje.verificadoEn).toLocaleString('es-EC', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      {b.abordaje.verificadoPor ? ` · ${b.abordaje.verificadoPor}` : ''}
                    </small>
                  )}
                </div>

                <div className="boleto-card__viaje">
                  <strong className="boleto-card__ruta">
                    {b.ruta?.from || '?'} <Icon name="arrow-right" size={14} /> {b.ruta?.to || '?'}
                  </strong>
                  <span className="boleto-card__cuando">
                    <Icon name="clock" size={13} /> {fechaLegible(b.fecha)}{b.horaSalida ? ` · ${b.horaSalida}` : ''}
                  </span>
                  <span className="boleto-card__asientos">
                    {b.asientos.map((n) => <span key={n} className="boleto-card__asiento">{n}</span>)}
                  </span>
                  <span className="boleto-card__pasajero">
                    <Icon name="user" size={13} /> {b.pasajero?.nombre || 'Pasajero'}
                    {b.pasajero?.documento && <small> · {b.pasajero.documento}</small>}
                  </span>
                </div>

                <div className="boleto-card__cierre">
                  <span className="boleto-card__total">
                    {formatoUSD(b.total)}
                    {b.descuento > 0 && <small>−{b.descuento} %</small>}
                  </span>
                  <div className="boleto-card__acciones">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQr(b)}>
                      <Icon name="qr" size={14} /> QR
                    </button>
                    {b.estado !== 'CANCELADO' && b.ruta?.id && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={ocupado}
                        onClick={() => accion(
                          b.id,
                          () => togglePasajero(b.ruta.id, b.id, b.estado !== 'ABORDADO'),
                          { titulo: 'Abordaje actualizado', mensaje: b.estado === 'ABORDADO' ? 'Se desmarcó el abordaje.' : 'El pasajero quedó marcado a bordo.' }
                        )}
                      >
                        <Icon name={b.estado === 'ABORDADO' ? 'undo' : 'user-check'} size={14} /> {b.estado === 'ABORDADO' ? 'Desmarcar' : 'Abordó'}
                      </button>
                    )}
                    {b.estado !== 'CANCELADO' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={ocupado || !b.pasajero?.email}
                        title={b.pasajero?.email ? `Enviar a ${b.pasajero.email}` : 'El pasajero no tiene correo'}
                        onClick={() => accion(b.id, () => reenviarBoleto(b.id), { titulo: 'Boleto reenviado', mensaje: `Se envió a ${b.pasajero?.email}.` })}
                      >
                        <Icon name="mail" size={14} /> Reenviar
                      </button>
                    )}
                    {b.estado === 'ACTIVO' && (
                      <button type="button" className="btn btn-ghost btn-sm boleto-card__cancelar" disabled={ocupado} onClick={() => setACancelar(b)}>
                        <Icon name="ban" size={14} /> Cancelar
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {paginacion.totalPages > 1 && (
        <div className="pagination">
          <button disabled={paginacion.page <= 1} onClick={() => setPagina((p) => p - 1)}>Anterior</button>
          <span>Página {paginacion.page} de {paginacion.totalPages} · {formatoEntero(paginacion.total)} boletos</span>
          <button disabled={paginacion.page >= paginacion.totalPages} onClick={() => setPagina((p) => p + 1)}>Siguiente</button>
        </div>
      )}
    </div>
  );
}
