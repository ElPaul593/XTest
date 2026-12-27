const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const DATABASE_NAME = 'culturaltrip_e2e';
const ADMIN_PASSPORT = 'E2EADMIN0001';
const ADMIN_PASSWORD = 'E2eAdminPass123!';

async function seedTestAdmin() {
  const User = require('./models/userModel');
  const password = await bcrypt.hash(ADMIN_PASSWORD, 10);

  await User.create({
    pasaporte: ADMIN_PASSPORT,
    email: 'admin.e2e@example.test',
    nombre: 'Admin',
    apellido: 'E2E',
    telefono: '0999999999',
    paisOrigen: 'Ecuador',
    password,
    role: 'ADMIN',
    emailVerificado: true
  });
}

async function start() {
  if (process.env.NODE_ENV && process.env.NODE_ENV !== 'test') {
    throw new Error('El servidor E2E solo se puede ejecutar con NODE_ENV=test.');
  }

  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'e2e-only-secret-never-use-outside-tests';
  process.env.MAIL_API_ENABLED = 'false';
  process.env.MAIL_API_URL = '';
  process.env.MAIL_API_KEY = '';
  process.env.EMAIL_HOST = '';
  process.env.EMAIL_USER = '';
  process.env.EMAIL_PASS = '';
  process.env.GOOGLE_CLIENT_ID = '';
  process.env.GOOGLE_CLIENT_SECRET = '';
  process.env.GOOGLE_MAPS_API_KEY = '';
  process.env.GOOGLE_MAPS_SERVER_KEY = '';
  process.env.EXTERNAL_API_URL = 'http://127.0.0.1:1';
  process.env.EXTERNAL_SEAT_API = '';
  process.env.PRICING_API = '';
  process.env.SEAT_API_URL = '';
  process.env.SEAT_API_TIMEOUT_MS = '500';
  process.env.PAGO_API_TIMEOUT_MS = '500';

  const mongoServer = await MongoMemoryServer.create({
    instance: { dbName: DATABASE_NAME }
  });
  process.env.MONGO_URI = mongoServer.getUri(DATABASE_NAME);

  let server;
  let sandbox;
  try {
    sandbox = await require('./e2eProviders')(process.env.MONGO_URI);
    const app = require('./app');
    await mongoose.connection.asPromise();
    if (mongoose.connection.name !== DATABASE_NAME) {
      throw new Error(`La conexión E2E llegó a una base inesperada: ${mongoose.connection.name}`);
    }

    await seedTestAdmin();

    const http = require('http');
    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(Number(process.env.PORT || 5001), process.env.HOST || '127.0.0.1', resolve);
    });

    console.log(`E2E backend listo; MongoDB efímero: ${DATABASE_NAME}`);
  } catch (error) {
    if (server?.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
    await sandbox?.close();
    await mongoose.disconnect();
    await mongoServer.stop();
    throw error;
  }

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
    await sandbox?.close();
    await mongoose.disconnect();
    await mongoServer.stop();
  };

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      shutdown().then(
        () => process.exit(0),
        (error) => {
          console.error('No se pudo cerrar el servidor E2E correctamente:', error);
          process.exit(1);
        }
      );
    });
  }
}

start().catch((error) => {
  console.error('No se pudo iniciar el backend E2E:', error);
  process.exitCode = 1;
});
