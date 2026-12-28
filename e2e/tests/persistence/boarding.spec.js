import { expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { test, date, mail } from './sandbox.js';
import { newUser, createRoute } from './helpers.js';

const backend = createRequire(new URL('../../../backend/package.json', import.meta.url));
const verify = (api, token, codigo, status = 200) => api('POST', '/agente/verificar', token, { codigo }, status);
const tripState = (api, token, trip) => api('GET', '/agente/rutas/' + trip._id + '/viaje?fecha=' + date, token);
async function employee(api, admin, trip, role = 'VERIFICADOR') {
  const user = newUser();
  const staff = await api('POST', '/users', admin, { ...user, role, assignedRutas: [trip._id] }, 201);
  const { pasaporte, password } = user;
  const login = await api('POST', '/auth/login', null, { pasaporte, password });
  expect(login.role).toBe(role.toLowerCase());
  return { ...login, id: staff._id };
}
async function reserve(api, traveler, trip) {
  const { data } = await api('POST', '/reservas', traveler.token, {
    ruta: trip._id, fecha: date, seatNumbers: [1, 2]
  }, 201);
  return data.id || data._id;
}

test('XT-E2E-109 | Roles y reasignación del verificador en la misma sesión', async ({ request, admin, api, trip, traveler }) => {
  const second = await createRoute(request, admin);
  const verifier = await employee(api, admin, trip);
  const agent = await employee(api, admin, trip, 'AGENTE');
  const routes = async token => (await api('GET', '/agente/rutas', token)).rutas.map(r => r.id);
  await api('GET', '/agente/rutas', traveler.token, undefined, 403);
  for (const actor of [verifier, agent]) {
    expect(await routes(actor.token)).toEqual([trip._id]);
    await api('GET', '/pagos/admin/resumen', actor.token, undefined, 403);
  }
  expect(await routes(admin)).toEqual(expect.arrayContaining([trip._id, second._id]));
  await api('PUT', '/users/' + verifier.id, admin, { assignedRutas: [second._id] });
  expect(await routes(verifier.token)).toEqual([second._id]);
  expect(await routes(agent.token)).toEqual([trip._id]);
});

test('XT-E2E-110 | Código manual, relectura y reversión de abordaje con dos asientos', async ({ admin, api, trip, traveler }) => {
  const { token } = await employee(api, admin, trip);
  const id = await reserve(api, traveler, trip);
  const check = async onboard => {
    const state = await tripState(api, token, trip);
    expect(state.resumen).toMatchObject({ vendidos: 2, abordo: onboard, faltan: 2 - onboard, reservasAbordo: onboard / 2 });
    expect(state.asientos.slice(0, 2).map(a => a.estado)).toEqual(Array(2).fill(onboard ? 'abordo' : 'pendiente'));
  };
  await check(0);
  expect((await verify(api, token, id)).estado).toBe('VERIFICADO');
  expect((await verify(api, token, id)).estado).toBe('YA_VERIFICADO');
  await check(2);
  for (const verified of [false, true]) {
    await api('POST', '/agente/rutas/' + trip._id + '/pasajeros/' + id + '/toggle', token, { verified });
    await check(verified ? 2 : 0);
  }
});

test('XT-E2E-111 | Boleto inexistente y cancelado no cuentan como abordajes', async ({ admin, api, trip, traveler }) => {
  const { token } = await employee(api, admin, trip);
  const id = await reserve(api, traveler, trip);
  await verify(api, token, '000000000000000000000000', 404);
  // No existe una operación de edición de asientos en reservas confirmadas.
  await api('PUT', '/reservas/' + id, token, { seatNumbers: [3] }, 404);
  expect((await api('GET', '/reservas/mine', traveler.token)).data[0].seatNumbers).toEqual([1, 2]);
  await api('DELETE', '/reservas/' + id, traveler.token);
  expect((await verify(api, token, id)).estado).toBe('CANCELADO');
  expect((await tripState(api, token, trip)).resumen).toMatchObject({ vendidos: 0, abordo: 0 });
});

test('XT-E2E-112 | Caracterización de avisos por ruta sin asignar y fecha futura', async ({ request, admin, api, trip, traveler }) => {
  const other = await createRoute(request, admin);
  const { token } = await employee(api, admin, other);
  const id = await reserve(api, traveler, trip);
  const result = await verify(api, token, JSON.stringify({ boleto: id }));
  expect(result).toMatchObject({ pertenece: false, esDeHoy: false, fechaViaje: date });
  expect(result.avisoFecha).toContain(date);
  // Se mide el aviso. La política actual no impide que se registre el abordaje.
  expect(result.estado).toBe('VERIFICADO');
});

test('XT-E2E-113 | QR del boleto leído con cámara virtual, decodificador real y mapa del bus', async ({ page, admin, api, trip, traveler }) => {
  const { token, role } = await employee(api, admin, trip);
  const id = await reserve(api, traveler, trip);
  const { data } = await api('GET', '/boletos/admin?q=' + traveler.pasaporte, admin);
  const ticket = data.find(t => t.id === id);
  expect(ticket.qr.boleto).toBe(id);
  // El recorte del lector mide 240 px dentro de una vista de 320 px.
  // Mantener módulos enteros y margen blanco. Se varía la distancia al lector
  // para que una alineación desfavorable no se repita en todos los fotogramas.
  const qr = backend('qrcode');
  const payload = JSON.stringify({ ...ticket.qr, total: ticket.total });
  const images = await Promise.all([0, 2, 4, 6].map(maskPattern =>
    qr.toDataURL(payload, { scale: 7, margin: 4, maskPattern, errorCorrectionLevel: 'M' })
  ));
  await page.addInitScript(({ images, token, role }) => {
    localStorage.setItem('token', token);
    localStorage.setItem('role', role);
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 640;
      const frame = canvas.getContext('2d');
      const frames = await Promise.all(images.map(async src => {
        const code = new Image();
        code.src = src;
        await code.decode();
        return code;
      }));
      frame.imageSmoothingEnabled = false;
      let i = 0;
      const stream = canvas.captureStream(10);
      const timer = setInterval(() => {
        if (!stream.active) return clearInterval(timer);
        frame.fillStyle = 'white';
        frame.fillRect(0, 0, 640, 640);
        const code = frames[Math.floor(i / 6) % frames.length];
        const size = [code.width, 400, 440][Math.floor(i / 2) % 3];
        const offset = (640 - size) / 2;
        frame.drawImage(code, offset, offset, size, size);
        i += 1;
      }, 100);
      return stream;
    };
  }, { images, token, role });
  const scans = [];
  page.on('request', req => { if (req.url().endsWith('/api/agente/verificar')) scans.push(req.postDataJSON()); });
  await page.goto('/agente');
  await page.getByRole('button', { name: 'Escanear QR con la cámara' }).click();
  await expect(page.getByRole('heading', { name: /Boleto válido/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Mapa de asientos' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Pasajeros a bordo' })).toHaveAttribute('aria-valuenow', '100');
  expect(scans).toHaveLength(1);
  expect(JSON.parse(scans[0].codigo)).toEqual(JSON.parse(payload));
  expect((await tripState(api, token, trip)).resumen.abordo).toBe(2);
});

test('XT-E2E-114 | Buscar por documento, pasajero o ciudad, reenviar y filtrar cancelados', async ({ admin, api, db, trip, traveler }) => {
  const id = await reserve(api, traveler, trip);
  const list = async (q, estado, fecha = date) => {
    const params = new URLSearchParams({ q, estado, fecha, rutaId: trip._id });
    return (await api('GET', '/boletos/admin?' + params, admin)).data;
  };
  for (const q of [traveler.pasaporte, traveler.apellido, trip.to]) {
    expect(await list(q, 'activo')).toMatchObject([{ id, estado: 'ACTIVO' }]);
  }
  expect(await list(traveler.pasaporte, 'activo', '2099-12-31')).toHaveLength(0);
  await api('POST', '/boletos/' + id + '/reenviar-correo', admin, {});
  expect((await mail(db, traveler.email, 'boleto')).meta.reservaId).toBe(id);
  await api('DELETE', '/reservas/' + id, admin);
  expect(await list(traveler.pasaporte, 'activo')).toHaveLength(0);
  expect(await list(traveler.pasaporte, 'cancelado')).toMatchObject([{ id, estado: 'CANCELADO' }]);
});

test('XT-E2E-115 | Sesión caducada y sesión de usuario bloqueado', async ({ admin, api, traveler }) => {
  const expired = backend('jsonwebtoken').sign({ id: traveler.id, role: 'user' }, 'e2e-only-secret-never-use-outside-tests', { expiresIn: -60 });
  await api('GET', '/users/me', expired, undefined, 403);
  await api('GET', '/users/me', traveler.token);
  await api('PATCH', '/users/' + traveler.id + '/estado', admin, { estado: 'BLOQUEADO', motivo: 'Prueba' });
  await api('GET', '/users/me', traveler.token, undefined, 403);
});
