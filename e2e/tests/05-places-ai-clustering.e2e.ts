import { test, expect } from 'e2e';

const API_BASE = 'http://localhost:5001/api/v1';

test('E2E-PLC-01: Places Search and Hierarchical Agglomerative Clustering (HAC) Multi-Day Routing', async () => {
  // 1. Search places in Da Nang
  const searchRes = await fetch(`${API_BASE}/places/search?city=Đà Nẵng`);
  expect(searchRes.status).toBe(200);
  const searchJson = await searchRes.json();
  expect(searchJson.success).toBe(true);

  const placesList = Array.isArray(searchJson.data) ? searchJson.data : searchJson.data.places;
  expect(placesList.length).toBeGreaterThan(0);

  const selectedPlaces = placesList.slice(0, 4);

  // 2. Generate multi-day AI plan via clustering
  const planRes = await fetch(`${API_BASE}/places/ai-plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      destinationCity: 'Đà Nẵng',
      durationDays: 2,
      places: selectedPlaces,
    }),
  });
  expect(planRes.status).toBe(200);
  const planJson = await planRes.json();
  expect(planJson.success).toBe(true);
  expect(planJson.data.days).toBeDefined();
});
