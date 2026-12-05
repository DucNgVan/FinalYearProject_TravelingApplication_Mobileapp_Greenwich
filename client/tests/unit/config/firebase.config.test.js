import fs from 'fs';
import path from 'path';

describe('TDD RED: Firebase & Google OAuth New Project (nomadix-a6e69) Configuration', () => {
  const clientEnvPath = path.resolve(__dirname, '../../../.env');
  const serverEnvPath = path.resolve(__dirname, '../../../../server/.env');
  const exampleEnvPath = path.resolve(__dirname, '../../../../.env.example');

  test('RED-FB-CFG-01: client/src/config/firebase.js exports firebaseConfig matching nomadix-a6e69', () => {
    const { firebaseConfig } = require('../../../src/config/firebase');
    expect(firebaseConfig).toBeDefined();
    expect(firebaseConfig.projectId).toBe('nomadix-a6e69');
    expect(firebaseConfig.authDomain).toBe('nomadix-a6e69.firebaseapp.com');
    expect(firebaseConfig.messagingSenderId).toBe('1087387228323');
    expect(firebaseConfig.apiKey).toBeTruthy();
  });

  test('RED-FB-CFG-02: client/.env and server/.env (or .env.example in CI) configure Google OAuth & Firebase keys', () => {
    if (fs.existsSync(clientEnvPath) && fs.existsSync(serverEnvPath)) {
      const clientEnv = fs.readFileSync(clientEnvPath, 'utf8');
      const serverEnv = fs.readFileSync(serverEnvPath, 'utf8');

      expect(clientEnv).toContain(
        'EXPO_PUBLIC_GOOGLE_CLIENT_ID=1087387228323-0krktp3url0h8eheeogi7qq31e5ar4f0.apps.googleusercontent.com'
      );
      expect(clientEnv).toContain('EXPO_PUBLIC_FIREBASE_PROJECT_ID=nomadix-a6e69');
      expect(serverEnv).toContain(
        'GOOGLE_CLIENT_ID=1087387228323-0krktp3url0h8eheeogi7qq31e5ar4f0.apps.googleusercontent.com'
      );
    } else {
      const exampleEnv = fs.readFileSync(exampleEnvPath, 'utf8');
      expect(exampleEnv).toContain('GOOGLE_CLIENT_ID=');
      expect(exampleEnv).toContain('EXPO_PUBLIC_FIREBASE_PROJECT_ID=');
    }
  });

  test('RED-MAPBOX-ENV-01: client/.env and server/.env (or .env.example in CI) configure Mapbox access tokens', () => {
    if (fs.existsSync(clientEnvPath) && fs.existsSync(serverEnvPath)) {
      const clientEnv = fs.readFileSync(clientEnvPath, 'utf8');
      const serverEnv = fs.readFileSync(serverEnvPath, 'utf8');
      const clientMatch = clientEnv.match(/^EXPO_PUBLIC_MAPBOX_TOKEN=(pk\.[^\s]+)$/m);
      const serverMatch = serverEnv.match(/^MAPBOX_ACCESS_TOKEN=(pk\.[^\s]+)$/m);

      expect(clientMatch).toBeTruthy();
      expect(serverMatch).toBeTruthy();
      expect(clientMatch[1]).toBe(serverMatch[1]);
    } else {
      const exampleEnv = fs.readFileSync(exampleEnvPath, 'utf8');
      expect(exampleEnv).toContain('MAPBOX_ACCESS_TOKEN=');
    }
  });
});
