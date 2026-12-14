import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

test('E2E-WEB-01: Omnichannel Support Admin Console (/admin) loads cleanly in headless Chromium', async ({
  app,
  browser,
}) => {
  await app.open('/admin');

  const title = await browser.title();
  expect(title).toContain('Nomadix');

  const headingCount = await browser.locator('text=Nomadix').count();
  expect(headingCount).toBeGreaterThan(0);

  const htmlRes = await fetch('http://localhost:5001/admin');
  expect(htmlRes.status).toBe(200);
  expect(await htmlRes.text()).toMatch(/Nomadix|Support|Ticket|Admin/i);
});

test('E2E-WEB-02: Public Web Recap (/recap/:token) renders read-only itinerary page and returns 404 after Instant Revoke', async ({
  app,
  browser,
}) => {
  const ts = Date.now();
  const regRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: `Recap Web ${ts}`,
      email: `recap_web_${ts}@nomadix.test`,
      password: 'Password123!',
      role: 'TRAVELER',
    }),
  });
  expect(regRes.status).toBe(201);
  const regData = await regRes.json();
  const token = regData.data.accessToken || regData.data.tokens?.accessToken;

  const tripRes = await fetch(`${API_BASE}/itineraries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      title: `Kyoto Autumn Recap ${ts}`,
      destinationCity: 'Kyoto',
      startDate: '2027-03-10',
      endDate: '2027-03-12',
      visibility: 'PRIVATE',
    }),
  });
  expect(tripRes.status).toBe(201);
  const tripJson = await tripRes.json();
  const tripId = tripJson.data.itinerary.id || tripJson.data.itinerary._id;

  const recapRes = await fetch(`${API_BASE}/trips/${tripId}/recap-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ includePhotos: false, includeBudget: false }),
  });
  expect([200, 201]).toContain(recapRes.status);
  const recapJson = await recapRes.json();
  const shareToken = recapJson.data?.shareToken || recapJson.data?.token;
  expect(shareToken).toBeTruthy();

  await app.open(`/recap/${shareToken}`);
  const titleMatchCount = await browser.locator(`text=Kyoto Autumn Recap ${ts}`).count();
  expect(titleMatchCount).toBeGreaterThan(0);

  // Revoke recap link and confirm 404
  const delRes = await fetch(`${API_BASE}/trips/${tripId}/recap-link`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(delRes.status).toBe(200);

  const afterRevoke = await fetch(`http://localhost:5001/recap/${shareToken}`);
  expect(afterRevoke.status).toBe(404);

  // Cleanup
  await fetch(`${API_BASE}/itineraries/${tripId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
});
