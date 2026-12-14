import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

test('E2E-GLOB-01: 186+ Global Airports API, Payment Capabilities, 7-Category KB, RAG AI Support & Anti-Spam Guard', async () => {
  const ts = Date.now();
  const regRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: `Support Traveler ${ts}`,
      email: `support_${ts}@nomadix.test`,
      password: 'Password123!',
      role: 'TRAVELER',
    }),
  });
  expect(regRes.status).toBe(201);
  const token = (await regRes.json()).data.accessToken;

  // 1. Global International Airports Search (Zurich ZRH)
  const airportRes = await fetch(`${API_BASE}/flights/airports?q=Zurich`);
  expect(airportRes.status).toBe(200);
  const airportJson = await airportRes.json();
  const airports = airportJson.data?.airports || [];
  expect(airports.some((a: { code: string }) => a.code === 'ZRH')).toBe(true);

  // 2. Payment Gateways Capabilities
  const capRes = await fetch(`${API_BASE}/payments/capabilities`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(capRes.status).toBe(200);
  const capJson = await capRes.json();
  expect(capJson.data.gateways.STRIPE).toBeDefined();
  expect(capJson.data.gateways.VNPAY).toBeDefined();

  // 3. Official 7-Category / 21-Guide Knowledge Base
  const kbRes = await fetch(`${API_BASE}/support/kb`);
  expect(kbRes.status).toBe(200);
  const kbJson = await kbRes.json();
  expect((kbJson.data?.articles || []).length).toBeGreaterThanOrEqual(21);

  // 4. RAG AI Support Chatbox
  const aiRes = await fetch(`${API_BASE}/support/ai-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      message: 'How do I split a bill by items in Nomadix?',
    }),
  });
  expect(aiRes.status).toBe(200);
  const aiJson = await aiRes.json();
  expect(aiJson.data.reply).toBeTruthy();

  // 5. Anti-Spam Duplicate Ticket Guard (409 DUPLICATE_TICKET)
  const ticketPayload = {
    subject: `E2E Refund Request ${ts}`,
    category: 'BOOKING',
    message: 'Testing duplicate ticket protection.',
  };
  const t1 = await fetch(`${API_BASE}/support/tickets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(ticketPayload),
  });
  expect(t1.status).toBe(201);

  const t2 = await fetch(`${API_BASE}/support/tickets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(ticketPayload),
  });
  expect(t2.status).toBe(409);
});
