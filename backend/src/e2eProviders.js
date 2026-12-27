// Exclusivo del servidor E2E. Ningún endpoint de control se monta en la aplicación.
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const express = require('express');
const mongoose = require('mongoose');
const { calcularPrecioLocal } = require('./utils/discountUtils');

module.exports = async function startProviders(uri) {
  if (process.env.NODE_ENV !== 'test' || !/^mongodb:\/\/127\.0\.0\.1:\d+\/culturaltrip_e2e$/.test(uri)) {
    throw new Error('Los proveedores E2E requieren el MongoDB efímero local');
  }
  const run = process.env.XTEST_RUN || randomUUID();
  if (!/^[a-f0-9-]{36}$/.test(run)) throw new Error('Identificador E2E inválido');
  const file = join(tmpdir(), 'xtest-' + run);
  await fs.writeFile(file, uri, { flag: 'wx', mode: 0o600 });
  const app = express();
  app.use(express.json());
  const orders = new Map();
  app.post('/api/checkout/crear-orden', async (req, res, next) => {
    try {
      const { holdIds, userId } = req.body;
      const holds = await require('./models/holdModel').find({
        holdId: { $in: holdIds }, userId, expiresAt: { $gt: new Date() }
      }).sort({ asiento: 1 }).lean();
      if (!holds.length || holds.length !== holdIds.length ||
          holds.some(h => h.rutaId !== holds[0].rutaId || h.fecha !== holds[0].fecha)) {
        return res.status(409).json({ error: 'Bloqueos no disponibles' });
      }
      const { rutaId, fecha } = holds[0];
      const route = await require('./models/rutaModel').findById(rutaId);
      const pricing = calcularPrecioLocal(holds.length, route.price);
      const orderId = randomUUID();
      const order = { orderId, approvalUrl: 'https://paypal.test/checkout?token=' + orderId, rutaId, fecha, pricing, asientos: holds.map(h => h.asiento),
        cobro: { moneda: 'USD', valor: pricing.total.toFixed(2) } };
      orders.set(orderId, { order, userId, captureId: randomUUID() });
      return res.json(order);
    } catch (err) { return next(err); }
  });
  app.post('/api/checkout/capturar-orden', (req, res) => {
    const entry = orders.get(req.body.orderId);
    if (!entry || entry.userId !== req.body.userId) return res.sendStatus(404);
    return res.json({ ...entry.order, captureId: entry.captureId });
  });
  app.post('/api/admin/pagos/:id/:action', (req, res) => {
    if (!orders.has(req.params.id) || !['aprobar', 'rechazar'].includes(req.params.action)) {
      return res.sendStatus(404);
    }
    return res.json({ ok: true });
  });
  app.get('/api/reportes/cuenta-pasarela', (_req, res) => res.json({
    pasarela: { modo: 'simulado' },
    movimientos: { movimientos: [{ importe: 30, comision: -1.25 }, { importe: -10 }] }
  }));
  // El resto de Seat API sigue indisponible para ejercitar el respaldo local.
  app.use((_req, res) => res.sendStatus(503));
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  process.env.EXTERNAL_API_URL = 'http://127.0.0.1:' + server.address().port;
  const collection = name => mongoose.connection.collection(name);
  require('./services/mailerService').enviarCorreo = async message => {
    await collection('e2e_mail').insertOne({ ...message });
    // El servicio de boletos reconoce este transporte como entrega confirmada.
    return { ok: true, via: 'api-consumidora' };
  };
  require('./services/googleAuthService').verificarIdToken = async credential => {
    const profile = await collection('e2e_google').findOne({ credential });
    if (!profile) throw new Error('Identidad de prueba no registrada');
    return profile;
  };
  return {
    async close() {
      await new Promise(resolve => server.close(resolve));
      await fs.rm(file, { force: true });
    }
  };
};
