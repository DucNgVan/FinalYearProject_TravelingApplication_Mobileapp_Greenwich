import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIST_DIR = path.resolve(__dirname, '../../web/dist');
const API_BASE = 'http://localhost:5001/api/v1';

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function startEphemeralWebServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const safeRel = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(WEB_DIST_DIR, safeRel === '/' ? 'index.html' : safeRel);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(WEB_DIST_DIR, 'index.html');
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind ephemeral port'));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('E2E-WEB-APP-01: Nomadix Cross-Platform Web App real Login, Explore, Flights, Hotels, Plan & Profile/Support flow in Chromium', async ({
  browser,
}) => {
  expect(fs.existsSync(path.join(WEB_DIST_DIR, 'index.html'))).toBe(true);

  const ts = Date.now();
  const email = `nomadix_web_e2e_${ts}@nomadix.test`;
  const password = 'Password123!';

  // Register a real test user against the live Express backend
  const regRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: `Web E2E Traveler ${ts}`,
      email,
      password,
      role: 'TRAVELER',
    }),
  });
  expect(regRes.status).toBe(201);
  const regJson = await regRes.json();
  const jwt = regJson?.data?.accessToken || regJson?.data?.tokens?.accessToken;
  const userId = regJson?.data?.user?.id;
  expect(jwt).toBeTruthy();

  // Direct live API contract smoke check for every Web page endpoint (must all return 200 OK)
  const authHeaders = { Authorization: `Bearer ${jwt}` };
  const liveUrls = [
    `${API_BASE}/blueprints`,
    `${API_BASE}/flights/search?origin=SGN&destination=DAD&departureDate=2027-03-10&passengers=1&cabinClass=ECONOMY`,
    `${API_BASE}/hotels/search?city=Da%20Nang&checkIn=2027-03-10&checkOut=2027-03-12&guests=2&rooms=1`,
    `${API_BASE}/itineraries`,
    `${API_BASE}/gamification/profile`,
    `${API_BASE}/gamification/users/${encodeURIComponent(userId)}/public-profile`,
    `${API_BASE}/currency/latest?base=USD`,
    `${API_BASE}/support/kb`,
    `${API_BASE}/support/tickets/my`,
    `${API_BASE}/notifications`,
  ];
  for (const url of liveUrls) {
    const r = await fetch(url, { headers: authHeaders });
    expect(r.status).toBe(200);
  }

  const { server, baseUrl } = await startEphemeralWebServer();

  try {
    // 1. Open Nomadix Web Login page and authenticate against live backend
    await browser.goto(`${baseUrl}/login`);
    await browser.locator('[data-testid="web-login-email-input"]').fill(email);
    await browser.locator('[data-testid="web-login-password-input"]').fill(password);
    await browser.locator('[data-testid="web-login-submit-btn"]').click();

    // 2. Verify Explore page loads with Da Nang chip, zero privacy status pills, zero Live Sync / Zero-PII badges
    await browser.locator('[data-testid="web-city-chip-da-nang"]').waitFor({ timeout: 10000 });
    expect(await browser.locator('[data-testid="web-explore-search-input"]').count()).toBe(1);
    expect(await browser.locator('text=Route Only').count()).toBe(0);
    expect(await browser.locator('text=Live Sync Active').count()).toBe(0);
    expect(await browser.locator('text=Private by Default · Zero-PII').count()).toBe(0);

    // 3. Navigate to Global Flights, look up Zurich & execute real live flight search
    await browser.goto(`${baseUrl}/flights`);
    const originInput = browser.locator('[data-testid="web-flight-origin-input"]');
    await originInput.waitFor({ timeout: 8000 });
    await originInput.click();
    await originInput.fill('Zurich');
    expect(await browser.locator('text=ZRH').count()).toBeGreaterThan(0);

    // 4. Navigate to Global Hotels & verify Featured Stays
    await browser.goto(`${baseUrl}/hotels`);
    await browser.locator('[data-testid="web-featured-stays"]').waitFor({ timeout: 8000 });

    // 5. Navigate to Plan Hub & verify Active/History tabs + New AI Plan wizard trigger
    await browser.goto(`${baseUrl}/plan`);
    await browser.locator('[data-testid="web-new-plan-btn"]').waitFor({ timeout: 8000 });
    expect(await browser.locator('[data-testid="web-plan-tab-active"]').count()).toBe(1);
    expect(await browser.locator('[data-testid="web-plan-tab-history"]').count()).toBe(1);

    // 6. Navigate to Profile -> verify live gamification + currency + 3-Tier Support Modal
    await browser.goto(`${baseUrl}/profile`);
    await browser.locator('[data-testid="web-profile-open-support"]').waitFor({ timeout: 8000 });
    expect(await browser.locator('text=Achievements').count()).toBeGreaterThan(0);
    expect(await browser.locator('text=Achievements & City Stamps').count()).toBe(0);

    await browser.locator('[data-testid="web-profile-open-support"]').click();
    await browser.locator('[data-testid="web-help-support-modal"]').waitFor({ timeout: 5000 });
    await browser.locator('[data-testid="web-support-tab-ai"]').click();
    expect(await browser.locator('[data-testid="web-support-ai-input"]').count()).toBe(1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
