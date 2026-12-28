import { expect } from '@playwright/test';
import { randomUUID, randomInt } from 'node:crypto';
import { test, mail } from './sandbox.js';
import { newUser } from './helpers.js';

const password = 'NuevaClaveE2E123!';
const login = (api, user, key, status = 200) =>
  api('POST', '/auth/login', null, { pasaporte: user.pasaporte, password: key }, status);

function national() {
  const base = '170' + randomInt(100000, 1000000);
  const sum = [...base].reduce((n, d, i) => {
    const value = Number(d) * (i % 2 ? 1 : 2);
    return n + (value > 9 ? value - 9 : value);
  }, 0);
  const user = newUser();
  delete user.pasaporte;
  return { ...user, cedula: base + (10 - sum % 10) % 10, paisOrigen: 'Ecuador', provincia: 'Pichincha' };
}

test('XT-E2E-91 | Registro nacional, dígito de control y documento duplicado', async ({ api }) => {
  const user = national();
  const invalid = user.cedula.slice(0, 9) + (Number(user.cedula.at(-1)) + 1) % 10;
  await api('POST', '/auth/register', null, { ...user, cedula: invalid }, 400);
  await api('POST', '/auth/register', null, user, 201);
  await api('POST', '/auth/register', null, { ...user, email: newUser().email }, 409);
  const { token } = await api('POST', '/auth/login', null, { cedula: user.cedula, password: user.password });
  expect(await api('GET', '/users/me', token)).toMatchObject({ cedula: user.cedula, provincia: 'Pichincha' });
});

test('XT-E2E-92 | Campos obligatorios de registro', async ({ api }) => {
  for (const key of ['email', 'nombre', 'apellido', 'telefono', 'password']) {
    const user = newUser();
    delete user[key];
    await api('POST', '/auth/register', null, user, 400);
  }
});

test('XT-E2E-93 | Reenvío sustituye el enlace anterior y la verificación es de un solo uso', async ({ db, api, traveler }) => {
  const email = traveler.email;
  const link = async n => (await mail(db, email, 'verificar-email', n)).text.match(/\/auth\/verify-email\/[\w-]+/)[0];
  const first = await link(1);
  await api('POST', '/auth/resend-verification', null, { email }, 429);
  await db.collection('users').updateOne({ email }, { $set: { emailUltimoEnvio: new Date(0) } });
  await api('POST', '/auth/resend-verification', null, { email });
  const second = await link(2);
  expect(second).not.toBe(first);
  await api('GET', first, null, undefined, 400);
  expect(await api('GET', second)).toMatchObject({ ok: true });
  await api('GET', second, null, undefined, 400);
  expect(await db.collection('users').findOne({ email })).toMatchObject({ emailVerificado: true });
});

test('XT-E2E-94 | Recuperar una cuenta dada de baja con código y rechazar su reutilización', async ({ db, api, traveler }) => {
  const { pasaporte, email } = traveler;
  await api('DELETE', '/users/me', traveler.token);
  await login(api, traveler, traveler.password, 410);
  const { recoveryId } = await api('POST', '/auth/recovery/request', null, { email, pasaporte, purpose: 'account' });
  const code = (await mail(db, email, 'recuperacion-cuenta')).text.match(/\b\d{6}\b/)[0];
  const data = { recoveryId, code, password };
  await api('POST', '/auth/recovery/confirm', null, data);
  await api('POST', '/auth/recovery/confirm', null, data, 400);
  await login(api, traveler, password);
});

for (const expired of [false, true]) {
  test(expired ? 'XT-E2E-96 | Rechazar enlace caducado' : 'XT-E2E-95 | Restablecer clave y rechazar enlace consumido', async ({ db, api, traveler }) => {
    const { email } = traveler;
    await api('POST', '/auth/forgot-password', null, { email });
    const message = await mail(db, email, 'reset-password');
    const path = '/auth/reset-password/' + message.text.match(/resetToken=([\w-]+)/)[1];
    expect((await api('GET', path)).valid).toBe(true);
    if (expired) {
      await db.collection('users').updateOne({ email }, { $set: { resetPasswordExpires: new Date(0) } });
    } else {
      await api('POST', path, null, { password });
      await login(api, traveler, traveler.password, 401);
    }
    await api('POST', path, null, { password: 'OtraClave123!' }, 400);
    await login(api, traveler, expired ? traveler.password : password);
  });
}

test('XT-E2E-97 | Persistir correo y teléfono, rechazar clave actual equivocada', async ({ traveler, api }) => {
  const changes = { email: newUser().email, telefono: '0987654321' };
  await api('PUT', '/users/me', traveler.token, changes);
  await api('PUT', '/users/me', traveler.token, { currentPassword: 'Incorrecta!', password, passwordConfirmation: password }, 400);
  const { token } = await login(api, traveler, traveler.password);
  expect(await api('GET', '/users/me', token)).toMatchObject(changes);
});

test('XT-E2E-98 | Google simulado solicita completar el registro y vincula una cuenta existente', async ({ db, api }) => {
  const user = newUser();
  const credential = randomUUID();
  const { nombre, apellido, email } = user;
  await db.collection('e2e_google').insertOne({ credential, nombre, apellido, email, googleId: randomUUID() });
  const google = () => api('POST', '/auth/google', null, { credential });
  expect(await google()).toMatchObject({ requiereRegistro: true, perfil: { email } });
  const account = await api('POST', '/auth/register', null, user, 201);
  const session = await google();
  expect(session.role).toBe('user');
  expect(await api('GET', '/users/me', session.token)).toMatchObject({ email, pasaporte: user.pasaporte });
  expect(await db.collection('users').countDocuments({ email })).toBe(1);
  expect(account.data.id).toBeTruthy();
});

test('XT-E2E-99 | Recomendaciones por provincia con destino y preferencia persistidos', async ({ api, admin, traveler }) => {
  const user = { ...national(), preferencias: ['Museo'] };
  const { data } = await api('POST', '/auth/register', null, user, 201);
  const { token } = await api('POST', '/auth/login', null, { cedula: user.cedula, password: user.password });
  const nombre = 'Museo ' + randomUUID();
  await api('POST', '/lugares-turisticos', admin, { nombre, ciudad: 'Cuenca', direccion: 'Centro', tipo: 'Museo', precioEntrada: 4 }, 201);
  const places = await api('GET', '/lugares-turisticos?ciudad=Cuenca');
  const referencia = places.find(p => p.nombre === nombre)._id;
  await api('POST', '/calificaciones', token, { tipo: 'lugarTuristico', referencia, calificacion: 5, recomendacion: 'Museo recomendado' }, 201);
  const path = '/recomendaciones/ver-recomendados?ciudadDestino=Cuenca&usuarioId=';
  const result = await api('GET', path + data.id, token);
  expect(result.usuario.provincia).toBe('Pichincha');
  expect(JSON.stringify(result.recomendados)).toContain(nombre);
  const foreign = await api('GET', path + traveler.id, traveler.token, undefined, 400);
  expect(foreign.error).toMatch(/provincia/);
});

test('XT-E2E-130 | Acceso con identidad Google controlada desde login y registro', async ({ page, db, api }) => {
  const user = newUser();
  const credential = randomUUID();
  const { nombre, apellido, email } = user;
  await db.collection('e2e_google').insertOne({ credential, nombre, apellido, email, googleId: randomUUID() });
  await page.route('**/api/auth/google/config', route => route.fulfill({ json: { habilitado: true, clientId: 'google-e2e' } }));
  await page.addInitScript(credential => {
    let callback;
    window.google = { accounts: { id: {
      initialize: options => { callback = options.callback; },
      renderButton: element => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Identidad Google E2E';
        button.onclick = () => callback({ credential });
        element.replaceChildren(button);
      }
    } } };
  }, credential);
  const signIn = async () => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Identidad Google E2E' }).click();
  };
  await signIn();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.locator('#email')).toHaveValue(email);
  await expect(page.locator('#nombre')).toHaveValue(nombre);
  await page.getByRole('button', { name: 'Extranjeros' }).click();
  await page.locator('#pasaporte').fill(user.pasaporte);
  await page.locator('#paisOrigen').selectOption(user.paisOrigen);
  await page.locator('#telefono').fill(user.telefono);
  await page.locator('#password').fill(user.password);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('status')).toContainText('Usuario registrado con éxito');
  await signIn();
  await expect(page).toHaveURL(/\/dashboard$/);
  const token = await page.evaluate(() => localStorage.getItem('token'));
  expect(await api('GET', '/users/me', token)).toMatchObject({ email, pasaporte: user.pasaporte });
});

test('XT-E2E-131 | Ranking provincial y global con preferencias opuestas y los mismos votos', async ({ api, traveler, admin }) => {
  const user = { ...national(), preferencias: ['Museo'] };
  const { data } = await api('POST', '/auth/register', null, user, 201);
  const { token } = await api('POST', '/auth/login', null, { cedula: user.cedula, password: user.password });
  await api('PUT', '/users/me', traveler.token, { preferencias: ['Parque'], pasaporte: 'CAMBIO123' });
  expect((await api('GET', '/users/me', traveler.token)).pasaporte).toBe(traveler.pasaporte);
  const ids = [];
  for (const tipo of ['Museo', 'Parque']) {
    const nombre = tipo + ' ' + randomUUID();
    await api('POST', '/lugares-turisticos', admin, { nombre, ciudad: 'Ambato', direccion: 'Centro', tipo, precioEntrada: 2 }, 201);
    const places = await api('GET', '/lugares-turisticos?ciudad=Ambato');
    const referencia = places.find(p => p.nombre === nombre)._id;
    ids.push(referencia);
    await api('POST', '/calificaciones', token, { tipo: 'lugarTuristico', referencia, calificacion: 4, recomendacion: 'Recomendado' }, 201);
  }
  const ranking = async id => (await api('GET', '/recomendaciones?ciudad=Ambato&usuarioId=' + id))
    .filter(place => ids.includes(place._id)).map(place => place.tipo);
  expect(await ranking(data.id)).toEqual(['Museo', 'Parque']);
  expect(await ranking(traveler.id)).toEqual(['Parque', 'Museo']);
});

test('XT-E2E-132 | La clasificación de hoteles refleja altas, cambios y eliminación de votos', async ({ api, admin, traveler }) => {
  const nombre = 'Hotel ' + randomUUID();
  await api('POST', '/hoteles', admin, { nombre, ciudad: 'Manta', direccion: 'Malecón', precioPromedio: 60 }, 201);
  const referencia = (await api('GET', '/hoteles?ciudad=Manta')).find(h => h.nombre === nombre)._id;
  const ranking = async () => (await api('GET', '/recomendaciones?ciudad=Manta&tipo=hotel&usuarioId=' + traveler.id))
    .find(h => h._id === referencia);
  expect(await ranking()).toBeUndefined();
  const vote = await api('POST', '/calificaciones', traveler.token, {
    referencia, tipo: 'hotel', calificacion: 3, recomendacion: 'Buen servicio'
  }, 201);
  expect(await ranking()).toMatchObject({ score: 3, totalCalificaciones: 1 });
  await api('PUT', '/calificaciones/' + vote._id, traveler.token, { calificacion: 5, recomendacion: 'Excelente' });
  expect(await ranking()).toMatchObject({ score: 5, totalCalificaciones: 1 });
  await api('DELETE', '/calificaciones/' + vote._id, traveler.token);
  expect(await ranking()).toBeUndefined();
});
