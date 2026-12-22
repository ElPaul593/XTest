import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getUserReservations, cancelReserva } from '../services/reservas';
import { reenviarBoletoCorreo } from '../services/boletos';
import { getRutas } from '../services/rutas';
import BusSeatSelector from '../components/BusSeatSelector';
import BoletoQR from '../components/BoletoQR';
import Popup, { AlertPopup, ConfirmPopup } from '../components/Popup';
import useFeedback from '../hooks/useFeedback';
import Icon from '../components/Icon';

function getTodayInEcuador() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Guayaquil',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getUpcomingDepartures(route, today) {
  return Array.isArray(route?.salidas)
    ? route.salidas.filter((departure) => (
      departure?.activo !== false
      && /^\d{4}-\d{2}-\d{2}$/.test(departure.fecha || '')
      && departure.fecha >= today
      && departure.horaSalida
    ))
    : [];
}

function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .trim();
}

/**
 * Dashboard del USUARIO: "Mis Reservas".
 * La administración vive en /admin (protegida por rol). Aquí ya no hay listas
 * de cédulas hardcodeadas: el acceso se controla por sesión/rol en las rutas.
 */
export default function Dashboard() {
  const navigate = useNavigate();
  const token = localStorage.getItem('token');

  const [reservas, setReservas] = useState([]);
  const [resLoading, setResLoading] = useState(true);
  const [resError, setResError] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');

  const [showQuickReserve, setShowQuickReserve] = useState(false);
  const [rutas, setRutas] = useState([]);
  const [rutaBusqueda, setRutaBusqueda] = useState('');
  const [selectedRuta, setSelectedRuta] = useState('');
  const [selectedFecha, setSelectedFecha] = useState('');
  const [showSeatSelector, setShowSeatSelector] = useState(false);
  const [qrReserva, setQrReserva] = useState(null);
  const [reenviandoBoletoId, setReenviandoBoletoId] = useState(null);

  // Cancelación de reserva pendiente de confirmar: { reserva, enCurso, error }
  const [cancelacion, setCancelacion] = useState(null);

  const { aviso, mostrarExito, mostrarError, cerrarAviso } = useFeedback();

  const today = getTodayInEcuador();

  const loadReservas = useCallback(async () => {
    try {
      setResLoading(true);
      setResError(null);
      const response = await getUserReservations(page, 10, { fechaDesde, fechaHasta });
      setReservas(response.data || []);
      setTotalPages(response.pagination?.totalPages || 1);
    } catch (err) {
      console.error('Error cargando reservas:', err);
      setResError('No se pudieron cargar tus reservas.');
    } finally {
      setResLoading(false);
    }
  }, [page, fechaDesde, fechaHasta]);

  const loadRutasData = useCallback(async () => {
    try {
      const response = await getRutas();
      setRutas(Array.isArray(response) ? response : response.data || []);
    } catch (e) {
      console.error('Error loading rutas:', e);
    }
  }, []);

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    loadReservas();
    loadRutasData();
  }, [token, page, navigate, loadReservas, loadRutasData]);

  /** Abre la confirmación de cancelación (antes era `window.confirm`). */
  const pedirCancelacion = (reserva) => {
    setCancelacion({ reserva, enCurso: false, error: null });
  };

  const confirmarCancelacion = async () => {
    if (!cancelacion) return;

    const id = cancelacion.reserva._id || cancelacion.reserva.id;

    try {
      setCancelacion((prev) => ({ ...prev, enCurso: true, error: null }));
      await cancelReserva(id);

      setCancelacion(null);
      loadReservas();
      mostrarExito('La reserva ha quedado cancelada y el asiento vuelve a estar disponible.', 'Reserva cancelada');
    } catch (err) {
      setCancelacion((prev) => ({ ...prev, enCurso: false, error: err.message }));
    }
  };

  const handleReenviarBoletoReserva = async (reserva) => {
    const reservaId = reserva._id || reserva.id;
    if (!reservaId || reenviandoBoletoId) return;

    setReenviandoBoletoId(String(reservaId));
    try {
      const response = await reenviarBoletoCorreo(reservaId);
      if (response.data?.ok) {
        mostrarExito('El boleto fue enviado al correo asociado a tu cuenta.', 'Boleto enviado');
      } else {
        mostrarError('No se pudo enviar el boleto. Inténtalo nuevamente más tarde.', 'Error de envío');
      }
    } catch {
      mostrarError('No se pudo enviar el boleto. Inténtalo nuevamente más tarde.', 'Error de envío');
    } finally {
      setReenviandoBoletoId(null);
    }
  };

  const handleStartSeatSelection = () => {
    const salidaSeleccionada = salidasDisponibles.some((salida) => salida.fecha === selectedFecha);
    if (!selectedRuta || !salidaSeleccionada) {
      mostrarError('Selecciona una ruta y una fecha antes de continuar.', 'Faltan datos');
      return;
    }
    setShowSeatSelector(true);
  };

  const rutasConSalidasDisponibles = rutas.filter(
    (ruta) => getUpcomingDepartures(ruta, today).length > 0
  );

  const rutasSugeridas = rutaBusqueda.trim()
    ? rutasConSalidasDisponibles.filter((ruta) => {
      const busqueda = normalizeSearchText(rutaBusqueda);
      return normalizeSearchText(`${ruta.from} ${ruta.to}`).includes(busqueda);
    }).slice(0, 6)
    : [];

  const salidasDisponibles = (() => {
    const ruta = rutas.find((item) => String(item._id || item.id) === String(selectedRuta));
    return getUpcomingDepartures(ruta, today);
  })();

  const seleccionarRutaRapida = (rutaId) => {
    setSelectedRuta(rutaId);
    setRutaBusqueda('');
    const ruta = rutas.find((item) => String(item._id || item.id) === String(rutaId));
    const salidas = getUpcomingDepartures(ruta, today);
    setSelectedFecha(salidas[0]?.fecha || '');
  };

  const closeSeatModals = () => {
    setShowSeatSelector(false);
    setShowQuickReserve(false);
  };

  if (!token) return null;

  const reservasActivas = reservas.filter(r => r.status !== 'cancelled' && !r.isQuickReservation);

  return (
    <div className="dashboard-container">
      <div className="container">
        <div className="dashboard-header">
          <h1>Mis Reservas</h1>
          <p>Gestiona tus reservas de viaje</p>
        </div>

        {/* Antes: banner con degradado verde en línea, fuera de la paleta. */}
        <div className="quick-action">
          <div>
            <h3>¿Quieres hacer una nueva reserva?</h3>
            <p>Elige ruta y fecha y selecciona tu asiento en el mapa del bus.</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setShowQuickReserve(true)}>
            <Icon name="bus" size={18} /> Reserva rápida
          </button>
        </div>

        {/* Antes era un div con fondo blanco y `zIndex: 1000` en línea: el mismo
            valor que la barra superior, que por eso quedaba por encima del
            diálogo (#32BUG). Ahora usa la ventana emergente común, que se monta
            con un portal en la capa de modales. */}
        <Popup
          open={showQuickReserve && !showSeatSelector}
          onClose={() => setShowQuickReserve(false)}
          title="Reserva rápida"
          subtitle="Elige la ruta y el día del viaje."
          icon="bus"
        >
          <div className="field qr-route-search">
            <label htmlFor="qr-buscar-ruta">Buscar ruta por ciudad</label>
            <input
              id="qr-buscar-ruta"
              className="input"
              type="search"
              value={rutaBusqueda}
              onChange={(event) => setRutaBusqueda(event.target.value)}
              placeholder="Escribe una ciudad, por ejemplo Ambato"
              autoComplete="off"
              aria-controls="qr-rutas-sugeridas"
            />
            {rutaBusqueda.trim() && (
              <div id="qr-rutas-sugeridas" className="qr-route-suggestions">
                {rutasSugeridas.length > 0 ? rutasSugeridas.map((ruta) => {
                  const rutaId = String(ruta._id || ruta.id);
                  return (
                    <button
                      key={rutaId}
                      type="button"
                      className="qr-route-suggestion"
                      aria-label={`Seleccionar ruta ${ruta.from} a ${ruta.to}`}
                      onClick={() => seleccionarRutaRapida(rutaId)}
                    >
                      <span>{ruta.from} → {ruta.to}</span>
                      <small>${ruta.price}</small>
                    </button>
                  );
                }) : (
                  <p className="qr-route-no-results">No hay rutas futuras que coincidan.</p>
                )}
              </div>
            )}
          </div>
          <div className="field">
            <label htmlFor="qr-ruta">Ruta</label>
            <select
              id="qr-ruta"
              className="input"
              value={selectedRuta}
              onChange={e => seleccionarRutaRapida(e.target.value)}
            >
              <option value="">— Elige una ruta —</option>
              {rutasConSalidasDisponibles.map(r => (
                <option key={r._id || r.id} value={r._id || r.id}>
                  {r.from} → {r.to} (${r.price})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="qr-fecha">Salida disponible</label>
            <select
              id="qr-fecha"
              className="input"
              value={selectedFecha}
              onChange={e => setSelectedFecha(e.target.value)}
              disabled={!selectedRuta || salidasDisponibles.length === 0}
            >
              <option value="">
                {selectedRuta ? '— Elige una salida —' : '— Primero elige una ruta —'}
              </option>
              {salidasDisponibles.map((salida) => (
                <option key={`${salida.fecha}-${salida.horaSalida}`} value={salida.fecha}>
                  {new Date(`${salida.fecha}T00:00:00`).toLocaleDateString('es-EC', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric'
                  })} · {salida.horaSalida}
                </option>
              ))}
            </select>
            {selectedRuta && salidasDisponibles.length === 0 && (
              <small>Esta ruta no tiene salidas futuras disponibles.</small>
            )}
          </div>
          <div className="popup-footer">
            <button type="button" className="btn btn-secondary" onClick={() => setShowQuickReserve(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleStartSeatSelection}
              disabled={!selectedRuta || !selectedFecha}
            >
              Ver asientos disponibles
            </button>
          </div>
        </Popup>

        {/* zIndex 2000: por encima de la barra superior (1000). Con 1000 empataban
            y la barra se pintaba encima del selector (#32BUG). */}
        {showSeatSelector && (
          <div className="modal-overlay" style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '20px' }}>
            <div style={{ maxWidth: '760px', width: '100%', maxHeight: '90vh', overflow: 'auto', borderRadius: '28px' }}>
              <BusSeatSelector
                rutaId={selectedRuta ? String(selectedRuta) : ''}
                fecha={selectedFecha}
                onClose={closeSeatModals}
              />
            </div>
          </div>
        )}

        {qrReserva && <BoletoQR reserva={qrReserva} onClose={() => setQrReserva(null)} />}

        <div className="dashboard-section">
          <div className="reservas-date-filter" aria-label="Filtrar reservas por fecha de viaje">
            <span className="reservas-date-filter-title">Filtrar por fecha de viaje</span>
            <label>
              <span>Desde</span>
              <input
                type="date"
                value={fechaDesde}
                max={fechaHasta || undefined}
                onChange={(event) => {
                  setFechaDesde(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label>
              <span>Hasta</span>
              <input
                type="date"
                value={fechaHasta}
                min={fechaDesde || undefined}
                onChange={(event) => {
                  setFechaHasta(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            {(fechaDesde || fechaHasta) && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setFechaDesde('');
                  setFechaHasta('');
                  setPage(1);
                }}
              >
                Mostrar todas
              </button>
            )}
          </div>
          {resLoading ? (
            <div className="loading-spinner"></div>
          ) : resError ? (
            <p className="error-message">{resError}</p>
          ) : reservasActivas.length === 0 ? (
            <div className="empty-state">
              <p>
                {fechaDesde || fechaHasta
                  ? 'No hay reservas para las fechas de viaje seleccionadas.'
                  : 'No tienes reservas activas. ¡Haz una reserva rápida arriba!'}
              </p>
            </div>
          ) : (
            <div className="reservas-grid">
              {reservasActivas.map((reserva) => (
                <div key={reserva._id || reserva.id} className="boleto-card">
                  <div className="boleto-header">
                    <div className="route">
                      <span className="origen">{reserva.ruta?.from || 'Origen'}</span>
                      <span className="arrow"><Icon name="arrow-right" size={16} /></span>
                      <span className="destino">{reserva.ruta?.to || 'Destino'}</span>
                    </div>
                    <div className="precioStatus">
                      <span className={`status-badge ${reserva.status}`}>{reserva.status === 'reserved' ? 'Confirmada' : reserva.status}</span>
                    </div>
                  </div>
                  <div className="boleto-info">
                    <div className="info-item">
                      <span className="label">Asiento(s):</span>
                      <span className="value">
                        {Array.isArray(reserva.seatNumbers) && reserva.seatNumbers.length > 0
                          ? [...new Set(reserva.seatNumbers)].join(', ')
                          : `#${reserva.seatNumber}`}
                      </span>
                    </div>
                    <div className="info-item">
                      <span className="label">Precio:</span>
                      <span className="value">
                        {reserva.pricing?.total
                          ? `$${Number(reserva.pricing.total).toFixed(2)}`
                          : reserva.precio?.totalPagar
                            ? `$${Number(reserva.precio.totalPagar).toFixed(2)}`
                            : `$${reserva.ruta?.price || '0.00'}`}
                      </span>
                    </div>
                    <div className="info-item">
                      <span className="label">Duración:</span>
                      <span className="value">{reserva.ruta?.duration}</span>
                    </div>
                    <div className="info-item">
                      <span className="label">Fecha del viaje:</span>
                      <span className="value">{reserva.fecha || 'No especificada'}</span>
                    </div>
                    <div className="info-item">
                      <span className="label">Fecha de compra:</span>
                      <span className="value">{new Date(reserva.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="boleto-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setQrReserva(reserva)}
                      style={{ marginTop: '10px' }}
                    >
                      <Icon name="qr" size={16} /> Ver QR
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleReenviarBoletoReserva(reserva)}
                      disabled={reenviandoBoletoId === String(reserva._id || reserva.id)}
                      style={{ marginTop: '10px' }}
                    >
                      {reenviandoBoletoId === String(reserva._id || reserva.id)
                        ? 'Enviando boleto...'
                        : 'Reenviar boleto por correo'}
                    </button>
                    <button
                      className="btn btn-danger"
                      onClick={() => pedirCancelacion(reserva)}
                      style={{ marginTop: '10px' }}
                    >
                      Cancelar Reserva
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div className="pagination">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Anterior</button>
              <span>Página {page} de {totalPages}</span>
              <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Siguiente</button>
            </div>
          )}
        </div>
      </div>

      {/* Confirmación de cancelación de reserva */}
      <ConfirmPopup
        open={!!cancelacion}
        onCancel={() => setCancelacion(null)}
        onConfirm={confirmarCancelacion}
        title="¿Cancelar esta reserva?"
        message={
          cancelacion
            ? `Ruta ${cancelacion.reserva.ruta?.from || '—'} → ${cancelacion.reserva.ruta?.to || '—'}, fecha ${cancelacion.reserva.fecha || '—'}.`
            : ''
        }
        note="Importante: no se realizará ninguna devolución de dinero. El asiento volverá a estar disponible para otros viajeros y la reserva se conservará en tu historial como cancelada."
        confirmLabel="Sí, cancelar"
        cancelLabel="Mantener reserva"
        destructive
        loading={!!cancelacion?.enCurso}
        error={cancelacion?.error}
      />

      {/* Avisos de resultado */}
      <AlertPopup
        open={!!aviso}
        variant={aviso?.variant}
        title={aviso?.title}
        message={aviso?.message}
        onClose={cerrarAviso}
      />
    </div>
  );
}
