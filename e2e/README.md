# Pruebas E2E — Cultural Trip / XTest

**Repositorio correcto:** https://github.com/ElPaul593/XTest

Se utilizan rutas, controles y selectores reales de la rama `main` de XTest.
La batería cubre el acceso público, protección por sesión, validación de login,
filtros por ciudad y provincia, horarios programados, datos del trayecto, carga del
mapa de asientos y turismo. Los flujos de rutas verifican filtros, estados de error
y que la fecha/hora seleccionadas se propaguen hasta la reserva.

Los servicios HTTP se interceptan con fixtures de Playwright. Esto **solo prueba
interacciones de la SPA React**, no demuestra transacciones reales, reserva de asientos,
persistencia en MongoDB, integraciones de PayPal ni envío de correos.

## Ejecución local

Desde el repositorio XTest:

```bash
cd frontend
npm ci
cd ../e2e
npm install
npx playwright install chromium
npm run test:headed
```

Opciones en `e2e/`:

- `npm test`: ejecución invisible + reportes.
- `npm run test:headed`: navegador visible.
- `npm run test:ui`: interfaz Playwright para seleccionar casos.
- `npm run test:demo`: navegador visible y trazas.
- `npm run report`: reporte HTML.

En GitHub Actions los resultados JUnit, HTML y videos se publican como artifacts.
El resultado solo cuenta como **aprobado** cuando el run figure exitoso.

## Pruebas contra backend y MongoDB aislados

Las pruebas existentes interceptan la API y validan la SPA, pero no demuestran
persistencia. Para ejecutar la nueva capa con backend real:

```bash
cd e2e
npm run test:persistence
```

Playwright inicia automáticamente un MongoDB efímero mediante
`mongodb-memory-server`, el backend real en `127.0.0.1:5001` y Vite en
`127.0.0.1:5174`. Los datos sobreviven entre peticiones durante la ejecución y
se descartan al cerrar el proceso; no se necesita Docker, MongoDB local, Atlas
ni configurar `backend/.env`. El servidor de pruebas fuerza una base
`culturaltrip_e2e` aislada y evita llamadas a proveedores externos.

Esta capa valida registro e inicio de sesión, autorización y CRUD de rutas,
creación/consulta/conflicto/cancelación de reservas y CRUD de calificaciones.
No reemplaza los flujos existentes con mocks: las dos suites se ejecutan por
separado con `npm test` y `npm run test:persistence`.

## Inventario y trazabilidad de 90 escenarios

| IDs | Capa | Casos |
|---|---|---:|
| 01–15 | SPA Chromium con contratos simulados (existentes) | 15 |
| 16–60 | SPA Chromium con contratos simulados (ampliación) | 45 |
| 61–64 | Backend/MongoDB aislados (existentes; incluye registro desde navegador) | 4 |
| 65–90 | Integración HTTP con backend/MongoDB aislados (ampliación) | 26 |
| | **Total** | **90** |

Los títulos de los tests incluyen su identificador estable. Los archivos
`tests/expanded-ui.spec.js` y `tests/persistence/expanded-persistence.spec.js`
definen los casos nuevos. Para listar los casos sin ejecutarlos:

```bash
cd e2e
npx playwright test --list
npx playwright test --config=playwright.persistence.config.js --list
```

Para ejecutar ambas capas, instalar primero dependencias de frontend y backend:

```bash
cd frontend && npm ci
cd ../backend && npm ci
cd ../e2e && npm install
npx playwright install chromium
npm test
npm run test:persistence
```

Los proveedores externos no se consideran validados por esta suite: PayPal
se simula en el navegador; para holds reales el backend emplea el respaldo
MongoDB local. No se prueban transacciones PayPal Sandbox, entrega de email,
OAuth de Google ni dispositivos físicos de escaneo. Los tests de conflicto,
autorización y validación contienen expectativas explícitas: si no se cumplen,
deben registrarse como fallos, no omitirse ni relajarse. El escenario 90
comprueba concurrencia y puede identificar una condición de carrera.

La ejecución por push y PR conserva reportes HTML, JUnit, trazas, capturas de
fallos y videos. Los resultados del run, no el número de escenarios escritos,
constituyen evidencia para la sección 7.3 del Capstone.
