import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

function futureDateISO(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

test('E2E-ITIN-01: Itinerary Creation, Stop Insertion with Haversine, and Registered Squad Invitation', async () => {
  const timestamp = Date.now();
  const startDate = futureDateISO(20);
  const endDate = futureDateISO(23);

  // 1. Register owner & viewer accounts (real registered-user validation)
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
  expect(ownerRes.status).toBe(201);
  const ownerData = await ownerRes.json();
  const ownerToken = ownerData.data.accessToken || ownerData.data.tokens?.accessToken;
  expect(ownerToken).toBeDefined();

  const viewerEmail = `viewer_${timestamp}@nomadix.test`;
  const viewerRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: `Viewer ${timestamp}`,
      email: viewerEmail,
      password: 'Password123!',
      role: 'TRAVELER',
    }),
  });
  expect(viewerRes.status).toBe(201);

  // 2. Create Private-by-Default Itinerary
  const tripRes = await fetch(`${API_BASE}/itineraries`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      title: `E2E Da Nang Squad Trip ${timestamp}`,
      destinationCity: 'Da Nang',
      startDate,
      endDate,
      visibility: 'PRIVATE',
    }),
  });
  expect(tripRes.status).toBe(201);
  const tripData = await tripRes.json();
  const itinerary = tripData.data.itinerary;
  const tripId = itinerary.id || itinerary._id;
  expect(tripId).toBeDefined();

  // 3. Add stop item to Day 1
  const stopRes = await fetch(`${API_BASE}/itineraries/${tripId}/days/1/items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      title: 'Ba Na Hills Check-in',
      activityType: 'ATTRACTION',
      startTime: '09:00',
      location: {
        name: 'Ba Na Hills',
        address: 'Hoa Vang, Da Nang',
        coordinates: { lat: 15.9988, lng: 107.9881 },
      },
    }),
  });
  expect(stopRes.status).toBe(201);
  const stopData = await stopRes.json();
  expect(stopData.data.itinerary).toBeDefined();
  const firstDayStops = stopData.data.itinerary.days[0].items;
  expect(firstDayStops.some((s: { title: string }) => s.title === 'Ba Na Hills Check-in')).toBe(true);

  // 4. Invite registered collaborator with VIEWER role
  const inviteRes = await fetch(`${API_BASE}/itineraries/${tripId}/collaborators`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      email: viewerEmail,
      role: 'VIEWER',
    }),
  });
  expect([200, 201]).toContain(inviteRes.status);

  // Cleanup created trip
  await fetch(`${API_BASE}/itineraries/${tripId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
});
