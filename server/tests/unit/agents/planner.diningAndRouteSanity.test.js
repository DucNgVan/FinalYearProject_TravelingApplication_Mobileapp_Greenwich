const { runCriticAgent } = require('../../../src/agents/planner/critic.agent');
const { optimizeDaysRouteAndSchedule } = require('../../../src/agents/planner/routeOptimizer.agent');
const ItineraryModel = require('../../../src/models/itinerary.model');

describe('TD-101 TDD RED: No Consecutive Restaurants, Cross-Band Anti-ZigZag & Real Transit Persistence', () => {
  test('RED-MA-EAT-01: CriticAgent rejects consecutive restaurants (Mì Quảng Bà Mua -> Madame Lan) and North->South->North zig-zag routing', () => {
    const candidates = [
      {
        id: 'spot-thuan-phuoc',
        name: 'Cầu Thuận Phước (Suspension Bridge)',
        category: 'landmarks',
        lat: 16.0919,
        lng: 108.222,
        estimatedCost: 0,
      },
      {
        id: 'vn-dn-mi-quang-ba-mua',
        name: 'Mì Quảng Bà Mua',
        category: 'Restaurant',
        lat: 16.0692,
        lng: 108.2186,
        estimatedCost: 120000,
        isIndoor: true,
      },
      {
        id: 'spot-madame-lan',
        name: 'Madame Lan Restaurant',
        category: 'dining',
        lat: 16.082,
        lng: 108.221,
        estimatedCost: 250000,
        isIndoor: true,
      },
      {
        id: 'spot-son-tra-market',
        name: 'Chợ Đêm Sơn Trà',
        category: 'Nightlife',
        lat: 16.063,
        lng: 108.232,
        estimatedCost: 150000,
      },
    ];

    const state = {
      input: {
        city: 'Da Nang',
        daysCount: 1,
        tripPace: 'BALANCED',
      },
      candidatePlaces: candidates,
      weatherForecast: [{ dayNumber: 1, condition: 'Sunny', isRainy: false }],
      budgetPlan: { totalBudget: 3000000 },
    };

    // Exact broken draft from user's screenshot:
    // 1. North (Thuan Phuoc) -> 2. South (Mi Quang Ba Mua, LUNCH) -> 3. Back North (Madame Lan, AFTERNOON!) -> 4. South-East (Son Tra Night Market)
    const badDraft = {
      tripTitle: 'Broken Da Nang Route',
      days: [
        {
          dayNumber: 1,
          theme: 'Consecutive Restaurants & Zig-Zag',
          stops: [
            { placeId: 'spot-thuan-phuoc', timeSlot: 'MORNING', durationMinutes: 90 },
            { placeId: 'vn-dn-mi-quang-ba-mua', timeSlot: 'LUNCH', durationMinutes: 60 },
            { placeId: 'spot-madame-lan', timeSlot: 'AFTERNOON', durationMinutes: 120 },
            { placeId: 'spot-son-tra-market', timeSlot: 'DINNER', durationMinutes: 90 },
          ],
        },
      ],
    };

    const critique = runCriticAgent(state, badDraft);
    expect(critique.passed).toBe(false);
    expect(critique.issues.some((m) => /consecutive.*(meal|restaurant|dining|food)/i.test(m))).toBe(true);
    expect(critique.issues.some((m) => /zig-?zag|backtrack/i.test(m))).toBe(true);
  });

  test('RED-MA-EAT-02: RouteOptimizer prevents consecutive restaurants and eliminates North->South->North zig-zag across stops', () => {
    const zigZagDay = [
      {
        dayNumber: 1,
        items: [
          {
            id: 's1',
            name: 'Cầu Thuận Phước',
            category: 'Sights',
            lat: 16.0919,
            lng: 108.222,
            timeSlot: 'MORNING',
            durationMinutes: 60,
          },
          {
            id: 's2',
            name: 'Mì Quảng Bà Mua',
            category: 'Restaurant',
            lat: 16.0692,
            lng: 108.2186,
            timeSlot: 'LUNCH',
            durationMinutes: 60,
          },
          {
            id: 's3',
            name: 'Madame Lan Restaurant',
            category: 'dining',
            lat: 16.082,
            lng: 108.221,
            timeSlot: 'AFTERNOON',
            durationMinutes: 90,
          },
          {
            id: 's4',
            name: 'Chợ Đêm Sơn Trà',
            category: 'Nightlife',
            lat: 16.063,
            lng: 108.232,
            timeSlot: 'EVENING',
            durationMinutes: 90,
          },
        ],
      },
    ];

    const optimized = optimizeDaysRouteAndSchedule(zigZagDay, {
      city: 'Da Nang',
      tripPace: 'BALANCED',
      stayInfo: null,
    });

    const items = optimized[0].items;
    // Must not keep 2 sit-down restaurants immediately back-to-back!
    const restaurantIndices = items
      .map((it, idx) => (/restaurant|dining/i.test(it.category || '') ? idx : -1))
      .filter((i) => i !== -1);
    const hasBackToBackRestaurants = restaurantIndices.some(
      (idx, i) => i > 0 && idx - restaurantIndices[i - 1] === 1
    );
    expect(hasBackToBackRestaurants).toBe(false);
  });

  test('RED-MA-EAT-03: ItineraryModel transitSchema preserves distanceKm and isRushHour (not stripped by Mongoose)', () => {
    const doc = new ItineraryModel({
      title: 'Da Nang Real Transit',
      destinationCity: 'Da Nang',
      startDate: '2026-12-14',
      endDate: '2026-12-15',
      totalDays: 2,
      days: [
        {
          dayNumber: 1,
          dayIndex: 1,
          distanceKm: 8.7,
          items: [
            {
              id: 'stop-1',
              name: 'My Khe Beach',
              location: { name: 'My Khe Beach', address: 'Da Nang', coordinates: { lat: 16.0596, lng: 108.2478 } },
              transitToNext: {
                mode: 'DRIVING',
                distanceKm: 4.35,
                distanceMeters: 4350,
                durationMinutes: 14,
                isRushHour: true,
              },
            },
          ],
        },
      ],
    });

    const plain = doc.toObject();
    expect(plain.days[0].items[0].transitToNext.distanceKm).toBe(4.35);
    expect(plain.days[0].items[0].transitToNext.isRushHour).toBe(true);
  });
});
