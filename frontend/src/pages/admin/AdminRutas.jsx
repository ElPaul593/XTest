import React, { useEffect, useState, useCallback, useRef } from 'react';
import { getRutas, getCiudadesRutas, createRuta, updateRuta, deleteRuta, getTerminales, terminalDeCiudad } from '../../services/rutas';
import { ConfirmPopup } from '../../components/Popup';
import useFeedback from '../../hooks/useFeedback';

const emptyForm = { from: '', to: '', price: '', duration: '', seats: 40, salidas: [] };

const preventNonNumericKeys = (event) => {
  if (['e', 'E', '+', '-'].includes(event.key)) {
    event.preventDefault();
  }
};

const onlyDecimalInput = (value) => value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');

/**
 * Importe en dólares: cualquier valor con hasta dos decimales (5.26, 7.4, 12).
 *
 * Antes el campo tenía `step="0.5"` y el navegador rechazaba todo lo que no
 * fuera múltiplo de 0,50 ("The two nearest valid values are 5 and 5.5"). Se
 * acepta la coma como separador decimal, que es lo habitual al teclear en
 * Ecuador.
 */
const onlyMoneyInput = (value) => {
  const limpio = String(value).replace(',', '.').replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
  const [entero, decimales] = limpio.split('.');
  return decimales === undefined ? entero : `${entero}.${decimales.slice(0, 2)}`;
};
const redondearCentavos = (value) => Math.round(Number(value) * 100) / 100;
const onlyIntegerInput = (value) => value.replace(/\D/g, '');
const PAGE_SIZE = 10;

const dateToValue = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const horaActual = (date = new Date()) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

const esSalidaPasada = (salida, ahora = new Date()) => {
  if (!salida?.fecha || !salida?.horaSalida) return false;
  const salidaDate = new Date(`${salida.fecha}T${salida.horaSalida}:00`);
  return Number.isNaN(salidaDate.getTime()) || salidaDate <= ahora;
};

const valueToDate = (value) => {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};

function DatePicker({ value, min, onChange, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => valueToDate(value) || valueToDate(min) || new Date());
  const pickerRef = useRef(null);
  const selectedDate = valueToDate(value);
  const minDate = valueToDate(min);
  const firstDay = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
  const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
  const leadingDays = (firstDay.getDay() + 6) % 7;
  const monthLabel = visibleMonth.toLocaleDateString('es-EC', { month: 'long', year: 'numeric' });

  useEffect(() => {
    const closeOnOutsideClick = (event) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, []);

  return (
    <div className="date-picker" ref={pickerRef}>
      <button
        type="button"
        className="input date-picker__trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          if (!open) setVisibleMonth(selectedDate || minDate || new Date());
          setOpen(current => !current);
        }}
      >
        {selectedDate ? selectedDate.toLocaleDateString('es-EC') : 'Selecciona una fecha'}
      </button>
      {open && (
        <div className="date-picker__popover" role="dialog" aria-label="Seleccionar fecha">
          <div className="date-picker__header">
            <strong>{monthLabel}</strong>
            <div>
              <button type="button" aria-label="Mes anterior" onClick={() => setVisibleMonth(current => new Date(current.getFullYear(), current.getMonth() - 1, 1))}>‹</button>
              <button type="button" aria-label="Mes siguiente" onClick={() => setVisibleMonth(current => new Date(current.getFullYear(), current.getMonth() + 1, 1))}>›</button>
            </div>
          </div>
          <div className="date-picker__weekdays">
            {['LU', 'MA', 'MI', 'JU', 'VI', 'SA', 'DO'].map(day => <span key={day}>{day}</span>)}
          </div>
          <div className="date-picker__days">
            {Array.from({ length: leadingDays }).map((_, index) => <span key={`empty-${index}`} />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const date = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), index + 1);
              const dateValue = dateToValue(date);
              const disabled = minDate && dateValue < dateToValue(minDate);
              return (
                <button
                  type="button"
                  key={dateValue}
                  className={dateValue === value ? 'is-selected' : ''}
                  disabled={disabled}
                  onClick={() => {
                    onChange(dateValue);
                    setOpen(false);
                  }}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminRutas() {
  const [rutas, setRutas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [ciudades, setCiudades] = useState([]);
  const [search, setSearch] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [page, setPage] = useState(1);
  const [rutaParaEliminar, setRutaParaEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);
  const { aviso, mostrarExito, mostrarError } = useFeedback();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getRutas();
      setRutas(Array.isArray(res) ? res : res.data || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const [terminales, setTerminales] = useState([]);
  useEffect(() => {
    getTerminales()
      .then(setTerminales)
      .catch((error) => {
        console.error('[AdminRutas] No se pudieron cargar las terminales', error);
        setError('No se pudieron cargar las terminales.');
      });
  }, []);

  useEffect(() => {
    getCiudadesRutas().then(setCiudades).catch(() => setCiudades([]));
  }, []);

  const filteredRutas = rutas.filter((ruta) => {
    const matchesSearch = !search
      || `${ruta.from} ${ruta.to} ${ruta.name || ''}`.toLowerCase().includes(search.toLowerCase());
    const matchesFrom = !filterFrom || ruta.from === filterFrom;
    const matchesTo = !filterTo || ruta.to === filterTo;
    return matchesSearch && matchesFrom && matchesTo;
  });
  const totalPages = Math.max(1, Math.ceil(filteredRutas.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedRutas = filteredRutas.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      if (form.salidas.some((salida) => !salida.historica && (!salida.fecha || !salida.horaSalida))) {
        mostrarError('Completa la fecha y la hora de cada salida programada.', 'Salida incompleta');
        return;
      }

      const salidasConFecha = form.salidas.filter((salida) => salida.fecha && salida.horaSalida);
      if (salidasConFecha.some((salida) => !salida.historica && esSalidaPasada(salida))) {
        mostrarError('Las salidas programadas deben ser posteriores a la fecha y hora actuales.', 'Fecha de salida no válida');
        return;
      }

      const payload = {
        from: form.from.trim(),
        to: form.to.trim(),
        price: redondearCentavos(form.price),
        duration: Number(form.duration),
        seats: 40,
        salidas: form.salidas
          .filter((salida) => salida.historica || (salida.fecha && salida.horaSalida))
          .map(({ historica, ...salida }) => salida)
      };

      if (editingId) await updateRuta(editingId, payload);
      else await createRuta(payload);
      setForm(emptyForm);
      setEditingId(null);
      load();
      mostrarExito(editingId ? 'La ruta se actualizó correctamente.' : 'La ruta se creó correctamente.', editingId ? 'Ruta actualizada' : 'Ruta creada');
    } catch (e) {
      /**
       * #33BUG — Avisos con el diálogo nativo del navegador en lugar de una ventana
       * emergente de la aplicación.
       *
       * Esta pantalla usa 3 llamadas nativas. Dos `alert` de error y un `window.confirm` para borrar una ruta.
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
      mostrarError(e, 'No se pudo guardar la ruta');
    }
  };

  const startEdit = (ruta) => {
    setEditingId(ruta._id || ruta.id);
    const numericDuration = String(ruta.duration || '').match(/\d+(?:\.\d+)?/)?.[0] || '';
    setForm({
      from: ruta.from || '',
      to: ruta.to || '',
      price: ruta.price ?? '',
      duration: numericDuration,
      seats: 40,
      salidas: Array.isArray(ruta.salidas) ? ruta.salidas.map(({ fecha, horaSalida, activo = true }) => ({
        fecha,
        horaSalida,
        activo,
        historica: esSalidaPasada({ fecha, horaSalida })
      })) : []
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = (ruta) => {
    setRutaParaEliminar(ruta);
  };

  const confirmarEliminacion = async () => {
    if (!rutaParaEliminar) return;
    try {
      setEliminando(true);
      await deleteRuta(rutaParaEliminar._id || rutaParaEliminar.id);
      setRutaParaEliminar(null);
      load();
      mostrarExito('La ruta se eliminó correctamente.', 'Ruta eliminada');
    } catch (e) {
      setRutaParaEliminar((current) => ({ ...current, error: e.message }));
    } finally {
      setEliminando(false);
    }
  };

  let tableContent;
  if (loading) {
    tableContent = <div className="loading-spinner"></div>;
  } else if (rutas.length === 0) {
    tableContent = <div className="empty-state"><p>No hay rutas.</p></div>;
  } else {
    tableContent = (
      <div className="table-container">
        <table className="users-table">
          <thead>
            <tr><th>Origen</th><th>Destino</th><th>Precio</th><th>Duración</th><th>Salidas</th><th>Asientos</th><th>Acciones</th></tr>
          </thead>
          <tbody>
            {paginatedRutas.map(r => {
              const id = r._id || r.id;
              return (
                <tr key={id}>
                  <td>{r.from}</td>
                  <td>{r.to}</td>
                  <td>${r.price}</td>
                  <td>{r.duration}</td>
                  <td>{r.salidas?.length ? `${r.salidas.length} programadas` : 'Sin salidas programadas'}</td>
                  <td>{r.seats}</td>
                  <td>
                    <button className="btn btn-secondary" onClick={() => startEdit(r)}>Editar</button>
                    <button className="btn btn-ghost" onClick={() => handleDelete(r)}>Eliminar</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div>
      {aviso && (
        <div className={`admin-feedback admin-feedback--${aviso.variant}`} role="status">
          <strong>{aviso.title}</strong>
          <span>{aviso.message}</span>
        </div>
      )}
      <ConfirmPopup
        open={Boolean(rutaParaEliminar)}
        onCancel={() => { if (!eliminando) setRutaParaEliminar(null); }}
        onConfirm={confirmarEliminacion}
        title="¿Eliminar esta ruta?"
        message={rutaParaEliminar ? `Ruta ${rutaParaEliminar.from} → ${rutaParaEliminar.to}.` : ''}
        note="Si esta ruta tiene reservas, boletos o historial asociado, no se eliminará para proteger la información histórica."
        confirmLabel="Eliminar ruta"
        cancelLabel="Cancelar"
        destructive
        loading={eliminando}
        error={rutaParaEliminar?.error}
      />
      <div className="dashboard-section admin-rutas-form-section">
        <h2>Nueva ruta</h2>
        <p style={{ color: '#666', fontSize: '13px', marginTop: 0 }}>Precio en USD entre 3 y 20, con los centavos que necesites (por ejemplo 5.26). Es exactamente lo que se cobrará en PayPal por asiento. El nombre se genera como "Origen - Destino".</p>
        <form onSubmit={handleCreate} className="user-form admin-rutas-form">
          <div className="form-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <div className="field">
              <label htmlFor="ruta-origen">Origen</label>
              <select id="ruta-origen" className="input" value={form.from} onChange={e => setForm({ ...form, from: e.target.value })} required>
                <option value="">Selecciona una ciudad</option>
                {ciudades.map(ciudad => <option key={ciudad} value={ciudad}>{ciudad}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ruta-destino">Destino</label>
              <select id="ruta-destino" className="input" value={form.to} onChange={e => setForm({ ...form, to: e.target.value })} required>
                <option value="">Selecciona una ciudad</option>
                {ciudades.map(ciudad => <option key={ciudad} value={ciudad}>{ciudad}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ruta-precio">Precio (USD)</label>
              <input id="ruta-precio" className="input" type="number" inputMode="decimal" min="3" max="20" step="0.01" placeholder="Ej. 5.26" value={form.price} onKeyDown={preventNonNumericKeys} onChange={e => setForm({ ...form, price: onlyMoneyInput(e.target.value) })} required />
            </div>
            <div className="field">
              <label htmlFor="ruta-duracion">Duración (horas)</label>
              <input id="ruta-duracion" className="input" type="number" inputMode="decimal" min="1" max="16" step="any" placeholder="Ej. 2.25" value={form.duration} onKeyDown={preventNonNumericKeys} onChange={e => setForm({ ...form, duration: onlyDecimalInput(e.target.value) })} required />
            </div>
            <div className="field admin-rutas__salidas-field">
              <p className="field-label">Salidas programadas</p>
              <div className="admin-rutas__salidas-lista">
                {form.salidas.map((salida, index) => (
                  <div key={`${salida.fecha}-${salida.horaSalida}-${index}`} className="admin-rutas__salida">
                    <label>
                      {salida.historica ? 'Fecha (histórica)' : 'Fecha'}
                      <DatePicker
                        min={dateToValue(new Date())}
                        value={salida.fecha}
                        disabled={salida.historica}
                        onChange={(fecha) => setForm((current) => ({
                          ...current,
                          salidas: current.salidas.map((item, i) => i === index ? { ...item, fecha } : item)
                        }))}
                      />
                    </label>
                    <label>
                      Hora
                      <input
                        className="input"
                        type="time"
                        value={salida.horaSalida}
                        min={salida.fecha === dateToValue(new Date()) ? horaActual() : undefined}
                        disabled={salida.historica}
                        onChange={(e) => setForm((current) => ({ ...current, salidas: current.salidas.map((item, i) => i === index ? { ...item, horaSalida: e.target.value } : item) }))} />
                    </label>
                    <button type="button" className="btn btn-ghost" disabled={salida.historica} onClick={() => setForm((current) => ({ ...current, salidas: current.salidas.filter((_, i) => i !== index) }))}>Quitar</button>
                  </div>
                ))}
                <button type="button" className="btn btn-secondary" onClick={() => setForm((current) => ({ ...current, salidas: [...current.salidas, { fecha: '', horaSalida: '', activo: true }] }))}>
                  + Agregar salida
                </button>
              </div>
              {form.salidas.some((salida) => salida.historica) && (
                <small className="admin-rutas__historico">Las salidas pasadas se conservan para el historial y no se pueden modificar.</small>
              )}
              <small>Si agregas salidas programadas, serán las fechas disponibles para comprar esta ruta.</small>
            </div>
            {(form.from || form.to) && (
              <div className="admin-terminales admin-rutas__terminales-field" aria-live="polite">
                {form.from && (
                  <span className="admin-terminales__item">
                    <strong>Sale de</strong> {terminalDeCiudad(terminales, form.from)?.nombre}
                    <small>{terminalDeCiudad(terminales, form.from)?.direccion}</small>
                  </span>
                )}
                {form.from && form.to && <span className="admin-terminales__flecha" aria-hidden="true">→</span>}
                {form.to && (
                  <span className="admin-terminales__item">
                    <strong>Llega a</strong> {terminalDeCiudad(terminales, form.to)?.nombre}
                    <small>{terminalDeCiudad(terminales, form.to)?.direccion}</small>
                  </span>
                )}
              </div>
            )}
            <div className="field admin-rutas__seats-field">
              <label htmlFor="ruta-asientos">Asientos</label>
              <input id="ruta-asientos" className="input" type="number" value={40} readOnly aria-readonly="true" />
            </div>
            <div className="admin-rutas__form-actions">
              <button type="submit" className="btn btn-primary admin-rutas__save">{editingId ? 'Guardar cambios' : 'Crear ruta'}</button>
              {editingId && <button type="button" className="btn btn-secondary admin-rutas__cancel" onClick={() => { setEditingId(null); setForm(emptyForm); }}>Cancelar</button>}
            </div>
          </div>
        </form>
      </div>

      <div className="dashboard-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <h2>Rutas ({filteredRutas.length} de {rutas.length})</h2>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <input className="input" placeholder="Buscar ruta..." value={search} onChange={e => { setPage(1); setSearch(e.target.value); }} />
            <select className="input" value={filterFrom} onChange={e => { setPage(1); setFilterFrom(e.target.value); }} aria-label="Filtrar por origen">
              <option value="">Todos los orígenes</option>
              {ciudades.map(ciudad => <option key={ciudad} value={ciudad}>{ciudad}</option>)}
            </select>
            <select className="input" value={filterTo} onChange={e => { setPage(1); setFilterTo(e.target.value); }} aria-label="Filtrar por destino">
              <option value="">Todos los destinos</option>
              {ciudades.map(ciudad => <option key={ciudad} value={ciudad}>{ciudad}</option>)}
            </select>
          </div>
        </div>
        {error && <div className="error-message">{error}</div>}
        {filteredRutas.length === 0 && rutas.length > 0
          ? <div className="empty-state"><p>No hay rutas que coincidan con los filtros.</p></div>
          : tableContent}
        {filteredRutas.length > PAGE_SIZE && (
          <div className="pagination">
            <button disabled={currentPage <= 1} onClick={() => setPage(value => value - 1)}>Anterior</button>
            <span>Página {currentPage} de {totalPages}</span>
            <button disabled={currentPage >= totalPages} onClick={() => setPage(value => value + 1)}>Siguiente</button>
          </div>
        )}
      </div>
    </div>
  );
}
