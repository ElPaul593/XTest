import { test, expect } from '@playwright/test';
import { RES, setup, openSeats, seat, seen } from '../tests/scenario-fixtures.js';

test('XT-COMP-01 | Iniciar sesión y consultar las reservas', async ({ page }) => {
  const api = await setup(page, { role: null });
  await page.goto('/login');
  await page.locator('#identificacion').fill('0999999999');
  await page.locator('#password').fill('ClaveE2E123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Mis Reservas' })).toBeVisible();
  await seen(api, '/reservas/mine');
});

test('XT-COMP-02 | Agregar y quitar un asiento sin duplicar el carrito', async ({ page }) => {
  const api = await openSeats(page);
  const first = seat(page, 1);
  await first.click();
  await expect(page.locator('.seat-chip')).toHaveCount(1);
  await seen(api, '/pricing/calcular-precio', 'POST', c => c.body.cantidad === 1);
  await first.click();
  await expect(page.locator('.seat-chip')).toHaveCount(0);
  await first.click();
  await expect(page.locator('.seat-chip')).toHaveCount(1);
  await expect(first).toHaveAttribute('aria-pressed', 'true');
});

for (const [id, outcome] of [['03', 'aprobada'], ['04', 'cancelada']]) {
  test('XT-COMP-' + id + ' | Compra ' + outcome + ' con pasarela simulada', async ({ page, baseURL }) => {
    const api = await openSeats(page, { enablePaymentFlow: true });
    const action = outcome === 'aprobada' ? 'Aprobar pago' : 'Cancelar pago';
    await page.route('https://paypal.test/**', async route => {
      const back = new URL('/seat-booking', baseURL);
      back.searchParams.set('orden', new URL(route.request().url()).searchParams.get('token'));
      back.searchParams.set('estado', outcome);
      // WebKit no admite respuestas 302 generadas mediante route.fulfill.
      await route.fulfill({
        contentType: 'text/html',
        body: `<meta name="viewport" content="width=device-width, initial-scale=1">
          <h1>Pasarela de prueba</h1><a href="${back.href.replaceAll('&', '&amp;')}">${action}</a>`
      });
    });
    await seat(page, 1).click();
    await expect(page.locator('.pricing-total')).toContainText(/15[,.]00/);
    await page.getByRole('button', { name: /Pagar.*con PayPal/ }).click();
    await expect(page).toHaveURL('https://paypal.test/checkout?token=ORDER-E2E');
    await page.getByRole('link', { name: action }).click();
    const approved = outcome === 'aprobada';
    await expect(page.getByRole('heading', { name: approved ? '¡Pago confirmado!' : 'Pago cancelado' })).toBeVisible();
    const posts = path => api.baseCalls.filter(c => c.method === 'POST' && c.path === path).map(c => c.body);
    expect(posts('/pagos/crear-orden')).toEqual([{ holdIds: ['hold-e2e-1'], seatNumbers: [1] }]);
    expect(posts('/pagos/capturar-orden')).toEqual(approved ? [{ orderId: 'ORDER-E2E' }] : []);
  });
}

test('XT-COMP-05 | Abrir el QR y confirmar la cancelación de la reserva', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Ver QR' }).click();
  const ticket = page.getByRole('dialog', { name: 'Tu boleto' });
  await expect(ticket).toContainText(RES.id);
  await expect(ticket.locator('svg[width="208"]')).toBeVisible();
  await ticket.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.getByRole('button', { name: 'Cancelar Reserva' }).click();
  const confirm = page.getByRole('button', { name: 'Sí, cancelar' });
  await expect(confirm).toBeVisible();
  expect(api.calls.filter(c => c.method === 'DELETE')).toHaveLength(0);
  await confirm.click();
  await seen(api, '/reservas/' + RES.id, 'DELETE');
  await expect(page.locator('.boleto-card')).toHaveCount(0);
});
