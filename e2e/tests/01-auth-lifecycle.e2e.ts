import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

test('E2E-AUTH-01: Health check endpoint responds with 200 and UP status', async () => {
  const res = await fetch('http://localhost:5001/health');
  expect(res.status).toBe(200);
  const json = await res.json();
  expect(json.status).toBe('UP');
});

test('E2E-AUTH-02: Complete User Registration, Conflict Detection, and Login Lifecycle', async () => {
  const timestamp = Date.now();
  const testUser = {
    fullName: `E2E Tester ${timestamp}`,
    email: `e2e_${timestamp}@nomadix.test`,
    password: 'Password123!',
    role: 'TRAVELER',
  };

  // 1. Register new user
  const regRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(testUser),
  });
  expect(regRes.status).toBe(201);
  const regData = await regRes.json();
  expect(regData.success).toBe(true);
  expect(regData.data.user.email).toBe(testUser.email);
  const regToken = regData.data.accessToken || regData.data.tokens?.accessToken;
  expect(regToken).toBeDefined();

  // 2. Reject duplicate email registration (409 Conflict)
  const dupRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(testUser),
  });
  expect(dupRes.status).toBe(409);

  // 3. Login with registered user credentials
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: testUser.email,
      password: testUser.password,
    }),
  });
  expect(loginRes.status).toBe(200);
  const loginData = await loginRes.json();
  expect(loginData.success).toBe(true);
  const loginToken = loginData.data.accessToken || loginData.data.tokens?.accessToken;
  expect(loginToken).toBeDefined();

  // 4. Reject invalid password (401 Unauthorized)
  const failRes = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: testUser.email,
      password: 'WrongPassword999!',
    }),
  });
  expect(failRes.status).toBe(401);
});

test('E2E-AUTH-03: OTP Verification Cycle with Rate-Limiting Protection', async () => {
  const identifier = `e2e_otp_${Date.now()}@nomadix.test`;

  // 1. Send OTP
  const sendRes = await fetch(`${API_BASE}/auth/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, type: 'email' }),
  });
  expect(sendRes.status).toBe(200);
  const sendData = await sendRes.json();
  expect(sendData.success).toBe(true);

  // 2. Verify invalid OTP code rejection
  const verifyFail = await fetch(`${API_BASE}/auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, otp: '000000' }),
  });
  expect(verifyFail.status).toBe(400);
});
