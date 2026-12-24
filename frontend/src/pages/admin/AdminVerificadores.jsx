import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { listUsers, createUser, updateUser } from '../../services/users';
import { getRutas } from '../../services/rutas';
import { PAISES } from '../../constants/paises';
import PasswordInput from '../../components/PasswordInput';
import Icon from '../../components/Icon';
import useFeedback from '../../hooks/useFeedback';

const formVacio = {
  tipoDoc: 'cedula',
  cedula: '',
  pasaporte: '',
  paisOrigen: 'Colombia',
  nombre: '',
  apellido: '',
  email: '',
  telefono: '',
  password: ''
};

const idDe = (x) => String(x?._id || x?.id || x);

/** Buscador de rutas con resultados como botones "+ Origen → Destino". */
function SelectorRutas({ rutas, seleccionadas, onAgregar }) {
  const [q, setQ] = useState('');
  const sugerencias = useMemo(() => {
    const texto = q.trim().toLowerCase();
    if (!texto) return [];
    return rutas
      .filter((r) => !seleccionadas.includes(idDe(r)))
      .filter((r) => `${r.from} ${r.to}`.toLowerCase().includes(texto))
      .slice(0, 8);
  }, [q, rutas, seleccionadas]);

  return (
    <div className="verif-admin__selector">
      <label className="admin-boletos__buscar">
        <Icon name="search" size={15} />
        <input className="input" placeholder="Buscar ruta para asignar (p. ej. Quito)" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {sugerencias.length > 0 && (
        <div className="verif-admin__sugerencias">
          {sugerencias.map((r) => (
            <button key={idDe(r)} type="button" className="verif-admin__sugerencia" onClick={() => onAgregar(idDe(r))}>
              <Icon name="plus" size={12} /> {r.from} → {r.to}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ChipsRutas({ ids, rutasPorId, onQuitar }) {
  if (ids.length === 0) {
    return <p className="verif-admin__vacio">Sin rutas asignadas: verá todas las rutas.</p>;
  }
  return (
    <div className="verif-admin__chips">
      {ids.map((id) => {
        const r = rutasPorId.get(id);
        return (
          <span key={id} className="verif-admin__chip">
            {r ? `${r.from} → ${r.to}` : 'Ruta eliminada'}
            {onQuitar && (
              <button type="button" onClick={() => onQuitar(id)} aria-label={`Quitar ${r ? `${r.from} a ${r.to}` : 'ruta'}`}>
                <Icon name="x" size={11} />
              </button>
            )}
          </span>
        );
      })}
    </div>
  );
}

/**
 * Verificadores: el personal que escanea los QR de los boletos en el terminal.
 *
 * Desde aquí se crea la cuenta del verificador y se le asignan las rutas que
 * controla. Antes el rol existía en el panel de usuarios pero no se guardaba
 * (el servicio lo descartaba) y la asignación de rutas era una lista de 160
 * casillas dentro de la fila de la tabla.
 */
export default function AdminVerificadores() {
  const [verificadores, setVerificadores] = useState([]);
  const [rutas, setRutas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [form, setForm] = useState(formVacio);
  const [rutasNuevo, setRutasNuevo] = useState([]);
  const [creando, setCreando] = useState(false);
  const [edicion, setEdicion] = useState({}); // id -> [rutaIds] pendientes de guardar
  const [guardando, setGuardando] = useState(null);
  const { aviso, mostrarExito, mostrarError } = useFeedback();

  const rutasPorId = useMemo(() => new Map(rutas.map((r) => [idDe(r), r])), [rutas]);

  const cargar = useCallback(async () => {
    try {
      setCargando(true);
      const [lista, catalogo] = await Promise.all([
        listUsers({ role: 'VERIFICADOR,AGENTE', page: 1, limit: 50 }),
        rutas.length ? Promise.resolve(rutas) : getRutas()
      ]);
      setVerificadores(Array.isArray(lista) ? lista : lista.data || []);
      if (!rutas.length) setRutas(Array.isArray(catalogo) ? catalogo : catalogo?.data || []);
    } catch (e) {
      mostrarError(e, 'No se pudieron cargar los verificadores');
    } finally {
      setCargando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const crear = async (e) => {
    e.preventDefault();
    setCreando(true);
    try {
      const payload = {
        nombre: form.nombre.trim(),
        apellido: form.apellido.trim(),
        email: form.email.trim(),
        telefono: form.telefono.replace(/\D/g, ''),
        password: form.password,
        role: 'VERIFICADOR',
        assignedRutas: rutasNuevo,
        ...(form.tipoDoc === 'cedula'
          ? { cedula: form.cedula.replace(/\D/g, ''), paisOrigen: 'Ecuador' }
          : { pasaporte: form.pasaporte.trim(), paisOrigen: form.paisOrigen })
      };
      await createUser(payload);
      mostrarExito(
        `${payload.nombre} ya puede entrar con su ${form.tipoDoc === 'cedula' ? 'cédula' : 'pasaporte'} y la contraseña indicada.`,
        'Verificador creado'
      );
      setForm(formVacio);
      setRutasNuevo([]);
      cargar();
    } catch (err) {
      if (/desactualizado el índice de cédula/i.test(err?.message || '')) {
        mostrarError(err, 'Índice de base de datos desactualizado');
      } else if (/ya existe una cuenta con (esa cédula|ese pasaporte|ese correo)/i.test(err?.message || '')) {
        mostrarError(err, 'Dato ya registrado');
      } else {
        mostrarError(err, 'No se pudo crear el verificador');
      }
    } finally {
      setCreando(false);
    }
  };

  const rutasDe = (u) => edicion[idDe(u)] || (u.assignedRutas || []).map(idDe);

  const cambiarRutas = (u, ids) => setEdicion((prev) => ({ ...prev, [idDe(u)]: ids }));

  const guardarRutas = async (u) => {
    const id = idDe(u);
    setGuardando(id);
    try {
      await updateUser(id, { role: String(u.role || 'VERIFICADOR').toUpperCase(), assignedRutas: rutasDe(u) });
      setEdicion((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      mostrarExito('Las rutas asignadas se guardaron.', 'Rutas actualizadas');
      cargar();
    } catch (err) {
      mostrarError(err, 'No se pudieron guardar las rutas');
    } finally {
      setGuardando(null);
    }
  };

  const campo = (clave) => ({ value: form[clave], onChange: (e) => setForm((f) => ({ ...f, [clave]: e.target.value })) });

  return (
    <div className="verif-admin">
      {aviso && (
        <div className={`admin-feedback admin-feedback--${aviso.variant}`} role="status">
          <strong>{aviso.title}</strong>
          <span>{aviso.message}</span>
        </div>
      )}

      <div className="dashboard-section">
        <h2><Icon name="user-check" size={20} /> Nuevo verificador</h2>
        <p className="verif-admin__ayuda">
          El verificador entra con su cédula o pasaporte, abre «Verificar boletos», escanea el QR de cada pasajero y ve el estado del bus (quién subió, quién falta y la hora de salida).
        </p>
        <form onSubmit={crear} className="verif-admin__form">
          <div className="viz-segmentado" role="group" aria-label="Documento">
            <button type="button" aria-pressed={form.tipoDoc === 'cedula'} onClick={() => setForm((f) => ({ ...f, tipoDoc: 'cedula' }))}>Cédula</button>
            <button type="button" aria-pressed={form.tipoDoc === 'pasaporte'} onClick={() => setForm((f) => ({ ...f, tipoDoc: 'pasaporte' }))}>Pasaporte</button>
          </div>
          <div className="verif-admin__campos">
            {form.tipoDoc === 'cedula' ? (
              <label>Cédula<input className="input" inputMode="numeric" maxLength={10} required {...campo('cedula')} /></label>
            ) : (
              <>
                <label>Pasaporte<input className="input" minLength={6} maxLength={20} required {...campo('pasaporte')} /></label>
                <label>País
                  <select className="input" {...campo('paisOrigen')}>
                    {PAISES.filter((p) => p !== 'Ecuador').map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </label>
              </>
            )}
            <label>Nombre<input className="input" required minLength={2} {...campo('nombre')} /></label>
            <label>Apellido<input className="input" required minLength={2} {...campo('apellido')} /></label>
            <label>Correo<input className="input" type="email" required {...campo('email')} /></label>
            <label>Teléfono<input className="input" inputMode="numeric" required minLength={10} maxLength={15} {...campo('telefono')} /></label>
            <label>Contraseña
              <PasswordInput className="input" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} required minLength={6} autoComplete="new-password" />
            </label>
          </div>
          <div className="verif-admin__rutas">
            <span className="verif-admin__rotulo">Rutas que controlará</span>
            <ChipsRutas ids={rutasNuevo} rutasPorId={rutasPorId} onQuitar={(id) => setRutasNuevo((l) => l.filter((x) => x !== id))} />
            <SelectorRutas rutas={rutas} seleccionadas={rutasNuevo} onAgregar={(id) => setRutasNuevo((l) => [...l, id])} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={creando}>
            {creando ? 'Creando…' : 'Crear verificador'}
          </button>
        </form>
      </div>

      <div className="dashboard-section">
        <h2>Verificadores y agentes ({verificadores.length})</h2>
        {cargando ? (
          <div className="loading-spinner" />
        ) : verificadores.length === 0 ? (
          <div className="empty-state"><p>Todavía no hay verificadores. Crea el primero arriba.</p></div>
        ) : (
          <div className="verif-admin__lista">
            {verificadores.map((u) => {
              const id = idDe(u);
              const ids = rutasDe(u);
              const pendiente = Boolean(edicion[id]);
              return (
                <article key={id} className="verif-admin__tarjeta">
                  <header>
                    <span className="verif-admin__avatar" aria-hidden="true"><Icon name="user-check" size={18} /></span>
                    <div>
                      <strong>{u.nombre} {u.apellido}</strong>
                      <small>{u.cedula || u.pasaporte} · {u.email}</small>
                    </div>
                    <span className="verif-admin__rol">{String(u.role || '').toUpperCase()}</span>
                  </header>
                  <ChipsRutas ids={ids} rutasPorId={rutasPorId} onQuitar={(rid) => cambiarRutas(u, ids.filter((x) => x !== rid))} />
                  <SelectorRutas rutas={rutas} seleccionadas={ids} onAgregar={(rid) => cambiarRutas(u, [...ids, rid])} />
                  {pendiente && (
                    <div className="verif-admin__guardar">
                      <button type="button" className="btn btn-primary btn-sm" disabled={guardando === id} onClick={() => guardarRutas(u)}>
                        {guardando === id ? 'Guardando…' : 'Guardar rutas'}
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEdicion((prev) => { const n = { ...prev }; delete n[id]; return n; })}>
                        Descartar
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
