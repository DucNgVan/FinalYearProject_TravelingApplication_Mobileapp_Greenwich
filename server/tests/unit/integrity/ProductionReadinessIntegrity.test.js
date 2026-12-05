const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../../../');

describe('TDD RED: Production Readiness, EAS Mobile Packaging, Cloud Deployment & Moderation Admin Integrity', () => {
  test('RED-PROD-01: client/app.json and client/eas.json exist with valid Expo SDK 58 & standalone APK/IPA build profiles', () => {
    const appJsonPath = path.join(REPO_ROOT, 'client/app.json');
    const easJsonPath = path.join(REPO_ROOT, 'client/eas.json');

    expect(fs.existsSync(appJsonPath)).toBe(true);
    expect(fs.existsSync(easJsonPath)).toBe(true);

    const appConfig = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
    expect(appConfig.expo).toBeDefined();
    expect(appConfig.expo.name).toBe('Nomadix');
    expect(appConfig.expo.ios?.bundleIdentifier).toBe('com.nomadix.travel');
    expect(appConfig.expo.android?.package).toBe('com.nomadix.travel');

    const easConfig = JSON.parse(fs.readFileSync(easJsonPath, 'utf8'));
    expect(easConfig.build?.preview?.android?.buildType).toBe('apk');
    expect(easConfig.build?.production).toBeDefined();
  });

  test('RED-PROD-02: server/Dockerfile and render.yaml exist for 24/7 Cloud Backend Deployment', () => {
    const dockerfilePath = path.join(REPO_ROOT, 'server/Dockerfile');
    const renderYamlPath = path.join(REPO_ROOT, 'render.yaml');

    expect(fs.existsSync(dockerfilePath)).toBe(true);
    expect(fs.existsSync(renderYamlPath)).toBe(true);

    const dockerfile = fs.readFileSync(dockerfilePath, 'utf8');
    expect(dockerfile).toMatch(/FROM node:20-alpine/i);
    expect(dockerfile).toMatch(/HEALTHCHECK/i);

    const renderYaml = fs.readFileSync(renderYamlPath, 'utf8');
    expect(renderYaml).toMatch(/nomadix-api/i);
    expect(renderYaml).toMatch(/healthCheckPath:\s*\/health/i);
  });

  test('RED-PROD-03: Admin Portal includes Module 7 Content Moderation Queue and DB Connection Manager supports local fallback', () => {
    const adminHtmlPath = path.join(REPO_ROOT, 'client/preview/admin.html');
    if (fs.existsSync(adminHtmlPath)) {
      const adminHtml = fs.readFileSync(adminHtmlPath, 'utf8');
      expect(adminHtml).toMatch(/Moderation Queue/i);
      expect(adminHtml).toMatch(/api\/v1\/moderation\/reports/i);
    }

    const dbConnectionPath = path.join(REPO_ROOT, 'server/src/db/connection.js');
    const dbConnectionCode = fs.readFileSync(dbConnectionPath, 'utf8');
    expect(dbConnectionCode).toMatch(/fallbackLocalConnectionString|connectPostgresWithFallback/i);
  });
});
