import React, { useCallback, useEffect, useRef, useState } from 'react';
import QrScanner from '../components/QrScanner';
import BusEstado from '../components/BusEstado';
import { isVerificador, isAdmin } from '../services/session';
import { getRutasAsignadas, getViaje, verificarBoleto, togglePasajero } from '../services/agente';
import { AlertPopup } from '../components/Popup';
import Icon from '../components/Icon';

const RESULTADO_UI = {
  VERIFICADO: { titulo: 'Boleto válido · puede abordar', icono: 'check-circle', clase: 'ok' },
  YA_VERIFICADO: { titulo: 'Este boleto ya se usó', icono: 'alert', clase: 'aviso' },
  CANCELADO: { titulo: 'Boleto cancelado · no puede abordar', icono: 'ban', clase: 'error' },
  ERROR: { titulo: 'No válido', icono: 'x-circle', clase: 'error' }
};

const REFRESCO_MS = 20000;

/**
 * Control de abordaje: Verificador, Agente de Turismo y Administrador.
 *
 * El VERIFICADOR es el rol del personal en el terminal. Su trabajo es escanear
 * el QR del boleto de cada pasajero; además de saber si el boleto vale, necesita
 * ver el bus: cuándo sale, cuántos subieron, cuántos faltan y quién ocupa cada
 * asiento. Antes este rol solo podía mirar las rutas y no podía escanear.
 *
 * El resultado del escaneo se muestra en la página (no en una ventana que hay
 * que cerrar) y, debajo, el estado del bus de ese viaje, que se refresca solo.
 */
export default function Agente() {
  const verificador = isVerificador();
  const admin = isAdmin();
  const [rutas, setRutas] = useState([]);
  const [fallback, setFallback] = useState(false);
  const [loadingRutas, setLoadingRutas] = useState(true);
  const [errorRutas, setErrorRutas] = useState(null);
  const [filtroRutas, setFiltroRutas] = useState('');

  const [viajeSel, setViajeSel] = useState(null); // { rutaId, fecha }
  const [viaje, setViaje] = useState(null);
  const [cargandoViaje, setCargandoViaje] = useState(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [popupMessage, setPopupMessage] = useState(null);
  const estadoRef = useRef(null);

  const loadRutas = useCallback(async () => {
    try {
      setLoadingRutas(true);
      setErrorRutas(null);
      const data = await getRutasAsignadas();
      setRutas(data.rutas || []);
      setFallback(!!data.fallback);
    } catch (e) {
      setErrorRutas(e.message);
    } finally {
      setLoadingRutas(false);
    }
  }, []);

  useEffect(() => { loadRutas(); }, [loadRutas]);

  const cargarViaje = useCallback(async (sel, { silencioso = false } = {}) => {
    if (!sel?.rutaId) return;
    try {
      if (!silencioso) setCargandoViaje(true);
      setViaje(await getViaje(sel.rutaId, sel.fecha));
    } catch (e) {
      if (!silencioso) setPopupMessage({ title: 'No se pudo cargar el bus', message: e.message, variant: 'error' });
    } finally {
      if (!silencioso) setCargandoViaje(false);
    }
  }, []);

  // Refresco automático del bus abierto (otros verificadores también escanean).
  useEffect(() => {
    if (!viajeSel) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') cargarViaje(viajeSel, { silencioso: true });
    }, REFRESCO_MS);
    return () => clearInterval(id);
  }, [viajeSel, cargarViaje]);

  const abrirViaje = useCallback((rutaId, fecha) => {
    const sel = { rutaId, fecha: fecha || undefined };
    setViajeSel(sel);
    cargarViaje(sel);
  }, [cargarViaje]);

  const handleVerificar = useCallback(async (codigo) => {
    const value = String(codigo || '').trim();
    if (!value) return;
    try {
      setVerifying(true);
      const result = await verificarBoleto(value);
      setScanResult(result);
      setScannerOpen(false);
      setManualCode('');
      if (result.viaje) {
        setViaje(result.viaje);
        setViajeSel({ rutaId: result.viaje.ruta.id, fecha: result.viaje.fecha });
      }
      loadRutas();
      setTimeout(() => estadoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    } catch (e) {
      setScanResult({ estado: 'ERROR', mensaje: e.message });
    } finally {
      setVerifying(false);
    }
  }, [loadRutas]);

  const handleToggle = useCallback(async (reservaId, nextVerified) => {
    if (!viajeSel?.rutaId) return;
    try {
      await togglePasajero(viajeSel.rutaId, reservaId, nextVerified);
      await cargarViaje(viajeSel, { silencioso: true });
      loadRutas();
    } catch (e) {
      setPopupMessage({ title: 'No se pudo actualizar el abordaje', message: e.message, variant: 'error' });
    }
  }, [viajeSel, cargarViaje, loadRutas]);

  const rutasFiltradas = rutas
    .filter((r) => {
      const q = filtroRutas.trim().toLowerCase();
      return !q || `${r.from} ${r.to}`.toLowerCase().includes(q);
    })
    // Primero las que salen hoy, luego por fecha de la próxima salida.
    .sort((a, b) => {
      const ka = a.proximaSalida ? `${a.proximaSalida.esHoy ? 0 : 1}${a.proximaSalida.fecha}${a.proximaSalida.horaSalida}` : '9';
      const kb = b.proximaSalida ? `${b.proximaSalida.esHoy ? 0 : 1}${b.proximaSalida.fecha}${b.proximaSalida.horaSalida}` : '9';
      return ka.localeCompare(kb);
    });

  const ui = scanResult ? (RESULTADO_UI[scanResult.estado] || RESULTADO_UI.ERROR) : null;
  const rol = admin ? 'Administrador' : verificador ? 'Verificador' : 'Agente de turismo';

  return (
    <main className="verificador">
      <AlertPopup
        open={Boolean(popupMessage)}
        onClose={() => setPopupMessage(null)}
        title={popupMessage?.title}
        message={popupMessage?.message}
        variant={popupMessage?.variant}
      />

      <header className="verificador__head">
        <h1><Icon name="qr" size={24} /> Verificación de boletos</h1>
        <p>{rol} · escanea el QR del pasajero y controla el abordaje del bus</p>
      </header>

      {/* ── Escaneo ─────────────────────────────────────────────── */}
      <section className="verificador__card verificador__scan">
        <div className="verificador__scan-acciones">
          <button
            type="button"
            className={`btn ${scannerOpen ? 'btn-secondary' : 'btn-primary'} verificador__camara`}
            onClick={() => setScannerOpen((v) => !v)}
          >
            <Icon name="camera" size={18} /> {scannerOpen ? 'Detener cámara' : 'Escanear QR con la cámara'}
          </button>
          <div className="verificador__manual">
            <input
              className="input"
              placeholder="…o pega el contenido del QR / código del boleto"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleVerificar(manualCode)}
              aria-label="Código del boleto"
            />
            <button
              type="button"
              className="btn btn-secondary"
              disabled={verifying || !manualCode.trim()}
              onClick={() => handleVerificar(manualCode)}
            >
              {verifying ? 'Verificando…' : 'Verificar'}
            </button>
          </div>
        </div>
        {scannerOpen && <QrScanner active={scannerOpen} onScan={handleVerificar} />}
      </section>

      {/* ── Resultado del escaneo ───────────────────────────────── */}
      {scanResult && ui && (
        <section className={`verificador__resultado verificador__resultado--${ui.clase}`} role="status" aria-live="assertive">
          <span className="verificador__resultado-icono"><Icon name={ui.icono} size={40} /></span>
          <div className="verificador__resultado-texto">
            <h2>{ui.titulo}</h2>
            <p>{scanResult.mensaje}</p>
            {scanResult.pasajero && (
              <dl>
                <div><dt>Pasajero</dt><dd>{scanResult.pasajero}</dd></div>
                {scanResult.cedula && <div><dt>Documento</dt><dd>{scanResult.cedula}</dd></div>}
                {scanResult.ruta && <div><dt>Ruta</dt><dd>{scanResult.ruta.from} → {scanResult.ruta.to}</dd></div>}
                <div><dt>Asiento(s)</dt><dd>{(scanResult.asientos || []).join(', ') || '—'}</dd></div>
                {scanResult.fechaViaje && <div><dt>Viaje</dt><dd>{scanResult.fechaViaje}{scanResult.horaSalida ? ` · ${scanResult.horaSalida}` : ''}</dd></div>}
              </dl>
            )}
            {scanResult.avisoFecha && <p className="verificador__nota"><Icon name="alert" size={14} /> {scanResult.avisoFecha}</p>}
            {scanResult.pertenece === false && scanResult.ruta && (
              <p className="verificador__nota"><Icon name="alert" size={14} /> Esta ruta no está entre tus rutas asignadas.</p>
            )}
          </div>
          <div className="verificador__resultado-acciones">
            <button type="button" className="btn btn-primary" onClick={() => { setScanResult(null); setScannerOpen(true); }}>
              <Icon name="qr" size={16} /> Escanear otro
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setScanResult(null)}>Cerrar</button>
          </div>
        </section>
      )}

      {/* ── Estado del bus (debajo del resultado) ──────────────── */}
      <div ref={estadoRef}>
        {viaje && (
          <BusEstado
            viaje={viaje}
            cargando={cargandoViaje}
            onToggle={handleToggle}
            onRefresh={() => cargarViaje(viajeSel)}
            onFechaChange={(fecha) => abrirViaje(viaje.ruta.id, fecha)}
          />
        )}
      </div>

      {/* ── Rutas asignadas ─────────────────────────────────────── */}
      <section className="verificador__card">
        <div className="verificador__rutas-head">
          <h2>{fallback || admin ? 'Rutas' : 'Mis rutas asignadas'}</h2>
          <input
            className="input"
            placeholder="Filtrar por ciudad…"
            value={filtroRutas}
            onChange={(e) => setFiltroRutas(e.target.value)}
            aria-label="Filtrar rutas"
          />
        </div>
        {fallback && (
          <div className="verificador__info">
            Aún no tienes rutas asignadas: se muestran todas. Un administrador puede asignarte rutas en Panel admin → Verificadores.
          </div>
        )}
        {loadingRutas ? (
          <p className="verificador__muted">Cargando rutas…</p>
        ) : errorRutas ? (
          <div className="error-message">{errorRutas}</div>
        ) : rutasFiltradas.length === 0 ? (
          <p className="verificador__muted">No hay rutas.</p>
        ) : (
          <div className="verificador__rutas">
            {rutasFiltradas.slice(0, 60).map((r) => {
              const prox = r.proximaSalida;
              const activa = viaje?.ruta?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => abrirViaje(r.id, prox?.fecha)}
                  className={`verificador__ruta${activa ? ' is-activa' : ''}${prox?.esHoy ? ' is-hoy' : ''}`}
                >
                  <strong>{r.from} <Icon name="arrow-right" size={13} /> {r.to}</strong>
                  <span className="verificador__ruta-salida">
                    <Icon name="clock" size={12} />
                    {prox ? `${prox.esHoy ? 'Hoy' : prox.fecha} · ${prox.horaSalida}` : 'Sin salidas próximas'}
                  </span>
                  {prox && (
                    <span className="verificador__ruta-badges">
                      <span><Icon name="users" size={11} /> {prox.reservas} boletos</span>
                      <span className="ok"><Icon name="check" size={11} /> {prox.verificados}</span>
                      <span className="pend"><Icon name="hourglass" size={11} /> {prox.reservas - prox.verificados}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
