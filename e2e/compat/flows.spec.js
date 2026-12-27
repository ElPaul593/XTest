import { test, expect } from '@playwright/test';
import { setup, openSeats, seat, seen } from '../tests/scenario-fixtures.js';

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
