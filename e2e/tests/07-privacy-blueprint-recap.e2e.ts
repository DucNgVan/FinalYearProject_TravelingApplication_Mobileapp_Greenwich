import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

test('E2E-PRIV-01: Privacy-First 3-Tier Consent, Explore Blueprint Library, Instant Revoke & Zero-PII Public Profile', async () => {
  const ts = Date.now();
  const privateEmail = `privacy_${ts}@nomadix.test`;

  const regRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: `Privacy Traveler ${ts}`,
      email: privateEmail,
      phoneNumber: '+84912000111',
      password: 'Password123!',
      role: 'TRAVELER',
    }),
  });
  expect(regRes.status).toBe(201);
  const regJson = await regRes.json();
  const userId = regJson.data.user.id;
  const token = regJson.data.accessToken || regJson.data.tokens?.accessToken;

  // 1. Create trip (Private by Default)
  const tripRes = await fetch(`${API_BASE}/itineraries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      title: `Private Hoi An Blueprint ${ts}`,
      destinationCity: 'Hoi An',
      startDate: '2027-04-01',
      endDate: '2027-04-03',
    }),
  });
  expect(tripRes.status).toBe(201);
  const tripId = (await tripRes.json()).data.itinerary.id;

  // Must NOT appear in public blueprints while PRIVATE
  const bpBefore = await (await fetch(`${API_BASE}/blueprints`)).json();
  const listBefore = Array.isArray(bpBefore.data) ? bpBefore.data : bpBefore.data?.blueprints || [];
  expect(listBefore.some((b: { id: string }) => b.id === tripId)).toBe(false);

  // 2. Publish with Level 2 consent (Route Only · Photos Hidden)
  const pubRes = await fetch(`${API_BASE}/itineraries/${tripId}/privacy`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS' }),
  });
  expect(pubRes.status).toBe(200);

  const bpAfter = await (await fetch(`${API_BASE}/blueprints`)).json();
  const listAfter = Array.isArray(bpAfter.data) ? bpAfter.data : bpAfter.data?.blueprints || [];
  const published = listAfter.find((b: { id: string }) => b.id === tripId);
  expect(published).toBeDefined();
  expect(JSON.stringify(published)).not.toContain(privateEmail);

  // 3. Instant Revoke back to PRIVATE
  const revRes = await fetch(`${API_BASE}/itineraries/${tripId}/privacy`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ privacyLevel: 'PRIVATE' }),
  });
  expect(revRes.status).toBe(200);

  const bpRevoked = await (await fetch(`${API_BASE}/blueprints`)).json();
  const listRevoked = Array.isArray(bpRevoked.data) ? bpRevoked.data : bpRevoked.data?.blueprints || [];
  expect(listRevoked.some((b: { id: string }) => b.id === tripId)).toBe(false);

  // 4. Zero-PII Public Traveler Profile
  const pubProfileRes = await fetch(`${API_BASE}/gamification/users/${userId}/public-profile`);
  expect(pubProfileRes.status).toBe(200);
  const pubProfileText = await pubProfileRes.text();
  expect(pubProfileText).toContain(`Privacy Traveler ${ts}`);
  expect(pubProfileText).not.toContain(privateEmail);
  expect(pubProfileText).not.toContain('+84912000111');

  // Cleanup
  await fetch(`${API_BASE}/itineraries/${tripId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
});
