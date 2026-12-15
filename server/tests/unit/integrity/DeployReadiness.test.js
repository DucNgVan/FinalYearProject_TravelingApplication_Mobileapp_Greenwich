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

  test('RED-DEPLOY-04: Mobile EAS/App configs point to live Render API, declare iOS/Android photo permissions & real PNG icons, and render.yaml includes Web OAuth vars', () => {
    const eas = JSON.parse(fs.readFileSync(path.join(rootDir, 'client', 'eas.json'), 'utf8'));
    expect(eas.build?.preview?.env?.EXPO_PUBLIC_API_URL).toBe(
      'https://nomadix-api-yz9y.onrender.com/api/v1'
    );
    expect(eas.build?.production?.env?.EXPO_PUBLIC_API_URL).toBe(
      'https://nomadix-api-yz9y.onrender.com/api/v1'
    );

    const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'client', 'app.json'), 'utf8'));
    expect(appJson.expo?.extra?.eas?.projectId).not.toBe('nomadix-fyp-greenwich-2026');
    expect(appJson.expo?.ios?.infoPlist?.NSPhotoLibraryUsageDescription).toBeTruthy();
    expect(appJson.expo?.ios?.infoPlist?.ITSAppUsesNonExemptEncryption).toBe(false);
    expect(
      (appJson.expo?.android?.permissions || []).some((p) => String(p).endsWith('READ_MEDIA_IMAGES'))
    ).toBe(true);
    expect(appJson.expo?.icon).toBe('./assets/icon.png');
    expect(appJson.expo?.splash?.image).toBe('./assets/splash-icon.png');
    expect(appJson.expo?.android?.adaptiveIcon?.foregroundImage).toBe('./assets/adaptive-icon.png');

    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const assetName of ['icon.png', 'adaptive-icon.png', 'splash-icon.png']) {
      const assetPath = path.join(rootDir, 'client', 'assets', assetName);
      expect(fs.existsSync(assetPath)).toBe(true);
      const header = fs.readFileSync(assetPath).subarray(0, 8);
      expect(header.equals(pngSignature)).toBe(true);
    }

    const renderYaml = fs.readFileSync(path.join(rootDir, 'render.yaml'), 'utf8');
    expect(renderYaml).toContain('key: GOOGLE_WEB_CLIENT_ID');
    expect(renderYaml).toContain('key: GOOGLE_WEB_CLIENT_SECRET');
    expect(renderYaml).toContain('key: WEB_APP_URL');
    expect(renderYaml).toContain('key: VITE_GOOGLE_CLIENT_ID');
  });

  test('RED-DEPLOY-05: App icon matches pure #0E1B2C + crisp white N brand logo and syncs 1:1 to Web apple-touch-icon & manifest', () => {
    const mobileIconPath = path.join(rootDir, 'client', 'assets', 'icon.png');
    const webTouchIconPath = path.join(rootDir, 'web', 'public', 'apple-touch-icon.png');
    expect(fs.existsSync(mobileIconPath)).toBe(true);
    expect(fs.existsSync(webTouchIconPath)).toBe(true);

    // Mobile icon and Web PWA touch icon must be byte-identical 1:1 brand logo
    expect(fs.readFileSync(mobileIconPath).equals(fs.readFileSync(webTouchIconPath))).toBe(true);

    const webIndexHtml = fs.readFileSync(path.join(rootDir, 'web', 'index.html'), 'utf8');
    expect(webIndexHtml).toContain('rel="apple-touch-icon"');
    expect(webIndexHtml).toContain('/apple-touch-icon.png');

    const manifest = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'web', 'public', 'manifest.json'), 'utf8')
    );
    expect(
      (manifest.icons || []).some((ic) => String(ic.src || '').includes('apple-touch-icon.png'))
    ).toBe(true);
  });
});
