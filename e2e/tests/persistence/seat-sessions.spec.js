import { expect } from '@playwright/test';
import { seat } from '../scenario-fixtures.js';
import { test as base, date } from './sandbox.js';
import { registerAndLogin } from './helpers.js';

// Cada pasajero utiliza su propio contexto, token y almacenamiento de navegador.
const test = base.extend({
  passengers: async ({ page, traveler, request, trip, browser, baseURL }, use) => {
    const other = await registerAndLogin(request);
    const second = await browser.newPage({ baseURL });
    const url = '/seat-booking?ruta=' + trip._id + '&fecha=' + date + '&hora=08:00';
    try {
      await Promise.all([[page, traveler], [second, other]].map(async ([tab, user]) => {
        await tab.addInitScript(token => localStorage.setItem('token', token), user.token);
        await tab.goto(url);
        await expect(seat(tab, 1)).toBeEnabled();
      }));
      await use({ second, other });
    } finally {
      await second.close();
    }
  }
});

async function pay(page) {
  await seat(page, 1).click();
  await page.getByRole('button', { name: /Pagar.*con PayPal/ }).click();
}

test('XT-E2E-133 | Un pasajero libera el bloqueo y el otro puede adquirirlo', async ({
  page, passengers, api, trip, traveler
}) => {
  const { second, other } = passengers;
  const holds = async () => (await api('GET', '/asientos/holds?rutaId=' + trip._id + '&fecha=' + date)).holds;
  // Interrumpir solo la creación de la orden para mantener el bloqueo real en el carrito.
  for (const tab of [page, second]) {
    await tab.route('**/api/pagos/crear-orden', route =>
      route.fulfill({ status: 502, json: { message: 'Orden interrumpida en la prueba' } }));
  }
  await pay(page);
  await expect(page.getByText('Orden interrumpida en la prueba')).toBeVisible();
  await expect(page.locator('.cart-panel__timer')).toBeVisible();
  expect(await holds()).toMatchObject([{ asiento: 1, userId: traveler.id }]);
  await second.reload();
  await expect(seat(second, 1)).toHaveAccessibleName(/bloqueado por otro pasajero/);
  await expect(seat(second, 1)).toBeDisabled();
  await expect(seat(second, 2)).toBeEnabled();
  await page.getByRole('button', { name: 'Liberar el asiento 1', exact: true }).click();
  await expect.poll(holds).toEqual([]);
  await expect(page.locator('.seat-chip')).toHaveCount(0);
  await second.reload();
  await expect(seat(second, 1)).toBeEnabled();
  await pay(second);
  await expect(second.getByText('Orden interrumpida en la prueba')).toBeVisible();
  expect(await holds()).toMatchObject([{ asiento: 1, userId: other.id }]);
});

test('XT-E2E-134 | El asiento comprado queda vendido y solo el titular recibe la reserva', async ({
  page, passengers, api, traveler, baseURL, db, trip
}) => {
  const { second, other } = passengers;
  await page.route('https://paypal.test/**', async route => {
    const back = new URL('/seat-booking', baseURL);
    back.searchParams.set('orden', new URL(route.request().url()).searchParams.get('token'));
    back.searchParams.set('estado', 'aprobada');
    await route.fulfill({ status: 302, headers: { location: back.href }, body: '' });
  });
  await pay(page);
  await expect(page.getByRole('heading', { name: '¡Pago confirmado!' })).toBeVisible();
  await second.reload();
  await expect(seat(second, 1)).toBeDisabled();
  const key = { rutaId: trip._id, fecha: date };
  const retry = await api('POST', '/asientos/reservar', other.token,
    { ...key, userId: other.id, asientos: [1] }, 409);
  expect(retry.error).toMatch(/ya fue vendido/);

  // Con el respaldo local, el bloqueo puede seguir visible tras la captura.
  // Agotar su plazo sin tocar la reserva para aislar el efecto de la venta.
  await db.collection('holds').updateOne({ ...key, asiento: 1, userId: traveler.id },
    { $set: { expiresAt: new Date(0) } });
  const query = '?' + new URLSearchParams(key);
  expect((await api('GET', '/asientos/holds' + query)).holds).toEqual([]);
  expect((await api('GET', '/asientos/disponibles' + query)).available).not.toContain(1);
  await second.reload();
  await expect(seat(second, 1)).toHaveAccessibleName(/vendido/);
  await expect(seat(second, 1)).toBeDisabled();
  await expect(seat(second, 2)).toBeEnabled();
  const mine = async user => (await api('GET', '/reservas/mine', user.token)).data;
  expect(await mine(traveler)).toMatchObject([{ seatNumbers: [1] }]);
  expect(await mine(other)).toEqual([]);
});
