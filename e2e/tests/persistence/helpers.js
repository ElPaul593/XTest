import { randomUUID } from 'node:crypto';

export const API_URL = 'http://127.0.0.1:5001/api';
export const TEST_ADMIN = {
  passport: 'E2EADMIN0001',
  password: 'E2eAdminPass123!'
};

export function newUser() {
  const id = randomUUID().replace(/-/g, '');
  return {
    pasaporte: `E2E${id.slice(0, 12)}`,
    email: `e2e-${id}@example.com`,
    nombre: 'Usuario',
    apellido: 'Persistencia',
    telefono: '5512345678',
    paisOrigen: 'México',
    password: 'ClaveE2E123!'
  };
}

export async function registerAndLogin(request) {
  const user = newUser();
  const registration = await request.post(`${API_URL}/auth/register`, { data: user });
  if (registration.status() !== 201) {
    throw new Error(`Registro E2E falló (${registration.status()}): ${await registration.text()}`);
  }
  const registrationBody = await registration.json();

  const login = await request.post(`${API_URL}/auth/login`, {
    data: { pasaporte: user.pasaporte, password: user.password }
  });
  if (!login.ok()) {
    throw new Error(`Login E2E falló (${login.status()}): ${await login.text()}`);
  }

  const loginBody = await login.json();
  return {
    ...user,
    id: registrationBody.data.id,
    token: loginBody.token
  };
}

export async function loginAsAdmin(request) {
  const response = await request.post(`${API_URL}/auth/login`, {
    data: { pasaporte: TEST_ADMIN.passport, password: TEST_ADMIN.password }
  });
  if (!response.ok()) {
    throw new Error(`Login admin E2E falló (${response.status()}): ${await response.text()}`);
  }
  return (await response.json()).token;
}

export async function createRoute(request, token, suffix = randomUUID()) {
  const name = `Ruta E2E ${suffix}`;
  const response = await request.post(`${API_URL}/rutas`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      name,
      from: 'Cuenca',
      to: 'Quito',
      price: 15,
      duration: 8,
      horaSalida: '08:00',
      salidas: [{fecha:'2099-12-30',horaSalida:'08:00',activo:true},{fecha:'2099-12-31',horaSalida:'09:00',activo:false}]
    }
  });
  if (response.status() !== 201) {
    throw new Error(`Creación de ruta E2E falló (${response.status()}): ${await response.text()}`);
  }
  const persistedRoutes = await request.get(`${API_URL}/rutas`);
  const route = (await persistedRoutes.json()).find((item) => item.name === name);
  if (!route) {
    throw new Error(`La ruta ${name} no apareció en la consulta posterior a su creación.`);
  }
  return route;
}
