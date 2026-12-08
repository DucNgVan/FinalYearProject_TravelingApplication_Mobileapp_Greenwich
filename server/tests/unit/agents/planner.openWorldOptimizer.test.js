const { runDiscoveryAgent } = require('../../../src/agents/planner/discovery.agent');
const { runScoutAgent } = require('../../../src/agents/planner/scout.agent');
const { optimizeDaysRouteAndSchedule } = require('../../../src/agents/planner/routeOptimizer.agent');
const { runCriticAgent } = require('../../../src/agents/planner/critic.agent');

describe('TD-99 TDD RED: Open-World AI Discovery, Ranking, Geo-Route & Clock Optimization', () => {
  test('RED-MA-OW-01: discovery.agent discovers & ranks new tourist places outside local DB and scout.agent merges them with Wizard mustInclude spots', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      places: [
        {
          name: 'Grand World Phu Quoc',
          category: 'Sights',
          address: 'Bai Dai, Ganh Dau, Phu Quoc',
          lat: 10.3315,
          lng: 103.8548,
          rating: 4.7,
          rankScore: 9.4,
          bestTimeToVisit: 'EVENING',
          bestTimeReason: 'Venice canal light show and vibrant night performances',
          recommendedDurationMinutes: 150,
          estimatedCost: 200000,
          isIndoor: false,
        },
        {
          name: 'Sao Beach (Bai Sao)',
          category: 'Nature',
          address: 'An Thoi, Phu Quoc',
          lat: 10.0566,
          lng: 104.0347,
          rating: 4.8,
          rankScore: 9.6,
          bestTimeToVisit: 'MORNING',
          bestTimeReason: 'Calm turquoise water and soft sunlight before noon heat',
          recommendedDurationMinutes: 120,
          estimatedCost: 50000,
          isIndoor: false,
        },
      ],
    });

    const discovered = await runDiscoveryAgent(
      {
        input: {
          city: 'Phu Quoc',
          daysCount: 2,
          vibes: ['beaches', 'food'],
          selectedSpots: [],
        },
      },
      { llmClient: llmMock, geocodeFn: async () => null }
    );

    expect(llmMock).toHaveBeenCalledTimes(1);
    expect(discovered).toHaveLength(2);
    // Must be ranked descending by rankScore (9.6 before 9.4)
    expect(discovered[0].name).toBe('Sao Beach (Bai Sao)');
    expect(discovered[0].rankScore).toBe(9.6);
    expect(discovered[0].bestTimeToVisit).toBe('MORNING');
    expect(discovered[0].recommendedDurationMinutes).toBe(120);

    // Scout agent must merge Wizard mustInclude spots FIRST, followed by AI discovered ranked places
    const merged = await runScoutAgent(
      {
        input: {
          city: 'Phu Quoc',
          daysCount: 2,
          vibes: ['beaches'],
          selectedSpots: [
            {
              id: 'wiz-sunset-town',
              name: 'Sunset Town Phu Quoc',
              category: 'Sights',
              lat: 10.0308,
              lng: 104.0061,
            },
          ],
        },
      },
      { discoveryFn: async () => discovered }
    );

    expect(merged[0]).toMatchObject({
      id: 'wiz-sunset-town',
      mustInclude: true,
    });
    expect(merged.some((p) => p.name === 'Sao Beach (Bai Sao)' && p.source === 'AI_DISCOVERY')).toBe(true);
    expect(merged.some((p) => p.name === 'Grand World Phu Quoc' && p.rankScore === 9.4)).toBe(true);
  });

  test('RED-MA-OW-02: routeOptimizer.agent orders stops geographically to cut zig-zag distance and computes real startTime-endTime + transitToNext + day.distanceKm', () => {
    // 3 morning stops where B is far north, A is south, C is right next to A
    // Unoptimized order: A -> B -> C (zig-zags south -> north -> south)
    // Optimized order starting near South hotel: A -> C -> B
    const unoptimizedDays = [
      {
        dayNumber: 1,
        dayIndex: 1,
        title: 'Coastal Discovery',
        items: [
          {
            id: 'stop-a',
            title: 'Marble Mountains',
            name: 'Marble Mountains',
            category: 'Sights',
            timeSlot: 'MORNING',
            durationMinutes: 120,
            lat: 16.0044,
            lng: 108.2638,
            bestTimeToVisit: 'MORNING',
          },
          {
            id: 'stop-b',
            title: 'Linh Ung Pagoda Son Tra',
            name: 'Linh Ung Pagoda Son Tra',
            category: 'Sights',
            timeSlot: 'MORNING',
            durationMinutes: 90,
            lat: 16.1003,
            lng: 108.2777,
            bestTimeToVisit: 'MORNING',
          },
          {
            id: 'stop-c',
            title: 'Non Nuoc Beach',
            name: 'Non Nuoc Beach',
            category: 'Nature',
            timeSlot: 'MORNING',
            durationMinutes: 60,
            lat: 16.0085,
            lng: 108.2699,
            bestTimeToVisit: 'MORNING',
          },
        ],
      },
    ];

    const optimized = optimizeDaysRouteAndSchedule(unoptimizedDays, {
      stayInfo: { lat: 16.002, lng: 108.261 },
    });

    expect(optimized).toHaveLength(1);
    const items = optimized[0].items;
    // Must reorder A -> C -> B instead of A -> B -> C!
    expect(items.map((i) => i.id)).toEqual(['stop-a', 'stop-c', 'stop-b']);

    // Must compute exact sequential clock schedule accounting for durationMinutes + transitMinutes
    expect(items[0].startTime).toBe('08:30');
    expect(items[0].endTime).toBe('10:30');
    expect(items[0].transitToNext).toEqual(
      expect.objectContaining({
        distanceKm: expect.any(Number),
        durationMinutes: expect.any(Number),
      })
    );
    expect(items[1].startTime).toMatch(/^\d{2}:\d{2}$/);
    expect(items[1].endTime).toMatch(/^\d{2}:\d{2}$/);
    expect(items[1].startTime > items[0].endTime).toBe(true);
    expect(optimized[0].distanceKm).toBeGreaterThan(0);
    expect(optimized[0].distanceKm).toBeLessThan(15); // Zig-zag would be >21km!
  });

  test('RED-MA-OW-03: critic.agent flags overloaded day (>660 mins total duration) and evening-only attraction scheduled in MORNING', () => {
    const state = {
      input: { city: 'Da Nang', daysCount: 1, budgetPerPerson: 3000000 },
      candidatePlaces: [
        {
          id: 'pl-night-market',
          name: 'Son Tra Night Market',
          category: 'Food',
          lat: 16.0615,
          lng: 108.2321,
          estimatedCost: 150000,
          isIndoor: true,
          bestTimeToVisit: 'EVENING',
          recommendedDurationMinutes: 360,
        },
        {
          id: 'pl-bana',
          name: 'Ba Na Hills',
          category: 'Sights',
          lat: 15.9977,
          lng: 107.9881,
          estimatedCost: 900000,
          isIndoor: false,
          bestTimeToVisit: 'MORNING',
          recommendedDurationMinutes: 360,
        },
      ],
      weatherForecast: [{ dayNumber: 1, condition: 'Sunny', isRainy: false }],
      budgetPlan: { totalBudget: 3000000 },
    };

    const badDraft = {
      tripTitle: 'Exhausting Misaligned Day',
      days: [
        {
          dayNumber: 1,
          theme: 'Overpacked',
          stops: [
            {
              placeId: 'pl-night-market',
              timeSlot: 'MORNING',
              duration: '6h',
              durationMinutes: 360,
              estimatedCost: 150000,
              reason: 'Wrong time slot for night market',
            },
            {
              placeId: 'pl-bana',
              timeSlot: 'AFTERNOON',
              duration: '6h',
              durationMinutes: 360,
              estimatedCost: 900000,
              reason: 'Too many hours in one day',
            },
          ],
        },
      ],
      tips: [],
    };

    const critique = runCriticAgent(state, badDraft);
    expect(critique.passed).toBe(false);
    expect(critique.issues.some((i) => /overpacked|duration|minutes/i.test(i))).toBe(true);
    expect(critique.issues.some((i) => /best visited in EVENING|time slot/i.test(i))).toBe(true);
  });
});
