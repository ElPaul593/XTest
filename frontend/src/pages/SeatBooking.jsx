import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getCurrentUser } from '../services/users';
import { getRutas } from '../services/rutas';
import BusSeatSelector from '../components/BusSeatSelector';
import TripSidePanel from '../components/TripSidePanel';
import { capturarPago } from '../services/pagos';
import { reenviarBoletoCorreo } from '../services/boletos';
import { getFechaHoyEcuador, getFutureDepartures } from '../utils/bookingDates';
import './SeatBooking.css';
import { AlertPopup } from '../components/Popup';
import Icon from '../components/Icon';

const SeatBooking = () => {
    const navigate = useNavigate();
    // Desde "Comprar boletos" llegan la ruta y la fecha ya elegidas
    const [searchParams] = useSearchParams();
    const rutaInicial = searchParams.get('ruta') || '';
    const fechaInicial = searchParams.get('fecha') || '';
    const horaInicial = searchParams.get('hora') || '';
    const vieneDeCompra = Boolean(rutaInicial && fechaInicial);
    // Al volver de PayPal llegan la orden y cómo terminó
    const ordenPayPal = searchParams.get('orden');
    const estadoPayPal = searchParams.get('estado');
    const [resultadoPago, setResultadoPago] = useState(
        ordenPayPal
            ? { estado: estadoPayPal === 'aprobada' ? 'procesando' : 'cancelado' }
            : null
    );
    const [user, setUser] = useState(null);
    const [rutas, setRutas] = useState([]);
    const [selectedRuta, setSelectedRuta] = useState(rutaInicial);
    const [selectedFecha, setSelectedFecha] = useState(fechaInicial);
    const [selectedHora, setSelectedHora] = useState(horaInicial);
    const [loading, setLoading] = useState(false);
    const [ahora, setAhora] = useState(() => new Date());
    const [error, setError] = useState(null);
    const [showSelector, setShowSelector] = useState(vieneDeCompra);
    const [popupMessage, setPopupMessage] = useState(null);

    const token = localStorage.getItem('token');

    useEffect(() => {
        if (!token) {
            navigate('/login');
            return;
        }
        void loadRutas();
        void loadUser();
    }, [token, navigate]);

    useEffect(() => {
        const timer = setInterval(() => setAhora(new Date()), 15000);
        return () => clearInterval(timer);
    }, []);

    const loadUser = async () => {
        try {
            const userData = await getCurrentUser();
            setUser(userData);
        } catch (e) {
            console.warn("User not logged in or error:", e);
        }
    };

    const loadRutas = async () => {
        setLoading(true);
        setError(null);
        try {
            const response = await getRutas();
            setRutas(Array.isArray(response) ? response : response.data || []);
        } catch (err) {
            setError('Error al cargar rutas: ' + err.message);
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!ordenPayPal || estadoPayPal !== 'aprobada') return;
        capturarPago(ordenPayPal)
            .then((pago) => setResultadoPago({
                    estado: pago.enRevision ? 'revision' : 'pagado',
                    asientos: pago.asientos,
                    total: pago.cobro?.valor,
                    reservaId: pago.reservaId,
                    boletoCorreoEnviado: pago.boletoCorreo?.enviado,
                    reenviandoCorreo: false,
                    correoReenvioFallido: false
            }))
            .catch((err) => setResultadoPago({ estado: 'error', mensaje: err.message }));
    }, [ordenPayPal, estadoPayPal]);

    const handleReenviarBoleto = async () => {
        if (!resultadoPago?.reservaId || resultadoPago.reenviandoCorreo) return;
        setResultadoPago((actual) => ({ ...actual, reenviandoCorreo: true }));
        try {
            const response = await reenviarBoletoCorreo(resultadoPago.reservaId);
            setResultadoPago((actual) => ({
                ...actual,
                reenviandoCorreo: false,
                boletoCorreoEnviado: response.data?.ok === true,
                correoReenvioFallido: response.data?.ok !== true
            }));
        } catch {
            setResultadoPago((actual) => ({
                ...actual,
                reenviandoCorreo: false,
                correoReenvioFallido: true
            }));
        }
    };

    const today = getFechaHoyEcuador(ahora);
    const rutasDisponibles = rutas.filter((ruta) =>
        getFutureDepartures(ruta.salidas, selectedFecha, ahora).length > 0
    );
    const rutaSeleccionada = rutas.find((ruta) => (ruta._id || ruta.id) === selectedRuta);
    const salidasSeleccionadas = getFutureDepartures(rutaSeleccionada?.salidas, selectedFecha, ahora);
    const salidaSeleccionada = selectedHora
        ? salidasSeleccionadas.find((salida) => salida.horaSalida === selectedHora)
        : salidasSeleccionadas[0];

    const handleReservarClick = () => {
        if (!selectedRuta || !selectedFecha) {
            /**
             * #33BUG — Avisos con el diálogo nativo del navegador en lugar de una ventana
             * emergente de la aplicación.
             *
             * Esta pantalla usa 1 llamada nativa. Un `alert` de validación cuando falta ruta o fecha.
             *
             * Tres problemas concretos:
             *
             *  1. `alert()` y `confirm()` bloquean el hilo principal: mientras el diálogo
             *     está abierto, React no puede repintar ni se ejecutan los temporizadores.
             *     En las pantallas de asientos eso congela el contador del hold.
             *  2. El navegador los pinta con su propio estilo, ajeno al negro + amarillo del
             *     proyecto, y antepone el dominio ("localhost:3000 dice…").
             *  3. No admiten formato ni contenido enriquecido, así que los mensajes largos
             *     se apelmazan y los saltos de línea con `\n` se ven de forma distinta en
             *     cada navegador.
             *
             * Sustitución disponible: `components/Popup.jsx` (`AlertPopup` para avisar,
             * `ConfirmPopup` para confirmar) junto al hook `hooks/useFeedback.js`. Se
             * renderizan con `createPortal` sobre `document.body` y en la capa `--z-modal`,
             * por encima del navbar fijo. Ya están aplicados en `LoginForm`, `Profile`,
             * `Dashboard` y `admin/AdminUsers` y pueden servir de referencia.
             *
             * NO se corrige aquí por indicación expresa: solo se documenta.
             */
            setPopupMessage({
                title: 'Faltan datos',
                message: 'Por favor selecciona una ruta y una salida programada primero.',
                variant: 'warning'
            });
            return;
        }
        const salidasVigentes = getFutureDepartures(rutaSeleccionada?.salidas, selectedFecha, new Date());
        const salidaVigente = selectedHora
            ? salidasVigentes.find((salida) => salida.horaSalida === selectedHora)
            : salidasVigentes[0];
        if (!salidaVigente) {
            setPopupMessage({
                title: 'Salida no disponible',
                message: 'Selecciona una ruta y una salida futura activa para la fecha elegida.',
                variant: 'warning'
            });
            return;
        }
        setShowSelector(true);
    };

    if (!token) return null;

    if (resultadoPago) {
        const mensajes = {
            procesando: ['Confirmando tu pago...', 'No cierres esta ventana.'],
            pagado: [
                '¡Pago confirmado!',
                `Asientos ${resultadoPago.asientos?.join(', ')} · Total $${resultadoPago.total}. ${
                    resultadoPago.boletoCorreoEnviado
                        ? 'El boleto fue enviado al correo asociado a tu cuenta.'
                        : resultadoPago.correoReenvioFallido
                            ? 'No se pudo reenviar el boleto. Inténtalo nuevamente más tarde.'
                            : 'No pudimos enviar el boleto por correo. Puedes intentar reenviarlo.'
                }`
            ],
            revision: ['Tu pago está en revisión', 'Un administrador lo revisará; tus asientos siguen apartados.'],
            cancelado: ['Pago cancelado', 'No se realizó ningún cobro.'],
            error: ['No pudimos confirmar el pago', resultadoPago.mensaje]
        };
        const [titulo, detalle] = mensajes[resultadoPago.estado];

        return (
            <div className="seat-booking-page">
                <AlertPopup
                    open={Boolean(popupMessage)}
                    onClose={() => setPopupMessage(null)}
                    title={popupMessage?.title}
                    message={popupMessage?.message}
                    variant={popupMessage?.variant}
                />
                <div className="booking-header">
                    <h1>{titulo}</h1>
                    <p>{detalle}</p>
                </div>
                {resultadoPago.estado !== 'procesando' && (
                    <div className="action-section">
                        {resultadoPago.estado === 'pagado' && (
                            <button
                                className="btn btn-primary"
                                onClick={handleReenviarBoleto}
                                disabled={resultadoPago.reenviandoCorreo || !resultadoPago.reservaId}
                            >
                                {resultadoPago.reenviandoCorreo
                                    ? 'Enviando boleto...'
                                    : resultadoPago.boletoCorreoEnviado
                                        ? 'Reenviar boleto por correo'
                                        : 'Intentar envío del boleto'}
                            </button>
                        )}
                        <Link className="btn btn-primary" to="/dashboard">Ver mis reservas</Link>
                        <Link className="btn btn-secondary" to="/boletos">Comprar otro boleto</Link>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="seat-booking-page">
            <div className="booking-header">
                <h1><Icon name="bus" size="0.9em" /> Reserva de Asientos</h1>
                <p>Selecciona tu ruta, fecha y asiento preferido</p>
            </div>

            <div className="booking-container">
                {!showSelector || (!loading && !salidaSeleccionada) ? (
                    <>
                        <div className="booking-form">
                            <div className="form-group">
                                <label htmlFor="ruta">Ruta:</label>
                                <select
                                    id="ruta"
                                    value={selectedRuta}
                                    onChange={(e) => {
                                        setSelectedRuta(e.target.value);
                                        setSelectedHora('');
                                    }}
                                    disabled={loading}
                                >
                                    <option value="">-- Selecciona una ruta --</option>
                                    {rutasDisponibles.map((ruta) => (
                                        <option key={ruta._id || ruta.id} value={ruta._id || ruta.id}>
                                            {ruta.from} → {ruta.to} (${ruta.price})
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="form-group">
                                <label htmlFor="fecha">Fecha de Viaje:</label>
                                <input
                                    type="date"
                                    id="fecha"
                                    value={selectedFecha}
                                    onChange={(e) => {
                                        setSelectedFecha(e.target.value);
                                        setSelectedHora('');
                                    }}
                                    min={today}
                                />
                            </div>
                            {rutaSeleccionada && salidasSeleccionadas.length > 1 && (
                                <div className="form-group">
                                    <label htmlFor="horaSalida">Salida:</label>
                                    <select
                                        id="horaSalida"
                                        value={salidaSeleccionada?.horaSalida || ''}
                                        onChange={(e) => setSelectedHora(e.target.value)}
                                    >
                                        {salidasSeleccionadas.map((salida) => (
                                            <option key={salida.horaSalida} value={salida.horaSalida}>{salida.horaSalida}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>

                        {error && <div className="error-banner">{error}</div>}
                        {!loading && selectedRuta && selectedFecha && !salidaSeleccionada && (
                            <div className="error-banner" role="status">
                                No hay una salida activa y futura para esta ruta en la fecha seleccionada.
                            </div>
                        )}

                        <div className="action-section">
                            <button
                                className="btn-reservar-ahora"
                                onClick={handleReservarClick}
                                disabled={!selectedRuta || !selectedFecha || !salidaSeleccionada || loading}
                            >
                                <Icon name="ticket" size={18} /> Reservar Ahora
                            </button>
                        </div>

                        {selectedRuta && selectedFecha && (
                            <div className="info-preview">
                                <p>
                                    <strong>Ruta seleccionada:</strong> {rutas.find(r => (r._id || r.id) === selectedRuta)?.from} <Icon name="arrow-right" size={14} /> {rutas.find(r => (r._id || r.id) === selectedRuta)?.to}
                                </p>
                                <p>
                                    <strong>Fecha:</strong> {selectedFecha}
                                </p>
                            </div>
                        )}
                    </>
                ) : !loading && salidaSeleccionada ? (
                    <div className="selector-modal seat-booking-layout">
                        <BusSeatSelector
                            rutaId={selectedRuta}
                            fecha={selectedFecha}
                            onClose={() => (vieneDeCompra ? navigate('/boletos') : setShowSelector(false))}
                        />
                        <TripSidePanel
                            rutaId={selectedRuta}
                            fecha={selectedFecha}
                            hora={salidaSeleccionada.horaSalida}
                        />
                    </div>
                ) : (
                    <div className="error-banner" role="status">
                        {loading ? 'Cargando rutas...' : 'La salida solicitada ya no está disponible. Elige otra fecha o ruta.'}
                    </div>
                )}
            </div>
        </div>
    );
};

export default SeatBooking;
