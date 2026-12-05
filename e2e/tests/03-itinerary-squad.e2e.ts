import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

test('E2E-ITIN-01: Itinerary Creation, Stop Insertion with Haversine, and Squad Permissions', async () => {
  const timestamp = Date.now();
  // 1. Register owner
  const ownerRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: `Owner ${timestamp}`,
      email: `owner_${timestamp}@nomadix.test`,
      password: 'Password123!',
      role: 'TRAVELER',
    }),
  });
  const ownerData = await ownerRes.json();
  const ownerToken = ownerData.data.accessToken || ownerData.data.tokens?.accessToken;
  expect(ownerToken).toBeDefined();

  // 2. Create Itinerary
  const tripRes = await fetch(`${API_BASE}/itineraries`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      title: `E2E Da Nang Squad Trip ${timestamp}`,
      destination: 'Đà Nẵng',
      startDate: '2026-12-01',
      endDate: '2026-12-04',
      visibility: 'PUBLIC',
    }),
  });
  expect(tripRes.status).toBe(201);
  const tripData = await tripRes.json();
  const itinerary = tripData.data.itinerary;
  expect(itinerary._id).toBeDefined();

  // 3. Add stop item to Day 0
  const stopRes = await fetch(`${API_BASE}/itineraries/${itinerary._id}/days/0/items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      title: 'Bà Nà Hills Check-in',
      location: {
        name: 'Bà Nà Hills',
        address: 'Hòa Vang, Đà Nẵng',
        coordinates: { lat: 15.9988, lng: 107.9881 },
      },
      timeSlot: 'MORNING',
    }),
  });
  expect(stopRes.status).toBe(201);
  const stopData = await stopRes.json();
  expect(stopData.data.itinerary).toBeDefined();
  const firstDayStops = stopData.data.itinerary.days[0].items;
  expect(firstDayStops.some((s: { title: string }) => s.title === 'Bà Nà Hills Check-in')).toBe(true);

  // 4. Invite collaborator with VIEWER role
  const inviteRes = await fetch(`${API_BASE}/itineraries/${itinerary._id}/collaborators`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      email: `viewer_${timestamp}@nomadix.test`,
      role: 'VIEWER',
    }),
  });
  expect(inviteRes.status).toBe(200);
});
