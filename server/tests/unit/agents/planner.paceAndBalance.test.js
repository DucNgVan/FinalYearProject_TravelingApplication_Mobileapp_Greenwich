const PlacesService = require('../../../src/services/places.service');
const { runCriticAgent } = require('../../../src/agents/planner/critic.agent');
const {
  optimizeDaysRouteAndSchedule,
} = require('../../../src/agents/planner/routeOptimizer.agent');
const { runMultiAgentPlanner } = require('../../../src/agents/planner/orchestrator');

describe('TD-100 TDD RED: Trip Pace, Balanced Days, Rush-Hour Buffers, Closed-Day Guard & Base-Hub Closed Loop', () => {
  test('RED-MA-BAL-01: Da Nang 7 central spots + 1 far Ba Na Hills MUST balance across 2 days (never 7 vs 1) in both HAC & fallback', async () => {
    const daNangPlaces = [
      { id: 'dn-1', name: 'My Khe Beach', category: 'Nature', lat: 16.0596, lng: 108.2478, rating: 4.8, estimatedCost: 0 },
      { id: 'dn-2', name: 'Dragon Bridge', category: 'Sights', lat: 16.0611, lng: 108.2275, rating: 4.8, estimatedCost: 0 },
      { id: 'dn-3', name: 'Cham Sculpture Museum', category: 'Culture', lat: 16.0608, lng: 108.2233, rating: 4.7, estimatedCost: 60000, isIndoor: true },
      { id: 'dn-4', name: 'Han Market', category: 'Food', lat: 16.0680, lng: 108.2242, rating: 4.5, estimatedCost: 120000, isIndoor: true },
      { id: 'dn-5', name: 'Linh Ung Pagoda', category: 'Sights', lat: 16.1003, lng: 108.2777, rating: 4.9, estimatedCost: 0 },
      { id: 'dn-6', name: 'Marble Mountains', category: 'Sights', lat: 16.0033, lng: 108.2633, rating: 4.8, estimatedCost: 40000 },
      { id: 'dn-7', name: 'Son Tra Night Market', category: 'Food', lat: 16.0619, lng: 108.2323, rating: 4.6, estimatedCost: 150000 },
      { id: 'dn-8', name: 'Ba Na Hills', category: 'Adventure', lat: 15.9977, lng: 107.9881, rating: 4.7, estimatedCost: 900000 },
    ];

    const placesService = new PlacesService();
    const clustered = placesService.clusterPlacesIntoDays(daNangPlaces, 2);
    const day1Count = (clustered.days[1] || []).length;
    const day2Count = (clustered.days[2] || []).length;

    expect(day1Count).toBeGreaterThanOrEqual(3);
    expect(day1Count).toBeLessThanOrEqual(5);
    expect(day2Count).toBeGreaterThanOrEqual(3);
    expect(day2Count).toBeLessThanOrEqual(5);
    expect(Math.abs(day1Count - day2Count)).toBeLessThanOrEqual(2);

    // Also verify orchestrator ALGORITHMIC_FALLBACK never outputs 7 vs 1
    const fallbackResult = await runMultiAgentPlanner(
      {
        city: 'Da Nang',
        daysCount: 2,
        tripPace: 'BALANCED',
        budgetPerPerson: 3000000,
      },
      {
        bypassCache: true,
        scoutFn: async () => daNangPlaces,
        weatherFn: async () => [
          { dayNumber: 1, condition: 'Sunny', isRainy: false },
          { dayNumber: 2, condition: 'Sunny', isRainy: false },
        ],
        llmClient: async () => {
          throw new Error('Simulated LLM offline');
        },
      }
    );

    expect(fallbackResult.days).toHaveLength(2);
    expect(fallbackResult.days[0].items.length).toBeGreaterThanOrEqual(2);
    expect(fallbackResult.days[1].items.length).toBeGreaterThanOrEqual(2);
    expect(
      Math.abs(fallbackResult.days[0].items.length - fallbackResult.days[1].items.length)
    ).toBeLessThanOrEqual(2);
  });

  test('RED-MA-BAL-02: CriticAgent rejects imbalanced days (7 vs 1), pace violations (RELAXED > 4), and venues closed on trip weekday', () => {
    const candidates = [
      { id: 'p1', name: 'Spot 1', lat: 16.06, lng: 108.22, estimatedCost: 0, isIndoor: true, closedDays: ['Monday'] },
      { id: 'p2', name: 'Spot 2', lat: 16.061, lng: 108.222, estimatedCost: 0 },
      { id: 'p3', name: 'Spot 3', lat: 16.062, lng: 108.224, estimatedCost: 0 },
      { id: 'p4', name: 'Spot 4', lat: 16.063, lng: 108.226, estimatedCost: 0 },
      { id: 'p5', name: 'Spot 5', lat: 16.064, lng: 108.228, estimatedCost: 0 },
      { id: 'p6', name: 'Spot 6', lat: 16.065, lng: 108.230, estimatedCost: 0 },
      { id: 'p7', name: 'Spot 7', lat: 16.066, lng: 108.232, estimatedCost: 0 },
      { id: 'p8', name: 'Spot 8', lat: 16.067, lng: 108.234, estimatedCost: 0 },
    ];

    // 2026-12-14 is a Monday!
    const state = {
      input: {
        city: 'Da Nang',
        daysCount: 2,
        tripPace: 'RELAXED',
        startDate: '2026-12-14',
      },
      candidatePlaces: candidates,
      weatherForecast: [],
      budgetPlan: { totalBudget: 5000000 },
    };

    const imbalancedDraft = {
      tripTitle: 'Imbalanced Da Nang',
      days: [
        {
          dayNumber: 1,
          theme: 'Overloaded Monday',
          stops: [
            { placeId: 'p1', timeSlot: 'MORNING', durationMinutes: 60 },
            { placeId: 'p2', timeSlot: 'MORNING', durationMinutes: 60 },
            { placeId: 'p3', timeSlot: 'LUNCH', durationMinutes: 60 },
            { placeId: 'p4', timeSlot: 'AFTERNOON', durationMinutes: 60 },
            { placeId: 'p5', timeSlot: 'AFTERNOON', durationMinutes: 60 },
            { placeId: 'p6', timeSlot: 'SUNSET', durationMinutes: 60 },
            { placeId: 'p7', timeSlot: 'EVENING', durationMinutes: 60 },
          ],
        },
        {
          dayNumber: 2,
          theme: 'Lonely Tuesday',
          stops: [{ placeId: 'p8', timeSlot: 'MORNING', durationMinutes: 60 }],
        },
      ],
    };

    const critique = runCriticAgent(state, imbalancedDraft);
    expect(critique.passed).toBe(false);
    // Must flag imbalance / max stops for RELAXED pace
    expect(critique.issues.some((m) => /imbalance|RELAXED|max/i.test(m))).toBe(true);
    // Must flag closed Monday venue
    expect(critique.issues.some((m) => /closed.*Monday/i.test(m))).toBe(true);
  });

  test('RED-MA-BAL-03: RouteOptimizer adds 15-30m rest buffers, rush-hour transit surcharge (17:00-19:00), and pins fixed-time anchorPoints', () => {
    const days = [
      {
        dayNumber: 1,
        items: [
          {
            id: 's1',
            name: 'Morning Beach',
            lat: 16.0596,
            lng: 108.2478,
            timeSlot: 'MORNING',
            durationMinutes: 90,
          },
          {
            id: 's2',
            name: 'Sunset Bridge',
            lat: 16.0611,
            lng: 108.2275,
            timeSlot: 'SUNSET',
            durationMinutes: 60,
          },
          {
            id: 's3',
            name: 'Evening Market',
            lat: 16.0680,
            lng: 108.2242,
            timeSlot: 'EVENING',
            durationMinutes: 90,
          },
        ],
      },
    ];

    const optimized = optimizeDaysRouteAndSchedule(days, {
      city: 'Da Nang',
      tripPace: 'BALANCED',
      stayInfo: { name: 'Sala Danang Beach Hotel', lat: 16.0620, lng: 108.2460 },
      anchorPoints: [{ title: 'AO Show Ticket', dayNumber: 1, time: '19:30', durationMinutes: 90 }],
    });

    const items = optimized[0].items;
    // Buffer minutes between legs must be >= 15 and <= 30
    expect(items[0].bufferMinutes).toBeGreaterThanOrEqual(15);
    expect(items[0].bufferMinutes).toBeLessThanOrEqual(30);

    // Sunset leg departing ~17:30 is in rush hour (17:00-19:00)
    const sunsetStop = items.find((i) => i.id === 's2');
    expect(sunsetStop.transitToNext.isRushHour).toBe(true);

    // Anchor point must be pinned at exact 19:30
    const anchorStop = items.find((i) => i.isAnchor || /AO Show/i.test(i.name));
    expect(anchorStop).toBeTruthy();
    expect(anchorStop.startTime).toBe('19:30');
  });

  test('RED-MA-LOOP-04: Every day starts AND ends at user hotel (stayInfo) — or falls back to City Center when stayInfo is skipped', () => {
    const sampleDay = [
      {
        dayNumber: 1,
        items: [
          { id: 'a1', name: 'My Khe Beach', lat: 16.0596, lng: 108.2478, timeSlot: 'MORNING', durationMinutes: 90 },
          { id: 'a2', name: 'Dragon Bridge', lat: 16.0611, lng: 108.2275, timeSlot: 'AFTERNOON', durationMinutes: 60 },
        ],
      },
    ];

    // Case 1: User selected a hotel in Wizard
    const withHotel = optimizeDaysRouteAndSchedule(sampleDay, {
      city: 'Da Nang',
      stayInfo: { name: 'InterContinental Danang', lat: 16.1205, lng: 108.3055 },
    });
    expect(withHotel[0].startPoint).toMatchObject({
      name: 'InterContinental Danang',
      isHotel: true,
    });
    expect(withHotel[0].endPoint).toMatchObject({
      name: 'InterContinental Danang',
      isHotel: true,
    });
    expect(withHotel[0].items[0].transitFromBase).toBeDefined();
    expect(withHotel[0].items[0].transitFromBase.fromName).toBe('InterContinental Danang');
    expect(withHotel[0].items[0].transitFromBase.distanceKm).toBeGreaterThan(0);

    const lastWithHotel = withHotel[0].items[withHotel[0].items.length - 1];
    expect(lastWithHotel.returnToBase).toBeDefined();
    expect(lastWithHotel.returnToBase.toName).toBe('InterContinental Danang');
    expect(lastWithHotel.returnToBase.distanceKm).toBeGreaterThan(0);

    // Case 2: User skipped hotel (stayInfo = null) -> defaults to City Center
    const skippedHotel = optimizeDaysRouteAndSchedule(sampleDay, {
      city: 'Da Nang',
      stayInfo: null,
    });
    expect(skippedHotel[0].startPoint).toMatchObject({
      name: 'Da Nang City Center',
      isHotel: false,
    });
    expect(skippedHotel[0].endPoint).toMatchObject({
      name: 'Da Nang City Center',
      isHotel: false,
    });
    expect(skippedHotel[0].items[0].transitFromBase.fromName).toBe('Da Nang City Center');
    expect(
      skippedHotel[0].items[skippedHotel[0].items.length - 1].returnToBase.toName
    ).toBe('Da Nang City Center');
  });
});
