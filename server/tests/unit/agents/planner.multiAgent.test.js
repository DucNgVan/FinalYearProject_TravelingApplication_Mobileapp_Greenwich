const { runCriticAgent } = require('../../../src/agents/planner/critic.agent');
const { runMultiAgentPlanner } = require('../../../src/agents/planner/orchestrator');

describe('TD-96 TDD RED: Multi-Agent Trip Planner (Scout, Weather, Budget, Synthesizer, Critic & Fallback)', () => {
  const sampleCandidates = [
    {
      id: 'pl-dragon',
      name: 'Dragon Bridge',
      category: 'Sights',
      lat: 16.0611,
      lng: 108.2273,
      rating: 4.8,
      estimatedCost: 0,
      isIndoor: false,
    },
    {
      id: 'pl-miquang',
      name: 'Mi Quang Ba Mua',
      category: 'Food',
      lat: 16.0678,
      lng: 108.2208,
      rating: 4.7,
      estimatedCost: 120000,
      isIndoor: true,
    },
    {
      id: 'pl-cham-museum',
      name: 'Museum of Cham Sculpture',
      category: 'Sights',
      lat: 16.0606,
      lng: 108.2234,
      rating: 4.6,
      estimatedCost: 60000,
      isIndoor: true,
    },
    {
      id: 'pl-far-away',
      name: 'Hue Imperial City',
      category: 'Sights',
      lat: 16.4698,
      lng: 107.5784,
      rating: 4.9,
      estimatedCost: 200000,
      isIndoor: false,
    },
  ];

  test('RED-MA-01: critic.agent flags hallucinated placeId, duplicate place, rainy outdoor stop, >35km jump, and over-budget itinerary', () => {
    const state = {
      input: { city: 'Da Nang', daysCount: 2, budgetPerPerson: 300000, travelMode: 'solo' },
      candidatePlaces: sampleCandidates,
      weatherForecast: [
        { dayNumber: 1, condition: 'Heavy Rain', temp: '24°C', isRainy: true },
        { dayNumber: 2, condition: 'Sunny', temp: '29°C', isRainy: false },
      ],
      budgetPlan: { totalBudget: 300000, dailyActivityAndFoodCap: 150000, currency: 'VND' },
    };

    const badDraft = {
      tripTitle: 'Bad Draft Trip',
      days: [
        {
          dayNumber: 1,
          theme: 'Rainy Outdoor & Far Jump',
          stops: [
            {
              placeId: 'pl-fake-hallucinated',
              timeSlot: 'MORNING',
              duration: '1.5h',
              estimatedCost: 100000,
              reason: 'Hallucinated stop',
            },
            {
              placeId: 'pl-dragon',
              timeSlot: 'AFTERNOON',
              duration: '1.5h',
              estimatedCost: 200000,
              reason: 'Outdoor on rainy day',
            },
            {
              placeId: 'pl-far-away',
              timeSlot: 'EVENING',
              duration: '2h',
              estimatedCost: 250000,
              reason: 'Way too far (>35km)',
            },
          ],
        },
        {
          dayNumber: 2,
          theme: 'Duplicate Stop',
          stops: [
            {
              placeId: 'pl-dragon',
              timeSlot: 'MORNING',
              duration: '1h',
              estimatedCost: 0,
              reason: 'Duplicated from day 1',
            },
          ],
        },
      ],
      tips: [],
    };

    const critique = runCriticAgent(state, badDraft);
    expect(critique.passed).toBe(false);
    expect(critique.issues.some((i) => /Hallucinated/i.test(i))).toBe(true);
    expect(critique.issues.some((i) => /Duplicate/i.test(i))).toBe(true);
    expect(critique.issues.some((i) => /rainy/i.test(i))).toBe(true);
    expect(critique.issues.some((i) => /km apart/i.test(i))).toBe(true);
    expect(critique.issues.some((i) => /exceeds budget/i.test(i))).toBe(true);
  });

  test('RED-MA-02: orchestrator runs parallel research, triggers Critic reflection loop on v1 hallucination, passes on v2, and hydrates real GPS coordinates', async () => {
    const llmMock = jest
      .fn()
      // Attempt 1: Hallucinated placeId -> Critic must reject and send feedback
      .mockResolvedValueOnce({
        tripTitle: 'Da Nang 2D Discovery',
        days: [
          {
            dayNumber: 1,
            theme: 'Day 1',
            stops: [
              {
                placeId: 'pl-not-real-999',
                timeSlot: 'MORNING',
                duration: '2h',
                estimatedCost: 50000,
                reason: 'Hallucinated',
              },
            ],
          },
          {
            dayNumber: 2,
            theme: 'Day 2',
            stops: [
              {
                placeId: 'pl-miquang',
                timeSlot: 'LUNCH',
                duration: '1h',
                estimatedCost: 120000,
                reason: 'Local specialty',
              },
            ],
          },
        ],
        tips: ['Carry cash'],
      })
      // Attempt 2: Uses real candidate IDs -> Critic passes!
      .mockResolvedValueOnce({
        tripTitle: 'Da Nang Cultural & Culinary Escape',
        days: [
          {
            dayNumber: 1,
            theme: 'Indoor Culture & Gastronomy',
            stops: [
              {
                placeId: 'pl-cham-museum',
                timeSlot: 'MORNING',
                duration: '2h',
                estimatedCost: 60000,
                reason: 'Indoor museum ideal for morning',
              },
              {
                placeId: 'pl-miquang',
                timeSlot: 'LUNCH',
                duration: '1h',
                estimatedCost: 120000,
                reason: 'Authentic Da Nang noodles nearby',
              },
            ],
          },
          {
            dayNumber: 2,
            theme: 'Riverside Highlights',
            stops: [
              {
                placeId: 'pl-dragon',
                timeSlot: 'EVENING',
                duration: '1.5h',
                estimatedCost: 0,
                reason: 'Iconic riverside sunset view',
              },
            ],
          },
        ],
        tips: ['Book evening riverfront seats early'],
      });

    const result = await runMultiAgentPlanner(
      {
        city: 'Da Nang',
        daysCount: 2,
        budgetPerPerson: 2000000,
        travelMode: 'solo',
        vibes: ['Food', 'Sights'],
      },
      {
        llmClient: llmMock,
        scoutFn: async () => sampleCandidates,
        weatherFn: async () => [
          { dayNumber: 1, condition: 'Rain', temp: '25°C', isRainy: true },
          { dayNumber: 2, condition: 'Sunny', temp: '29°C', isRainy: false },
        ],
        bypassCache: true,
      }
    );

    expect(llmMock).toHaveBeenCalledTimes(2);
    expect(result.source).toBe('MULTI_AGENT_AI');
    expect(result.critique.passed).toBe(true);
    expect(result.days).toHaveLength(2);
    expect(result.days[0].items[0]).toMatchObject({
      id: 'pl-cham-museum',
      title: 'Museum of Cham Sculpture',
      lat: 16.0606,
      lng: 108.2234,
    });
    expect(result.trace.some((t) => t.step === 'SYNTH_CRITIC_V1' && t.passed === false)).toBe(true);
    expect(result.trace.some((t) => t.step === 'SYNTH_CRITIC_V2' && t.passed === true)).toBe(true);
  });

  test('RED-MA-03: orchestrator gracefully falls back to HAC clustering (ALGORITHMIC_FALLBACK) when Gemini API fails', async () => {
    const failingLlm = jest.fn().mockRejectedValue(new Error('Gemini rate limit 429'));

    const result = await runMultiAgentPlanner(
      {
        city: 'Da Nang',
        daysCount: 2,
        budgetPerPerson: 3000000,
        travelMode: 'group',
        vibes: ['Sights'],
      },
      {
        llmClient: failingLlm,
        scoutFn: async () => sampleCandidates,
        weatherFn: async () => [
          { dayNumber: 1, condition: 'Sunny', temp: '28°C', isRainy: false },
          { dayNumber: 2, condition: 'Sunny', temp: '29°C', isRainy: false },
        ],
        bypassCache: true,
      }
    );

    expect(result.source).toBe('ALGORITHMIC_FALLBACK');
    expect(Array.isArray(result.days)).toBe(true);
    expect(result.days.length).toBeGreaterThanOrEqual(1);
    expect(result.trace.some((t) => t.step === 'FALLBACK_HAC')).toBe(true);
  });

  test('RED-MA-WIZ-01: wizard selectedSpots, stayInfo & travelersCount are merged as mustInclude candidates and passed to Synthesizer Agent', async () => {
    const wizardSelectedSpots = [
      {
        id: 'wiz-spot-ban-co',
        name: 'Ban Co Peak',
        category: 'Adventure',
        lat: 16.1202,
        lng: 108.2775,
        duration: 2,
        address: 'Son Tra Peninsula, Da Nang',
      },
      {
        id: 'wiz-spot-my-khe',
        name: 'My Khe Beach',
        category: 'Nature',
        lat: 16.0592,
        lng: 108.2481,
        duration: 1.5,
        address: 'Vo Nguyen Giap, Da Nang',
      },
    ];

    let capturedUserPrompt = null;
    const llmMock = jest.fn().mockImplementation(async ({ userPrompt }) => {
      capturedUserPrompt = JSON.parse(userPrompt);
      return {
        tripTitle: 'Da Nang Wizard Multi-Agent Plan',
        days: [
          {
            dayNumber: 1,
            theme: 'Peninsula & Beach Highlights',
            stops: [
              {
                placeId: 'wiz-spot-ban-co',
                timeSlot: 'MORNING',
                duration: '2h',
                estimatedCost: 50000,
                reason: 'Selected in Wizard: iconic mountain peak',
              },
              {
                placeId: 'wiz-spot-my-khe',
                timeSlot: 'AFTERNOON',
                duration: '1.5h',
                estimatedCost: 0,
                reason: 'Selected in Wizard: golden coastal walk',
              },
            ],
          },
        ],
        tips: ['Start early from your hotel'],
      };
    });

    const result = await runMultiAgentPlanner(
      {
        city: 'Da Nang',
        daysCount: 1,
        budgetPerPerson: 2500000,
        travelMode: 'group',
        travelersCount: 4,
        vibes: ['beaches', 'adventure'],
        selectedSpots: wizardSelectedSpots,
        stayInfo: { name: 'Haian Beach Hotel', address: 'Vo Nguyen Giap, Da Nang' },
      },
      {
        llmClient: llmMock,
        weatherFn: async () => [{ dayNumber: 1, condition: 'Sunny', temp: '29°C', isRainy: false }],
        bypassCache: true,
      }
    );

    expect(llmMock).toHaveBeenCalledTimes(1);
    expect(capturedUserPrompt).toBeTruthy();
    // Wizard selected spots must be present in CANDIDATE_PLACES with mustInclude: true
    const mustIncludeIds = (capturedUserPrompt.CANDIDATE_PLACES || [])
      .filter((p) => p.mustInclude === true)
      .map((p) => p.id);
    expect(mustIncludeIds).toContain('wiz-spot-ban-co');
    expect(mustIncludeIds).toContain('wiz-spot-my-khe');
    expect(capturedUserPrompt.request.stayInfo).toEqual(
      expect.objectContaining({ name: 'Haian Beach Hotel' })
    );
    expect(capturedUserPrompt.request.travelersCount).toBe(4);
    expect(result.source).toBe('MULTI_AGENT_AI');
    expect(result.days[0].items.map((i) => i.id)).toEqual(['wiz-spot-ban-co', 'wiz-spot-my-khe']);
  });
});
