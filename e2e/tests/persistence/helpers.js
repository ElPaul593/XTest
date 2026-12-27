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
  // Main impone unicidad por origen y destino, no solo por nombre.
  // Un viaje con historial no puede eliminarse; elige un par disponible.
  // La suite de persistencia usa un único worker para evitar carreras aquí.
  const catalogResponse = await request.get(`${API_URL}/rutas/ciudades`);
  const routesResponse = await request.get(`${API_URL}/rutas`);
  if (!catalogResponse.ok() || !routesResponse.ok()) {
    throw new Error('No se pudo consultar el catálogo de rutas para aislar el escenario E2E.');
  }
  const cities = await catalogResponse.json();
  const existing = await routesResponse.json();
  const used = new Set(existing.map(r => JSON.stringify([r.from,r.to])));
  const pair = cities.flatMap(from => cities.filter(to => to !== from).map(to => [from,to]))
    .find(candidate => !(candidate[0]==='Quito' && candidate[1]==='Guayaquil') && !used.has(JSON.stringify(candidate)));
  if (!pair) throw new Error('No hay pares de ciudades disponibles para crear un viaje de prueba.');
  const [from,to] = pair;
  const response = await request.post(`${API_URL}/rutas`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      name,
      from,
      to,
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
