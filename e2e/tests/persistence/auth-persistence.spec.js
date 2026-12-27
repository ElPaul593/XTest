import { test, expect } from '@playwright/test';
import { API_URL, newUser } from './helpers.js';

test('XT-E2E-61 | registro desde la SPA persiste en MongoDB y permite iniciar sesión', async ({ page, request }) => {
  const user = newUser();

  await page.goto('/register');
  await page.getByRole('button', { name: 'Extranjeros' }).click();
  await page.locator('#pasaporte').fill(user.pasaporte);
  await page.locator('#paisOrigen').selectOption(user.paisOrigen);
  await page.locator('#email').fill(user.email);
  await page.locator('#nombre').fill(user.nombre);
  await page.locator('#apellido').fill(user.apellido);
  await page.locator('#telefono').fill(user.telefono);
  await page.locator('#password').fill(user.password);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('status')).toContainText('Usuario registrado con éxito');

  const login = await request.post(`${API_URL}/auth/login`, {
    data: { pasaporte: user.pasaporte, password: user.password }
  });
  expect(login.status()).toBe(200);
  const { token } = await login.json();

  const profile = await request.get(`${API_URL}/users/me`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  expect(profile.status()).toBe(200);
  expect(await profile.json()).toMatchObject({
    pasaporte: user.pasaporte,
    email: user.email,
    preferencias: []
  });

  await page.goto('/login');
  await page.getByRole('button', { name: 'Pasaporte' }).click();
  await page.locator('#identificacion').fill(user.pasaporte);
  await page.locator('#password').fill(user.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Confirma tu correo electrónico' })).toBeVisible();
  await page.getByRole('button', { name: 'Lo haré luego' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('token'))).not.toBeNull();

  const rejectedLogin = await request.post(`${API_URL}/auth/login`, {
    data: { pasaporte: user.pasaporte, password: 'clave-incorrecta' }
  });
  expect(rejectedLogin.status()).toBe(401);
  const unauthorizedProfile = await request.get(`${API_URL}/users/me`);
  expect(unauthorizedProfile.status()).toBe(401);
});
