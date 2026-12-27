import { test, expect } from '@playwright/test';
import { API_URL, loginAsAdmin, registerAndLogin } from './helpers.js';

test('XT-E2E-63 | rutas: control de acceso y persistencia de crear, editar y eliminar', async ({ request }) => {
  const user = await registerAndLogin(request);
  const adminToken = await loginAsAdmin(request);
  const routeData = {
    name: 'Ruta E2E persistente',
    from: 'Quito',
    to: 'Guayaquil',
    price: 15,
    duration: 8,
    horaSalida: '08:00'
  };

  const anonymousCreate = await request.post(`${API_URL}/rutas`, { data: routeData });
  expect(anonymousCreate.status()).toBe(401);

  const forbiddenCreate = await request.post(`${API_URL}/rutas`, {
    headers: { Authorization: `Bearer ${user.token}` },
    data: routeData
  });
  expect(forbiddenCreate.status()).toBe(403);

  const created = await request.post(`${API_URL}/rutas`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: routeData
  });
  expect(created.status()).toBe(201);

  const persistedRoutes = await request.get(`${API_URL}/rutas`);
  expect(persistedRoutes.status()).toBe(200);
  const routeList = await persistedRoutes.json();
  const route = routeList.find((item) => item.name === routeData.name);
  expect(route).toBeDefined();
  const routeId = route._id || route.id;

  const updated = await request.put(`${API_URL}/rutas/${routeId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { ...routeData, price: 18 }
  });
  expect(updated.status()).toBe(200);
  expect((await updated.json()).price).toBe(18);

  const persistedUpdate = await request.get(`${API_URL}/rutas`);
  expect((await persistedUpdate.json()).find((item) => (item._id || item.id) === routeId).price).toBe(18);

  const deleted = await request.delete(`${API_URL}/rutas/${routeId}`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  expect(deleted.status()).toBe(200);
  const persistedDelete = await request.get(`${API_URL}/rutas`);
  expect((await persistedDelete.json()).some((item) => (item._id || item.id) === routeId)).toBe(false);
});
