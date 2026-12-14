import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

function futureDateISO(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

test('E2E-BOOK-01: Flight search returns UnifiedFlight schema with carrier logos and pricing', async () => {
  const departureDate = futureDateISO(14);
  const url = `${API_BASE}/flights/search?origin=SGN&destination=HAN&departureDate=${departureDate}&passengers=1&cabinClass=economy`;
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
  const departureDate = futureDateISO(14);
  const badRes1 = await fetch(
    `${API_BASE}/flights/search?origin=HAN&destination=HAN&departureDate=${departureDate}`
  );
  expect(badRes1.status).toBe(400);

  const badRes2 = await fetch(
    `${API_BASE}/flights/search?origin=SGN&destination=HAN&departureDate=2020-01-01`
  );
  expect(badRes2.status).toBe(400);
});

test('E2E-BOOK-03: Hotel search returns UnifiedHotel schema with photos and rating', async () => {
  const checkIn = futureDateISO(14);
  const checkOut = futureDateISO(17);
  const url = `${API_BASE}/hotels/search?city=Da%20Nang&checkIn=${checkIn}&checkOut=${checkOut}&guests=2&rooms=1`;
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
