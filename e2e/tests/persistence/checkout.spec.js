import { expect } from '@playwright/test';
import { test, mail, date } from './sandbox.js';
import { createRoute, registerAndLogin } from './helpers.js';

const hold = (api, trip, user, asientos, fecha = date) =>
  api('POST', '/asientos/reservar', user.token, { rutaId: trip._id, fecha, userId: user.id, asientos });
const mine = async (api, user) => (await api('GET', '/reservas/mine', user.token)).data;
const capture = (api, user, orderId, status = 200) =>
  api('POST', '/pagos/capturar-orden', user.token, { orderId }, status);
async function checkout(api, trip, user, fecha = date, status = 201) {
  const seatNumbers = [1, 2];
  const { holdIds } = await hold(api, trip, user, seatNumbers, fecha);
  return api('POST', '/pagos/crear-orden', user.token, { holdIds, seatNumbers }, status);
}

test('XT-E2E-100 | Tarifa decimal y descuentos de uno a seis asientos', async ({ api, admin, trip }) => {
  const { name, from, to } = trip;
  await api('PUT', '/rutas/' + trip._id, admin, { name, from, to, price: 12.35, duration: 8,
    salidas: [{ fecha: date, horaSalida: '09:30', activo: true }] });
  const updated = (await api('GET', '/rutas')).find(r => r._id === trip._id);
  expect(updated.salidas[0].horaSalida).toBe('09:30');
  for (const [cantidad, porcentajeDescuento, cents] of [
    [1, 0, 1235], [2, 5, 2346], [3, 7, 3446], [4, 10, 4446], [5, 10, 5557], [6, 10, 6669]
  ]) {
    const price = await api('POST', '/pricing/calcular-precio', null, { cantidad, rutaId: trip._id });
    expect(price).toMatchObject({ precioUnitario: 12.35, porcentajeDescuento, cantidad });
    expect(Math.round(price.total * 100)).toBe(cents);
  }
});

test('XT-E2E-101 | Un bloqueo vencido vuelve a estar disponible para otro pasajero', async ({ api, db, trip, traveler, request }) => {
  const other = await registerAndLogin(request);
  const first = await hold(api, trip, traveler, [4]);
  expect(first.expiresAt).toBeGreaterThan(Date.now());
  await db.collection('holds').updateOne({ holdId: first.holdId }, { $set: { expiresAt: new Date(0) } });
  const query = '?rutaId=' + trip._id + '&fecha=' + date;
  expect((await api('GET', '/asientos/holds' + query)).holds).toHaveLength(0);
  expect((await api('GET', '/asientos/disponibles' + query)).available).toContain(4);
  const second = await hold(api, trip, other, [4]);
  expect(second.holdId).not.toBe(first.holdId);
});

test('XT-E2E-102 | El mismo asiento se aísla por ruta y fecha', async ({ api, trip, traveler, admin, request }) => {
  const other = await registerAndLogin(request);
  const second = await createRoute(request, admin);
  const tomorrow = '2099-12-31';
  const { name, from, to } = trip;
  await api('PUT', '/rutas/' + trip._id, admin, { name, from, to, price: 15, duration: 8,
    salidas: [date, tomorrow].map(fecha => ({ fecha, horaSalida: '08:00', activo: true })) });
  const ids = [
    (await hold(api, trip, traveler, [3])).holdId,
    (await hold(api, second, other, [3])).holdId,
    (await hold(api, trip, other, [3], tomorrow)).holdId
  ];
  expect(new Set(ids).size).toBe(3);
  for (const [route, fecha, user] of [[trip, date, traveler], [second, date, other], [trip, tomorrow, other]]) {
    const query = '?rutaId=' + route._id + '&fecha=' + fecha;
    expect((await api('GET', '/asientos/holds' + query)).holds).toMatchObject([{ asiento: 3, userId: user.id }]);
  }
});

test('XT-E2E-103 | Compra, reintento de captura, boleto PDF y conciliación', async ({ api, db, admin, trip, traveler }) => {
  const summary = () => api('GET', '/pagos/admin/resumen?from=' + date + '&to=' + date, admin);
  const before = await summary();
  const price = await api('POST', '/pricing/calcular-precio', null, { cantidad: 2, rutaId: trip._id });
  const { orderId, cobro } = await checkout(api, trip, traveler);
  expect(price.total).toBe(28.5);
  expect(cobro).toEqual({ moneda: 'USD', valor: price.total.toFixed(2) });
  expect(await mine(api, traveler)).toHaveLength(0);
  const first = await capture(api, traveler, orderId);
  expect(first.boletoCorreo.enviado).toBe(true);
  expect((await capture(api, traveler, orderId)).reservaId).toBe(first.reservaId);
  expect(await mine(api, traveler)).toMatchObject([{ id: first.reservaId, status: 'reserved', seatNumbers: [1, 2] }]);
  const message = await mail(db, traveler.email, 'boleto');
  expect(message.meta.reservaId).toBe(first.reservaId);
  expect(Buffer.from(message.attachments[0].contentBase64, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
  const after = await summary();
  expect(after.ventas.total - before.ventas.total).toBeCloseTo(28.5, 2);
  expect(after.ventas.cantidad - before.ventas.cantidad).toBe(1);
  expect(after.ventas.ultimas[0]).toMatchObject({ orderId, estado: 'PAGADO', total: price.total });
  await api('POST', '/boletos/' + first.reservaId + '/reenviar-correo', traveler.token, {});
  expect((await mail(db, traveler.email, 'boleto', 2)).meta.reservaId).toBe(first.reservaId);
});

test('XT-E2E-104 | Otro titular no puede capturar la orden', async ({ api, trip, traveler, request }) => {
  const other = await registerAndLogin(request);
  const { orderId } = await checkout(api, trip, traveler);
  await capture(api, other, orderId, 404);
  expect(await mine(api, other)).toHaveLength(0);
  expect(await mine(api, traveler)).toHaveLength(0);
  expect((await capture(api, traveler, orderId)).reservaId).toBeTruthy();
});

test('XT-E2E-105 | Orden inválida, salida inactiva o pasada no producen compra', async ({ api, trip, traveler }) => {
  await api('POST', '/pagos/crear-orden', traveler.token, { seatNumbers: [1, 1], holdIds: ['a', 'b'] }, 400);
  for (const fecha of ['2099-12-31', '2020-01-01']) {
    const rejected = await checkout(api, trip, traveler, fecha, 409);
    expect(rejected.error || rejected.message).toMatch(/salida/i);
  }
  expect(await mine(api, traveler)).toHaveLength(0);
});

for (const action of ['aprobar', 'rechazar']) {
  test('XT-E2E-' + (action === 'aprobar' ? 106 : 107) + ' | ' + action + ' un pago pendiente una sola vez', async ({ api, db, trip, traveler, admin }) => {
    const { orderId } = await checkout(api, trip, traveler);
    // El flujo normal autoaprueba. Recrear una orden pendiente histórica.
    const result = await db.collection('pagos').updateOne({ orderId, estado: 'CREADA' }, { $set: { estado: 'EN_REVISION' } });
    expect(result.modifiedCount).toBe(1);
    const pending = async () => (await api('GET', '/pagos/admin/pendientes', admin)).map(p => p.orderId);
    expect(await pending()).toContain(orderId);
    const path = '/pagos/admin/' + orderId + '/' + action;
    const decision = await api('POST', path, admin, { motivo: 'Revisión E2E' });
    expect(decision.estado).toBe(action === 'aprobar' ? 'PAGADO' : 'RECHAZADO');
    await api('POST', path, admin, {}, 409);
    expect(await pending()).not.toContain(orderId);
    expect(await mine(api, traveler)).toHaveLength(action === 'aprobar' ? 1 : 0);
  });
}

test('XT-E2E-108 | Ingresos, retiros y comisiones del reporte simulado de pasarela', async ({ api, admin }) => {
  const { pasarela } = await api('GET', '/pagos/admin/resumen', admin);
  expect(pasarela).toMatchObject({ modo: 'simulado', ingresos: 30, retiros: 10, comisiones: 1.25, egresos: 11.25 });
  expect(pasarela.movimientos).toHaveLength(2);
});

test('XT-E2E-116 | Reporte de reservas, ventas y destino por fecha de creación', async ({ api, admin, trip, traveler, db, page }, testInfo) => {
  const { orderId } = await checkout(api, trip, traveler);
  const { reservaId } = await capture(api, traveler, orderId);
  const payment = await db.collection('pagos').findOne({ orderId });
  expect(String(payment.reserva)).toBe(reservaId);
  // Aislar el día de compra del día de viaje y del reloj del runner.
  const day = '2021-01-' + (11 + testInfo.retry * 2);
  await db.collection('reservas').updateOne({ _id: payment.reserva }, { $set: { createdAt: new Date(day + 'T13:00:00Z') } });
  const panel = async d => (await api('GET', '/stats/panel?from=' + d + '&to=' + d, admin)).data;
  const stats = await panel(day);
  expect(stats.general).toMatchObject({ totalReservas: 1, asientosVendidos: 2, ingresos: 28.5, ahorroClientes: 1.5 });
  expect(stats.porRuta).toMatchObject([{ id: trip._id, asientos: 2, ingresos: 28.5 }]);
  expect(stats.porDestino).toMatchObject([{ ciudad: trip.to, asientos: 2, ingresos: 28.5 }]);
  expect((await panel('2021-01-12')).general.totalReservas).toBe(0);
  await page.addInitScript(token => localStorage.setItem('token', token), admin);
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Estadísticas', exact: true }).click();
  await expect(page.getByText('Rutas más usadas', { exact: true })).toBeVisible();
  await page.locator('#stats-desde').fill(day);
  await expect(page.locator('.admin-stats__cuerpo:not(.is-cargando)')).toBeVisible();
  await page.locator('#stats-hasta').fill(day);
  const destination = page.locator('.viz-card').filter({ hasText: 'Destinos favoritos' });
  await expect(destination.locator('.viz-hbar__fila')).toHaveCount(1);
  await expect(destination.locator('.viz-hbar__fila')).toContainText(trip.to);
  await expect(destination.locator('.viz-hbar__fila')).toHaveAttribute('title', /: 2$/);
  const monthly = page.locator('.viz-card').filter({ hasText: 'Reservas por mes' });
  await monthly.getByRole('button', { name: 'Ver tabla' }).click();
  await expect(monthly.locator('tbody td')).toHaveText('1');
  await page.getByRole('button', { name: 'Ingresos', exact: true }).click();
  await expect(page.locator('.viz-card--ancha .viz-hbar__fila')).toHaveAttribute('title', /28[,.]50/);
});

for (const outcome of ['aprobada', 'cancelada']) {
  test('XT-E2E-' + (outcome === 'aprobada' ? 117 : 118) + ' | Reserva rápida con orden local ' + outcome, async ({ api, db, page, trip, traveler }) => {
    await page.addInitScript(token => localStorage.setItem('token', token), traveler.token);
    let orderId;
    await page.route('https://paypal.test/**', async route => {
      const id = new URL(route.request().url()).searchParams.get('token');
      orderId = id;
      const back = new URL('/seat-booking', 'http://127.0.0.1:5174');
      back.search = new URLSearchParams({ orden: id, estado: outcome }).toString();
      await route.fulfill({ status: 302, headers: { location: back.href }, body: '' });
    });
    await page.goto('/dashboard');
    await page.getByRole('button', { name: /Reserva rápida/ }).click();
    await page.getByLabel('Ruta', { exact: true }).selectOption(trip._id);
    await page.getByLabel('Salida disponible').selectOption(date);
    await page.getByRole('button', { name: 'Ver asientos disponibles' }).click();
    for (const n of [1, 2]) await page.getByRole('button', { name: new RegExp('^Asiento ' + n + ',') }).click();
    await expect(page.locator('.pricing-total')).toContainText(/28[,.]50/);
    await page.getByRole('button', { name: /Pagar.*con PayPal/ }).click();
    const approved = outcome === 'aprobada';
    await expect(page.getByRole('heading', { name: approved ? '¡Pago confirmado!' : 'Pago cancelado' })).toBeVisible();
    expect(orderId).toBeTruthy();
    const payment = await db.collection('pagos').findOne({ orderId });
    expect(payment).toMatchObject({ moneda: 'USD', total: 28.50, estado: approved ? 'PAGADO' : 'CREADA' });
    expect(await mine(api, traveler)).toHaveLength(approved ? 1 : 0);
    if (approved) {
      await page.goto('/dashboard');
      await page.getByRole('button', { name: 'Ver QR' }).click();
      await expect(page.getByRole('dialog', { name: 'Tu boleto' })).toBeVisible();
    }
  });
}
