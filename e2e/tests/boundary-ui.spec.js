import { test, expect } from '@playwright/test';
import { setup, openSeats, json, routes, RID, DATE, USER, seat, seen, openAdmin } from './scenario-fixtures.js';

test('XT-E2E-119 | Mantener terminales y horario cuando falla el mapa', async ({ page }) => {
  const terminales = {
    salida: { nombre: 'Quitumbe', direccion: 'Av. Cóndor Ñan' },
    llegada: { nombre: 'Terminal de Guayaquil', direccion: 'Av. Benjamín Rosales' }
  };
  const trip = { ...routes[0], terminales, duracionEstimada: 3600 };
  await page.route('https://maps.googleapis.com/**', route => route.abort());
  const api = await setup(page, { routeFixtures: [trip], handlers: {
    ['GET /rutas/' + RID]: () => json({ error: 'Mapa no disponible' }, 503)
  } });
  await page.goto('/boletos');
  await page.getByRole('button', { name: 'Todas las fechas' }).click();
  await page.getByRole('button', { name: 'Búsqueda rápida' }).click();
  await page.getByRole('button', { name: 'Ver en mapa' }).click();
  await seen(api, '/rutas/' + RID);
  const panel = page.getByLabel('Trayecto Quito a Guayaquil');
  for (const stop of Object.values(terminales)) {
    await expect(panel).toContainText(stop.nombre);
    await expect(panel).toContainText(stop.direccion);
  }
  await expect(panel.locator('.route-map-fallback')).toContainText(/No hay datos de mapa|No se pudo cargar/);
  await expect(panel.locator('.route-preview__datos')).toContainText('09:00');
});

test('XT-E2E-120 | Sin salidas disponibles no se puede elegir un viaje', async ({ page }) => {
  await setup(page, { routeFixtures: [] });
  await page.goto('/boletos');
  await page.getByRole('button', { name: 'Búsqueda rápida' }).click();
  await expect(page.getByText(/No hay viajes con esa selección/)).toBeVisible();
  await expect(page.locator('.ruta-fila')).toHaveCount(0);
});

test('XT-E2E-121 | Bloqueos propios sin duplicados, temporizador y asiento ajeno', async ({ page }) => {
  const expiresAt = new Date(Date.now() + 120000).toISOString();
  const own = { asiento: 1, userId: USER._id, rutaId: RID, fecha: DATE, expiresAt, holdId: 'hold1' };
  await openSeats(page, { handlers: {
    'GET /asientos/disponibles': () => json({ ok: true, total: 40, available: Array.from({ length: 38 }, (_, i) => i + 3) }),
    'GET /asientos/holds': () => json({ ok: true, holds: [own, own, { ...own, asiento: 2, userId: 'otro', holdId: 'hold2' }] })
  } });
  await expect(seat(page, 2)).toBeDisabled();
  await expect(seat(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.seat-chip')).toHaveCount(1);
  const timer = page.locator('.cart-panel__timer');
  await expect(timer).toContainText(/1:\d\d/);
  const time = await timer.innerText();
  await expect(timer).not.toHaveText(time);
  await expect(timer).toBeVisible();
});

test('XT-E2E-122 | Error de creación de orden conserva la pantalla y evita capturar', async ({ page }) => {
  const api = await openSeats(page, { enablePaymentFlow: true, handlers: {
    'POST /pagos/crear-orden': () => json({ error: 'Orden no disponible' }, 502)
  } });
  await seat(page, 1).click();
  await page.getByRole('button', { name: /Pagar.*con PayPal/ }).click();
  await seen(api, '/pagos/crear-orden', 'POST', c => c.body.seatNumbers[0] === 1);
  await expect(page.getByText(/Orden no disponible/)).toBeVisible();
  expect(api.baseCalls.some(c => c.path === '/pagos/capturar-orden')).toBe(false);
});

test('XT-E2E-123 | Catálogo vacío y fallo al consultar hoteles', async ({ page }) => {
  const api = await setup(page, { handlers: {
    'GET /hoteles': () => json({ error: 'Servicio no disponible' }, 503),
    'GET /lugares-turisticos': () => json([])
  } });
  await page.goto('/destino?ciudad=Guayaquil');
  await page.getByRole('button', { name: /Hoteles/ }).click();
  await seen(api, '/hoteles');
  await expect(page.getByText('No hay hoteles disponibles en Guayaquil')).toBeVisible();
  await page.getByRole('button', { name: /Lugares/ }).click();
  await expect(page.getByText('No hay lugares turísticos disponibles en Guayaquil')).toBeVisible();
});

test('XT-E2E-124 | Paginación y filtro por estado reinician la consulta de usuarios', async ({ page }) => {
  const api = await openAdmin(page, 'Usuarios', {
    'GET /users': ({ query }) => json({ data: [{ ...USER, nombre: 'Página' + query.page, estado: query.estado || 'ACTIVO' }],
      pagination: { page: Number(query.page), totalPages: 2, total: 11 } })
  });
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Página2')).toBeVisible();
  await page.getByLabel('Filtrar por estado de cuenta').selectOption('BLOQUEADO');
  await seen(api, '/users', 'GET', c => c.query.estado === 'BLOQUEADO' && c.query.page === '1');
  await expect(page.getByText('Página1')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reactivar' })).toBeVisible();
});
