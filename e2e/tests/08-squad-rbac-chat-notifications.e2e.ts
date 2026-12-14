import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

test('E2E-SQUAD-01: Join Code, Strict VIEWER RBAC (403), Trip Squad Chat, Push Token & Expense CSV/HTML Export', async () => {
  const ts = Date.now();

  const registerUser = async (label: string) => {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: `${label} ${ts}`,
        email: `${label.toLowerCase()}_${ts}@nomadix.test`,
        password: 'Password123!',
        role: 'TRAVELER',
      }),
    });
    expect(res.status).toBe(201);
    const json = await res.json();
    return {
      user: json.data.user,
      token: json.data.accessToken || json.data.tokens?.accessToken,
    };
  };

  const owner = await registerUser('OwnerSquad');
  const viewer = await registerUser('ViewerSquad');

  // 1. Owner creates trip
  const tripRes = await fetch(`${API_BASE}/itineraries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({
      title: `Squad RBAC Trip ${ts}`,
      destinationCity: 'Da Nang',
      startDate: '2027-05-01',
      endDate: '2027-05-03',
    }),
  });
  expect(tripRes.status).toBe(201);
  const itinerary = (await tripRes.json()).data.itinerary;
  const tripId = itinerary.id || itinerary._id;

  // 2. Invite Viewer & Accept
  const inviteRes = await fetch(`${API_BASE}/itineraries/${tripId}/collaborators`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({ email: viewer.user.email, role: 'VIEWER' }),
  });
  expect([200, 201]).toContain(inviteRes.status);

  const acceptRes = await fetch(
    `${API_BASE}/itineraries/${tripId}/collaborators/${viewer.user.id}/status`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.token}` },
      body: JSON.stringify({ status: 'ACCEPTED' }),
    }
  );
  expect(acceptRes.status).toBe(200);

  // 3. Strict VIEWER RBAC: VIEWER is blocked from mutating packing list (403)
  const blockedPack = await fetch(`${API_BASE}/itineraries/${tripId}/packing-list`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.token}` },
    body: JSON.stringify({ title: 'Unauthorized Item', category: 'Gear' }),
  });
  expect(blockedPack.status).toBe(403);

  // 4. VIEWER can still participate in private Trip Squad Chat
  const chatRes = await fetch(`${API_BASE}/trips/${tripId}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.token}` },
    body: JSON.stringify({ content: 'See you at Da Nang airport!', senderName: viewer.user.fullName }),
  });
  expect([200, 201]).toContain(chatRes.status);

  // 5. Register & Unregister Expo Push Notification Token
  const pushReg = await fetch(`${API_BASE}/notifications/push-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({ token: `ExponentPushToken[E2EToken${ts}]`, platform: 'ios' }),
  });
  expect(pushReg.status).toBe(201);

  const pushDel = await fetch(`${API_BASE}/notifications/push-token`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({ token: `ExponentPushToken[E2EToken${ts}]` }),
  });
  expect(pushDel.status).toBe(200);

  // 6. Export Expenses CSV & HTML report
  const expRes = await fetch(`${API_BASE}/trips/${tripId}/expenses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({
      payerId: owner.user.id,
      title: '=SUM(1,2) Beach BBQ',
      amount: 600000,
      currency: 'VND',
      category: 'food',
      splitStrategy: 'equal',
      participants: [owner.user.id, viewer.user.id],
    }),
  });
  expect(expRes.status).toBe(201);

  const csvRes = await fetch(`${API_BASE}/trips/${tripId}/expenses/export?format=csv`, {
    headers: { Authorization: `Bearer ${owner.token}` },
  });
  expect(csvRes.status).toBe(200);
  const csvBody = await csvRes.text();
  expect(csvBody).toContain("'=SUM(1,2) Beach BBQ");
  expect(csvBody).toContain('SETTLEMENT PLAN');

  const htmlRes = await fetch(`${API_BASE}/trips/${tripId}/expenses/export?format=html`, {
    headers: { Authorization: `Bearer ${owner.token}` },
  });
  expect(htmlRes.status).toBe(200);
  expect(await htmlRes.text()).toContain('<!DOCTYPE html>');

  // Cleanup
  await fetch(`${API_BASE}/itineraries/${tripId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${owner.token}` },
  });
});
