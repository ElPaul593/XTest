const originalCorsOrigins = process.env.CORS_ORIGINS;
const originalFrontendUrl = process.env.FRONTEND_URL;
const originalVercelFrontendUrl = process.env.VERCEL_FRONTEND_URL;

process.env.CORS_ORIGINS = 'https://trusted.example/';
delete process.env.FRONTEND_URL;
delete process.env.VERCEL_FRONTEND_URL;

jest.mock('../config/db', () => jest.fn());

const request = require('supertest');
const app = require('../app');

afterAll(() => {
  if (originalCorsOrigins === undefined) delete process.env.CORS_ORIGINS;
  else process.env.CORS_ORIGINS = originalCorsOrigins;
  if (originalFrontendUrl === undefined) delete process.env.FRONTEND_URL;
  else process.env.FRONTEND_URL = originalFrontendUrl;
  if (originalVercelFrontendUrl === undefined) delete process.env.VERCEL_FRONTEND_URL;
  else process.env.VERCEL_FRONTEND_URL = originalVercelFrontendUrl;
});

describe('application security headers and CORS', () => {
  test('allows requests without an Origin and sends CSP on application routes', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('allows configured origins and omits CORS access for untrusted origins', async () => {
    const trusted = await request(app)
      .get('/health')
      .set('Origin', 'https://trusted.example');

    expect(trusted.headers['access-control-allow-origin']).toBe('https://trusted.example');
    expect(trusted.headers['access-control-allow-credentials']).toBe('true');

    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const untrusted = await request(app)
      .get('/health')
      .set('Origin', 'https://untrusted.example');

    expect(untrusted.status).toBe(200);
    expect(untrusted.headers['access-control-allow-origin']).toBeUndefined();
    expect(warning).toHaveBeenCalledWith('[CORS] Origen rechazado: https://untrusted.example');
    warning.mockRestore();
  });

  test('removes CSP from Swagger UI while keeping it on application routes', async () => {
    const response = await request(app).get('/api-docs/');

    expect(response.status).toBe(200);
    expect(response.headers['content-security-policy']).toBeUndefined();
  });

  test('returns the standard JSON response for an unknown route', async () => {
    const response = await request(app).get('/unknown-route');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Not Found' });
  });
});
