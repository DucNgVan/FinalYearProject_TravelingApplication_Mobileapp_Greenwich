const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../../../src/app');

describe('TD-126 RED: Production Deploy Readiness (Docker / Render / EAS / Uploads Hygiene)', () => {
  const rootDir = path.resolve(__dirname, '../../../../');

  test('RED-DEPLOY-01: server/public/admin.html exists, server/Dockerfile copies public/, and GET /admin serves 200 HTML', async () => {
    const serverAdminPath = path.join(rootDir, 'server', 'public', 'admin.html');
    expect(fs.existsSync(serverAdminPath)).toBe(true);

    const dockerfile = fs.readFileSync(path.join(rootDir, 'server', 'Dockerfile'), 'utf8');
    expect(dockerfile).toMatch(/COPY\s+public\s+\.\/public/);

    const res = await request(app).get('/admin');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('Nomadix');
  });

  test('RED-DEPLOY-02: render.yaml declares all production environment variables required for full-stack runtime', () => {
    const renderYaml = fs.readFileSync(path.join(rootDir, 'render.yaml'), 'utf8');
    const requiredKeys = [
      'DATABASE_URL',
      'MONGODB_URI',
      'REDIS_URL',
      'GEMINI_API_KEY',
      'MAPBOX_ACCESS_TOKEN',
      'DUFFEL_API_TOKEN',
      'NUITEE_API_KEY',
      'R2_BUCKET_NAME',
      'GOOGLE_CLIENT_ID',
      'SMS_PROVIDER',
      'STRIPE_SECRET_KEY',
      'EXPO_ACCESS_TOKEN',
    ];
    for (const key of requiredKeys) {
      expect(renderYaml).toContain(`key: ${key}`);
    }
  });

  test('RED-DEPLOY-03: .gitignore ignores server/uploads/ and client/eas.json defines EXPO_PUBLIC_API_URL for preview & production builds', () => {
    const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
    expect(gitignore).toMatch(/server\/uploads\//);

    const eas = JSON.parse(fs.readFileSync(path.join(rootDir, 'client', 'eas.json'), 'utf8'));
    expect(eas.build?.preview?.env?.EXPO_PUBLIC_API_URL).toBeTruthy();
    expect(eas.build?.production?.env?.EXPO_PUBLIC_API_URL).toBeTruthy();
  });
});
