import { test, expect } from '@playwright/test';
import { API_URL, registerAndLogin } from './helpers.js';

test('XT-E2E-64 | calificaciones: crear, consultar, actualizar y eliminar usando MongoDB real', async ({ request }) => {
  const user = await registerAndLogin(request);
  const reference = '507f1f77bcf86cd799439011';
  const data = {
    tipo: 'lugarTuristico',
    referencia: reference,
    calificacion: 4,
    recomendacion: 'Prueba de persistencia E2E'
  };

  const unauthorized = await request.post(`${API_URL}/calificaciones`, { data });
  expect(unauthorized.status()).toBe(401);

  const created = await request.post(`${API_URL}/calificaciones`, {
    headers: { Authorization: `Bearer ${user.token}` },
    data
  });
  expect(created.status()).toBe(201);
  const rating = await created.json();

  const persistedRatings = await request.get(`${API_URL}/calificaciones?usuario=${user.id}`, {
    headers: { Authorization: `Bearer ${user.token}` }
  });
  expect(persistedRatings.status()).toBe(200);
  expect(await persistedRatings.json()).toEqual(
    expect.arrayContaining([expect.objectContaining({
      _id: rating._id,
      referencia: reference,
      calificacion: 4
    })])
  );

  const updated = await request.put(`${API_URL}/calificaciones/${rating._id}`, {
    headers: { Authorization: `Bearer ${user.token}` },
    data: { calificacion: 5, recomendacion: 'Actualizada en MongoDB' }
  });
  expect(updated.status()).toBe(200);
  expect((await updated.json()).calificacion).toBe(5);

  const persistedUpdate = await request.get(`${API_URL}/calificaciones/${rating._id}`, {
    headers: { Authorization: `Bearer ${user.token}` }
  });
  expect((await persistedUpdate.json()).recomendacion).toBe('Actualizada en MongoDB');

  const deleted = await request.delete(`${API_URL}/calificaciones/${rating._id}`, {
    headers: { Authorization: `Bearer ${user.token}` }
  });
  expect(deleted.status()).toBe(200);
  const missing = await request.get(`${API_URL}/calificaciones/${rating._id}`, {
    headers: { Authorization: `Bearer ${user.token}` }
  });
  expect(missing.status()).toBe(404);
});
