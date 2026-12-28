# Playwright para Cultural Trip

El plan de pruebas abarca [93 criterios repartidos en 13 grupos](COBERTURA.md). Cada criterio se relaciona con una o más pruebas. Una misma prueba puede comprobar varios criterios.

| Ejecución | Identificadores | Casos por configuración | Configuraciones | Ejecuciones previstas |
|---|---|---:|---:|---:|
| Interfaz con API simulada | XT-E2E-01 a 60 y 119 a 124 | 66 | 1 | 66 |
| Integración con backend y MongoDB efímero | XT-E2E-61 a 118 y 125 a 134 | 68 | 1 | 68 |
| Compatibilidad con API simulada | XT-COMP-01 a 05 | 5 | 4 | 20 |
| Total | | **139** | | **154** |

La suite de integración combina peticiones HTTP directas y recorridos completos desde Chromium. En compatibilidad se repiten cinco recorridos en Firefox, WebKit, Pixel 5 emulado con Chromium e iPhone 13 emulado con WebKit. El porcentaje de aprobación de una ejecución se calcula sobre los casos ejecutados. La cobertura de código requiere una medición independiente.

## Ejecución local

Se utilizó Node.js 22. Desde la raíz del repositorio se instalan las dependencias y los navegadores.

```bash
cd frontend && npm ci
cd ../backend && npm ci
cd ../e2e && npm install
npx playwright install --with-deps chromium firefox webkit
npm test
npm run test:persistence
npm run test:compat
```

Para enumerar los casos sin ejecutarlos se añade `-- --list` al comando de cada suite. Para reproducir un caso concreto desde `e2e/` se puede ejecutar `npm run test:persistence -- --grep XT-E2E-113 --headed`. Siguen disponibles `npm run test:headed`, `npm run test:ui`, `npm run test:demo` y `npm run report` para la interfaz.

Las suites de interfaz y compatibilidad comparten el puerto 5173 y se ejecutan por separado. Persistencia inicia Vite en 5174 y Express en 5001. MongoMemoryServer descarga el binario de MongoDB la primera vez y crea una base local desechable llamada `culturaltrip_e2e`. No se requieren credenciales, Docker, Atlas ni una base permanente. El proceso usa un único trabajador para aislar las altas de rutas. La prueba 90 lanza solicitudes simultáneas dentro del mismo caso. Los casos 133 y 134 usan dos sesiones independientes de Chromium. En el 133 se interrumpe la creación de la orden para comprobar la liberación del bloqueo. En el 134 se completa la compra con la pasarela local. La segunda sesión consulta el mapa tras recargar la página. Con el respaldo local puede aparecer «bloqueado por otro pasajero» después del pago. El servidor ya rechaza otra compra del mismo asiento con HTTP 409 al intentar bloquearlo. Se induce el vencimiento del bloqueo en MongoDB y se comprueba que el mapa lo identifica como vendido y que sigue sin estar disponible.

## Alcance de la integración

- El servidor de pruebas inicia `backend/src/e2eProviders.js` solo en el entorno de prueba. El acceso auxiliar a MongoDB se restringe a la dirección local de la base efímera. Se usa para preparar vencimientos, revisar correos y contrastar resultados, sin crear rutas de control en la aplicación.
- Los bloqueos y descuentos usan el respaldo local ante la respuesta 503 del doble de Seat API. El servicio local de checkout contrasta titular y bloqueos. Las órdenes, capturas, reservas, estadísticas y decisiones de administración pasan por el backend de la aplicación. Las órdenes pendientes históricas se preparan expresamente porque el flujo normal autoaprueba.
- Las respuestas de Google se generan con identidades sintéticas. Los correos quedan en un buzón de prueba y se comprueba el adjunto PDF. Un flujo de vídeo generado en el navegador alimenta al lector real de QR. Se simulan la pasarela y sus movimientos.
- Quedan fuera de esta evidencia la autenticación con Google real, los cobros de PayPal Sandbox, la entrega en una bandeja externa, los servicios remotos de mapas y asientos, y el uso de cámaras o teléfonos físicos.

## Evidencia para el apartado 7.3

GitHub Actions ejecuta tres trabajos en paralelo. Los artefactos `xtest-playwright-report`, `xtest-persistence` y `xtest-compatibility` conservan durante 14 días los reportes HTML y JUnit, trazas, vídeos y capturas de fallos. Para documentar resultados se debe identificar el commit y la ejecución y separar los casos aprobados al primer intento, recuperados en reintentos, fallidos y omitidos. Una prueba de caracterización registra el comportamiento actual y no acredita que el cliente haya aceptado esa regla.
