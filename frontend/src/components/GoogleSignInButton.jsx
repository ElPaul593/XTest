import React, { useEffect, useRef, useState } from 'react';
import { getGoogleConfig } from '../services/auth';

/**
 * Botón oficial de «Iniciar sesión / Registrarse con Google».
 *
 * Usa Google Identity Services (GIS). El script se carga bajo demanda, no en
 * `index.html`, para no penalizar a las pantallas que no lo necesitan.
 *
 * ## Por qué a veces no aparecía «a la primera»
 *
 * El `clientId` se pedía al backend (`/auth/google/config`) y nada más. El
 * backend está en Render (plan gratuito): tras un rato sin uso tarda 30–60 s en
 * despertar, y la petición caía por el tiempo de espera de 8 s. El componente
 * entendía "Google no está configurado" y no pintaba el botón; al recargar, el
 * backend ya estaba despierto y aparecía. Ahora el `clientId` sale, por orden:
 *
 *   1. de `VITE_GOOGLE_CLIENT_ID` (se hornea en el build; es público por diseño),
 *   2. del último valor bueno guardado en este navegador,
 *   3. del backend, con un tiempo de espera largo y reintentos.
 *
 * Con 1 o 2 el botón se pinta al instante, y el backend solo confirma.
 *
 * Además, el botón se renderiza en un contenedor VISIBLE: GIS mide el
 * contenedor al dibujar el botón, y dibujarlo dentro de un `display: none`
 * podía dejarlo vacío.
 *
 * @param {Function} onCredential  Recibe el id_token para enviarlo al backend.
 * @param {Function} onError       Mensaje de error legible.
 * @param {string}   [texto]       'signin_with' | 'signup_with' | 'continue_with'
 * @param {boolean}  [separador]   Pinta el «o» encima (en el login va debajo del formulario).
 */

const CLAVE_CACHE = 'googleClientId';
const CLIENT_ID_BUILD = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

function leerCache() {
  try {
    return localStorage.getItem(CLAVE_CACHE) || '';
  } catch {
    return '';
  }
}

function guardarCache(clientId) {
  try {
    if (clientId) localStorage.setItem(CLAVE_CACHE, clientId);
    else localStorage.removeItem(CLAVE_CACHE);
  } catch {
    /* almacenamiento bloqueado: solo se pierde la caché */
  }
}

/** Carga el script de GIS una sola vez, aunque haya varios botones. */
let promesaScript = null;
function cargarScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (promesaScript) return promesaScript;

  promesaScript = new Promise((resolve, reject) => {
    // Si el script ya estaba en la página (otra pantalla lo añadió), su evento
    // `load` pudo haber ocurrido ya y no volvería a dispararse: se comprueba
    // periódicamente si la librería está disponible en lugar de esperarlo.
    const listo = () => Boolean(window.google?.accounts?.id);
    const inicio = Date.now();
    const sondeo = setInterval(() => {
      if (listo()) {
        clearInterval(sondeo);
        resolve();
      } else if (Date.now() - inicio > 20000) {
        clearInterval(sondeo);
        promesaScript = null;
        reject(new Error('Google tardó demasiado en cargar'));
      }
    }, 150);

    if (!document.getElementById('google-identity-services')) {
      const script = document.createElement('script');
      script.id = 'google-identity-services';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onerror = () => {
        clearInterval(sondeo);
        promesaScript = null;
        script.remove();
        reject(new Error('No se pudo cargar el script de Google'));
      };
      document.head.appendChild(script);
    }
  });

  return promesaScript;
}

export default function GoogleSignInButton({ onCredential, onError, texto = 'signin_with', separador = true }) {
  const contenedorRef = useRef(null);
  const [clientId, setClientId] = useState(() => CLIENT_ID_BUILD || leerCache());
  const [estado, setEstado] = useState('cargando'); // cargando | listo | deshabilitado | error

  /**
   * Ambos callbacks van en refs, y NINGUNO en las dependencias del efecto:
   * `LoginForm` pasa `onError` en línea y su identidad cambia en cada render.
   */
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  useEffect(() => { onCredentialRef.current = onCredential; }, [onCredential]);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);

  // Confirmación con el backend (en segundo plano si ya hay clientId).
  useEffect(() => {
    if (CLIENT_ID_BUILD) return undefined;
    let cancelado = false;

    void (async () => {
      try {
        const config = await getGoogleConfig({ reintentos: 2 });
        if (cancelado) return;

        if (config?.sinRespuesta) {
          // Backend dormido o caído: si ya teníamos un clientId se sigue usando;
          // si no, no hay forma de pintar el botón.
          if (!leerCache()) setEstado('deshabilitado');
          return;
        }

        if (!config?.habilitado || !config?.clientId) {
          guardarCache('');
          setClientId('');
          setEstado('deshabilitado');
          return;
        }

        guardarCache(config.clientId);
        setClientId(config.clientId);
      } catch {
        if (cancelado) return;
        console.error('[GoogleSignInButton] No se pudo consultar la configuración de Google');
        setEstado('error');
        onErrorRef.current?.('No se pudo verificar la configuración de Google.');
      }
    })();

    return () => { cancelado = true; };
  }, []);

  // Dibujo del botón en cuanto hay clientId.
  useEffect(() => {
    if (!clientId) return undefined;
    let cancelado = false;

    void (async () => {
      try {
        await cargarScript();
        if (cancelado || !contenedorRef.current) return;

        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (respuesta) => {
            if (respuesta?.credential) {
              onCredentialRef.current?.(respuesta.credential);
            } else {
              onErrorRef.current?.('Google no devolvió ninguna credencial.');
            }
          }
        });

        contenedorRef.current.replaceChildren();
        window.google.accounts.id.renderButton(contenedorRef.current, {
          theme: 'filled_black',   // encaja con la paleta negra del proyecto
          size: 'large',
          shape: 'rectangular',
          text: texto,
          width: 320,
          locale: 'es'
        });

        if (!cancelado) setEstado('listo');
      } catch (err) {
        if (cancelado) return;
        console.error('[GoogleSignInButton]', err);
        setEstado('error');
        onErrorRef.current?.('No se pudo cargar el acceso con Google.');
      }
    })();

    return () => { cancelado = true; };
  }, [clientId, texto]);

  if (estado === 'deshabilitado') return null;

  return (
    <div className="google-signin">
      {separador && <div className="auth-divider"><span>o</span></div>}
      {estado === 'error' && (
        <div className="error">
          No se pudo cargar el acceso con Google. Puedes entrar con tu cédula o pasaporte.
        </div>
      )}
      {estado === 'cargando' && (
        <div className="google-signin__cargando" aria-live="polite">Cargando acceso con Google…</div>
      )}
      {/* GIS inyecta su botón aquí. El contenedor es visible desde el principio
          (GIS necesita medirlo); mientras carga mide 0 de alto. */}
      <div
        ref={contenedorRef}
        style={{ display: 'flex', justifyContent: 'center', minHeight: estado === 'listo' ? 44 : 0 }}
      />
    </div>
  );
}
