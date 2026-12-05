import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

test('E2E-BOOK-01: Flight search returns UnifiedFlight schema with carrier logos and pricing', async () => {
  const url = `${API_BASE}/flights/search?origin=SGN&destination=HAN&departureDate=2026-12-01&passengers=1&cabinClass=economy`;
  const res = await fetch(url);
  expect(res.status).toBe(200);
  const json = await res.json();
  expect(json.success).toBe(true);
  expect(Array.isArray(json.data.flights)).toBe(true);
  expect(json.data.flights.length).toBeGreaterThan(0);

  const firstFlight = json.data.flights[0];
  expect(firstFlight.id).toBeDefined();
  expect(firstFlight.airlineName).toBeDefined();
  expect(firstFlight.price).toBeDefined();
  expect(typeof firstFlight.price.amount).toBe('number');
  expect(firstFlight.origin).toBe('SGN');
  expect(firstFlight.destination).toBe('HAN');
});

test('E2E-BOOK-02: Flight search validation catches identical origin/destination and past dates', async () => {
  // Same origin and destination
  const badRes1 = await fetch(`${API_BASE}/flights/search?origin=HAN&destination=HAN&departureDate=2026-12-01`);
  expect(badRes1.status).toBe(400);

  // Past departure date
  const badRes2 = await fetch(`${API_BASE}/flights/search?origin=SGN&destination=HAN&departureDate=2020-01-01`);
  expect(badRes2.status).toBe(400);
});

test('E2E-BOOK-03: Hotel search returns UnifiedHotel schema with photos and rating', async () => {
  const url = `${API_BASE}/hotels/search?city=Hội An&checkIn=2026-12-01&checkOut=2026-12-05&guests=2&rooms=1`;
  const res = await fetch(url);
  expect(res.status).toBe(200);
  const json = await res.json();
  expect(json.success).toBe(true);
  expect(Array.isArray(json.data.hotels)).toBe(true);
  expect(json.data.hotels.length).toBeGreaterThan(0);

  const firstHotel = json.data.hotels[0];
  expect(firstHotel.id).toBeDefined();
  expect(firstHotel.name).toBeDefined();
  expect(firstHotel.starRating).toBeDefined();
  expect(firstHotel.pricePerNight).toBeDefined();
  expect(firstHotel.totalPrice).toBeDefined();
  expect(firstHotel.heroPhoto || firstHotel.thumbnailUrl).toBeDefined();
});
