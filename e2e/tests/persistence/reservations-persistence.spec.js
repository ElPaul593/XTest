import { test, expect } from '@playwright/test';
import { API_URL, createRoute, loginAsAdmin, registerAndLogin } from './helpers.js';

test('XT-E2E-62 | reservas: reserva de asiento, conflicto y cancelación quedan persistidos', async ({ request }) => {
  const user = await registerAndLogin(request);
  const adminToken = await loginAsAdmin(request);
  const route = await createRoute(request, adminToken);
  const reservationData = {
    ruta: route._id,
    seatNumbers: [1],
    fecha: '2099-12-30'
  };

  const unauthorized = await request.post(`${API_URL}/reservas`, { data: reservationData });
  expect(unauthorized.status()).toBe(401);

  const created = await request.post(`${API_URL}/reservas`, {
    headers: { Authorization: `Bearer ${user.token}` },
    data: reservationData
  });
  expect(created.status(), `route=${JSON.stringify(route)} body=${await created.text()}`).toBe(201);
  const reservation = (await created.json()).data;
  const reservationId = reservation._id || reservation.id;

  const persistedReservations = await request.get(`${API_URL}/reservas/mine`, {
    headers: { Authorization: `Bearer ${user.token}` }
  });
  expect(persistedReservations.status()).toBe(200);
  expect((await persistedReservations.json()).data).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: reservationId, seatNumber: 1 })])
  );

  const duplicateSeat = await request.post(`${API_URL}/reservas`, {
    headers: { Authorization: `Bearer ${user.token}` },
    data: reservationData
  });
  expect(duplicateSeat.status()).toBe(409);

  const cancelled = await request.delete(`${API_URL}/reservas/${reservationId}`, {
    headers: { Authorization: `Bearer ${user.token}` }
  });
  expect(cancelled.status()).toBe(200);

  const persistedCancellation = await request.get(`${API_URL}/reservas/mine`, {
    headers: { Authorization: `Bearer ${user.token}` }
  });
  expect((await persistedCancellation.json()).data).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: reservationId, status: 'cancelled' })])
  );
});
