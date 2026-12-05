import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

test('E2E-EXP-01: Group Expense Creation, Balance Sheet, and Greedy Debt Settlement', async () => {
  const timestamp = Date.now();
  // 0. Register and login a user to get auth token
  const authRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: `Expense User ${timestamp}`,
      email: `expense_${timestamp}@nomadix.test`,
      password: 'Password123!',
      role: 'TRAVELER',
    }),
  });
  const authData = await authRes.json();
  const token = authData.data.accessToken || authData.data.tokens?.accessToken;
  expect(token).toBeDefined();
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const tripId = `e2e_trip_${timestamp}`;
  const memberA = 'user_alice';
  const memberB = 'user_bob';
  const memberC = 'user_charlie';

  // 1. Create shared dinner bill ($300 paid by Alice, split equally between Alice, Bob, Charlie)
  const expRes1 = await fetch(`${API_BASE}/trips/${tripId}/expenses`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      tripId,
      title: 'Seafood Squad Feast',
      amount: 300,
      paidBy: memberA,
      category: 'FOOD',
      splitType: 'equal',
      splits: [
        { userId: memberA, amount: 100 },
        { userId: memberB, amount: 100 },
        { userId: memberC, amount: 100 },
      ],
    }),
  });
  expect(expRes1.status).toBe(201);

  // 2. Query summary balance sheet
  const summaryRes = await fetch(`${API_BASE}/trips/${tripId}/expenses/summary`, {
    headers: authHeaders,
  });
  expect(summaryRes.status).toBe(200);
  const summaryData = await summaryRes.json();
  expect(summaryData.success).toBe(true);

  // 3. Query debt settlement plan (Greedy algorithm reduces graph)
  const debtRes = await fetch(`${API_BASE}/trips/${tripId}/debts`, {
    headers: authHeaders,
  });
  expect(debtRes.status).toBe(200);
  const debtData = await debtRes.json();
  expect(debtData.success).toBe(true);
  expect(Array.isArray(debtData.data.settlementPlan)).toBe(true);
  expect(debtData.data.settlementPlan.length).toBeLessThanOrEqual(2);

  // 4. Record a settle-up payment
  const settleRes = await fetch(`${API_BASE}/trips/${tripId}/debts/settle`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      tripId,
      debtorId: memberB,
      creditorId: memberA,
      amount: 100,
      currency: 'VND',
    }),
  });
  expect(settleRes.status).toBe(201);
  const settleData = await settleRes.json();
  expect(settleData.success).toBe(true);
  expect(settleData.data.settlement.status.toUpperCase()).toBe('PENDING');
});
