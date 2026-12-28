import { expect } from '@playwright/test';
import { test, date, mail } from './sandbox.js';
import { newUser } from './helpers.js';

const click = (container, name) => container.getByRole('button', { name, exact: true }).click();
async function panel(page, token, tab) {
  await page.addInitScript(t => localStorage.setItem('token', t), token);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Panel de Administración' })).toBeVisible();
  if (tab !== 'Usuarios') await click(page, tab);
}

test('XT-E2E-125 | Alta, edición de rol, bloqueo, reactivación y eliminación sin historial', async ({ api, page, admin }) => {
  const user = newUser();
  await panel(page, admin, 'Usuarios');
  const form = page.locator('.user-form');
  await form.locator('select').first().selectOption('Extranjero');
  for (const [label, field] of [['Pasaporte', 'pasaporte'], ['Correo electrónico', 'email'],
    ['Nombre', 'nombre'], ['Apellido', 'apellido'], ['Teléfono', 'telefono'], ['Contraseña', 'password']]) {
    await form.getByPlaceholder(label, { exact: true }).fill(user[field]);
  }
  await click(form, 'Crear');
  await expect(page.getByText('Usuario creado', { exact: true })).toBeVisible();
  await page.getByPlaceholder('Buscar por nombre/cédula…').fill(user.pasaporte);
  const row = page.getByRole('row').filter({ hasText: user.pasaporte });
  await click(row, 'Editar');
  await row.locator('select').selectOption('AGENTE');
  await click(row, 'Guardar');
  await expect(row).toContainText('AGENTE');
  const login = status => api('POST', '/auth/login', null, { pasaporte: user.pasaporte, password: user.password }, status);
  expect((await login(200)).role).toBe('agente');
  for (const action of ['Bloquear', 'Reactivar']) {
    await click(row, action);
    if (action === 'Bloquear') await page.locator('#motivo-estado').fill('Control de acceso E2E');
    await click(page.getByRole('dialog'), action);
    await expect(row.getByRole('button', { name: action === 'Bloquear' ? 'Reactivar' : 'Bloquear' })).toBeVisible();
    await login(action === 'Bloquear' ? 403 : 200);
  }
  await click(row, 'Eliminar');
  await click(page.getByRole('dialog'), 'Eliminar o bloquear');
  await expect(page.getByText('Usuario eliminado', { exact: true })).toBeVisible();
  await expect(row).toHaveCount(0);
  await login(401);
});

test('XT-E2E-126 | Baja administrativa con historial conserva la reserva y bloquea el acceso', async ({ admin, traveler, trip, api }) => {
  await api('POST', '/reservas', traveler.token, { ruta: trip._id, seatNumbers: [4], fecha: date }, 201);
  const result = await api('DELETE', '/users/' + traveler.id, admin);
  expect(result).toMatchObject({ deleted: false, blocked: true });
  await api('GET', '/users/me', traveler.token, undefined, 403);
  const history = await api('GET', '/boletos/admin?q=' + traveler.pasaporte, admin);
  expect(history.data).toMatchObject([{ pasajero: { id: traveler.id }, asientos: [4] }]);
});

test('XT-E2E-127 | Crear, programar, editar y retirar una ruta desde el panel', async ({ page, admin, api }) => {
  const from = 'Quito', to = 'Guayaquil';
  await panel(page, admin, 'Rutas');
  await page.locator('#ruta-origen').selectOption(from);
  await page.locator('#ruta-destino').selectOption(to);
  await page.locator('#ruta-precio').fill('12.35');
  await page.locator('#ruta-duracion').fill('8');
  await click(page, '+ Agregar salida');
  await click(page, 'Crear ruta');
  await expect(page.getByText('Salida incompleta', { exact: true })).toBeVisible();
  await page.locator('.date-picker__trigger').click();
  await click(page, 'Mes siguiente');
  await click(page.getByRole('dialog', { name: 'Seleccionar fecha' }), '15');
  await page.getByLabel('Hora', { exact: true }).fill('08:30');
  await click(page, 'Crear ruta');
  await expect(page.getByText('Ruta creada', { exact: true })).toBeVisible();
  await page.getByLabel('Filtrar por origen').selectOption(from);
  await page.getByLabel('Filtrar por destino').selectOption(to);
  const row = page.getByRole('row').filter({ hasText: to });
  await expect(row).toContainText('12.35');
  await click(row, 'Editar');
  await page.getByLabel('Hora', { exact: true }).fill('09:45');
  await page.locator('#ruta-precio').fill('13.55');
  await click(page, 'Guardar cambios');
  await expect(row).toContainText('13.55');
  const find = async () => (await api('GET', '/rutas')).find(r => r.from === from && r.to === to);
  expect(await find()).toMatchObject({ price: 13.55, salidas: [{ horaSalida: '09:45', activo: true }] });
  await click(row, 'Eliminar');
  await click(page.getByRole('dialog'), 'Eliminar ruta');
  await expect(page.getByText('Ruta eliminada', { exact: true })).toBeVisible();
  expect(await find()).toBeUndefined();
});

test('XT-E2E-128 | Publicar, editar y eliminar un lugar visible para el viajero', async ({ browser, page, admin, traveler }) => {
  await panel(page, admin, 'Lugares');
  await click(page, 'Agregar lugar');
  const name = 'Galería ' + traveler.pasaporte;
  for (const [field, value] of Object.entries({ nombre: name, ciudad: 'Loja', precio: '3', direccion: 'Centro',
    horario: 'Lunes a viernes', imagen: 'https://example.test/museo.png' })) {
    await page.locator('#lugar-' + field).fill(value);
  }
  await click(page, 'Crear lugar');
  await page.getByPlaceholder('Buscar lugar...').fill(name);
  const row = page.getByRole('row').filter({ hasText: name });
  await click(row, 'Editar');
  await page.locator('#lugar-nombre').fill(name + ' Municipal');
  await click(page, 'Actualizar lugar');
  await expect(row).toContainText('Municipal');
  const visitor = await browser.newPage({ baseURL: 'http://127.0.0.1:5174' });
  try {
    await visitor.route('https://example.test/**', route => route.abort());
    await visitor.addInitScript(t => localStorage.setItem('token', t), traveler.token);
    await visitor.goto('/destino?ciudad=Loja');
    await visitor.getByRole('button', { name: /Lugares/ }).click();
    await expect(visitor.locator('.item-card').filter({ hasText: name + ' Municipal' })).toBeVisible();
    await click(row, 'Eliminar');
    await click(page.getByRole('dialog'), 'Eliminar lugar');
    await expect(page.getByText('Lugar eliminado', { exact: true })).toBeVisible();
    await visitor.reload();
    await visitor.getByRole('button', { name: /Lugares/ }).click();
    await expect(visitor.getByText('No hay lugares turísticos disponibles en Loja')).toBeVisible();
  } finally { await visitor.close(); }
});

test('XT-E2E-129 | Administrar abordaje, reenvío y cancelación de un boleto desde el panel', async ({ page, admin, traveler, trip, api, db }) => {
  await api('POST', '/reservas', traveler.token, { ruta: trip._id, seatNumbers: [7], fecha: date }, 201);
  await panel(page, admin, 'Boletos');
  await page.getByLabel('Buscar boletos').fill(traveler.pasaporte);
  await page.getByLabel('Fecha del viaje').fill(date);
  const card = page.locator('.boleto-card').filter({ hasText: traveler.pasaporte });
  await click(card, 'Abordó');
  await expect(card.locator('.boleto-card__estado')).toContainText('Abordó');
  await click(card, 'Desmarcar');
  await expect(card.locator('.boleto-card__estado')).toContainText('por abordar');
  await click(card, 'Reenviar');
  expect((await mail(db, traveler.email, 'boleto')).attachments[0].contentType).toBe('application/pdf');
  await click(card, 'Cancelar');
  await click(page.getByRole('dialog'), 'Cancelar boleto');
  await expect(card.locator('.boleto-card__estado')).toContainText('Cancelado');
  await expect(card.getByRole('button', { name: 'Abordó' })).toHaveCount(0);
});
