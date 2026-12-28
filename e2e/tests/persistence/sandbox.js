import { test as base, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { API_URL, createRoute, loginAsAdmin, registerAndLogin } from './helpers.js';

const backend = createRequire(new URL('../../../backend/package.json', import.meta.url));
const { MongoClient } = backend('mongoose').mongo;
export const date = '2099-12-30';

export const test = base.extend({
  db: [async ({}, use) => {
    const uri = await readFile(join(tmpdir(), 'xtest-' + process.env.XTEST_RUN), 'utf8');
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/culturaltrip_e2e$/.test(uri)) {
      throw new Error('Se esperaba la base efímera de la suite');
    }
    const client = await MongoClient.connect(uri);
    try { await use(client.db()); } finally { await client.close(); }
  }, { scope: 'worker' }],
  api: async ({ request }, use) => {
    await use(async (method, path, token, data, status = 200) => {
      const headers = { Accept: 'application/json' };
      if (token) headers.Authorization = 'Bearer ' + token;
      const result = await request.fetch(API_URL + path, { method, headers, data });
      expect(result.status(), method + ' ' + path.split('/').slice(0, 3).join('/')).toBe(status);
      if (status !== 204) return result.json();
    });
  },
  admin: async ({ request }, use) => use(await loginAsAdmin(request)),
  traveler: async ({ request }, use) => use(await registerAndLogin(request)),
  trip: async ({ request, admin }, use) => use(await createRoute(request, admin))
});

export async function mail(db, to, type, count = 1) {
  const box = db.collection('e2e_mail');
  const filter = { to, 'meta.tipo': type };
  await expect.poll(() => box.countDocuments(filter)).toBe(count);
  return box.findOne(filter, { sort: { _id: -1 } });
}
