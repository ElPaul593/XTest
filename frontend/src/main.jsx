import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { API_BASE_URL } from "./constants/api";
import "./styles/index.css";

/**
 * Despierta el backend en cuanto se abre la web.
 *
 * Render (plan gratuito) duerme el servicio tras un rato sin uso y la primera
 * petición tarda hasta un minuto. Lanzando un /health al cargar, el arranque
 * en frío ocurre mientras el usuario todavía está leyendo la portada, y no
 * cuando pulsa «Entrar» o espera el botón de Google. No se espera la
 * respuesta ni se muestra ningún error: es solo un aviso para que arranque.
 */
try {
  const raiz = /^https?:\/\//.test(API_BASE_URL) ? API_BASE_URL.replace(/\/api\/?$/, "") : "";
  fetch(`${raiz}/health`, { mode: "no-cors", cache: "no-store" }).catch(() => {});
} catch {
  /* sin red o URL inválida: no afecta a la aplicación */
}

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>
);
