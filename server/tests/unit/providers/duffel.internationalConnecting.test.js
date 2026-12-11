const duffelProvider = require('../../../src/providers/duffel.provider');
const normalizerService = require('../../../src/services/normalizer.service');

describe('TDD RED (TD-123): Long-Haul Connecting Flights (ZRH -> DAD) Duration, Final Arrival & Distinct Multi-Leg Deduplication', () => {
  test('RED-TD123-BE-01: parses multi-day ISO durations (P1DT11H15M), uses final segment arrivalTime, and preserves distinct connecting itineraries sharing the same first leg', () => {
    // 1. Multi-day ISO-8601 duration parsing
    expect(duffelProvider._parseDuration('P1DT11H15M')).toBe(2115); // 24*60 + 11*60 + 15
    expect(duffelProvider._parseDuration('P1DT2H30M')).toBe(1590);
    expect(duffelProvider._parseDuration('PT18H40M')).toBe(1120);

    // 2. Three distinct Singapore Airlines ZRH->SIN->DAD itineraries sharing first leg SQ-0345
    const rawOffers = [
      {
        id: 'off-sq-fast',
        owner: { iata_code: 'SQ', name: 'Singapore Airlines' },
        total_amount: '1582.39',
        total_currency: 'EUR',
        cabin_class: 'economy',
        slices: [
          {
            duration: 'PT18H40M',
            origin: { iata_code: 'ZRH', name: 'Zurich Airport', city_name: 'Zurich' },
            destination: { iata_code: 'DAD', name: 'Da Nang International Airport', city_name: 'Da Nang' },
            segments: [
              {
                operating_carrier: { iata_code: 'SQ' },
                operating_carrier_flight_number: '0345',
                origin: { iata_code: 'ZRH' },
                destination: { iata_code: 'SIN' },
                departing_at: '2026-12-20T10:15:00',
                arriving_at: '2026-12-21T05:55:00',
                passengers: [{ cabin_class_marketing_name: 'Economy', baggages: [{ type: 'checked' }] }],
              },
              {
                operating_carrier: { iata_code: 'SQ' },
                operating_carrier_flight_number: '0172',
                origin: { iata_code: 'SIN' },
                destination: { iata_code: 'DAD' },
                departing_at: '2026-12-21T09:10:00',
                arriving_at: '2026-12-21T10:55:00',
              },
            ],
          },
        ],
      },
      {
        id: 'off-sq-mid',
        owner: { iata_code: 'SQ', name: 'Singapore Airlines' },
        total_amount: '1582.39',
        total_currency: 'EUR',
        cabin_class: 'economy',
        slices: [
          {
            duration: 'PT23H40M',
            origin: { iata_code: 'ZRH', name: 'Zurich Airport', city_name: 'Zurich' },
            destination: { iata_code: 'DAD', name: 'Da Nang International Airport', city_name: 'Da Nang' },
            segments: [
              {
                operating_carrier: { iata_code: 'SQ' },
                operating_carrier_flight_number: '0345',
                origin: { iata_code: 'ZRH' },
                destination: { iata_code: 'SIN' },
                departing_at: '2026-12-20T10:15:00',
                arriving_at: '2026-12-21T05:55:00',
                passengers: [{ cabin_class_marketing_name: 'Economy', baggages: [{ type: 'checked' }] }],
              },
              {
                operating_carrier: { iata_code: 'SQ' },
                operating_carrier_flight_number: '0174',
                origin: { iata_code: 'SIN' },
                destination: { iata_code: 'DAD' },
                departing_at: '2026-12-21T14:10:00',
                arriving_at: '2026-12-21T15:55:00',
              },
            ],
          },
        ],
      },
      // Same exact itinerary (SQ-0345 + SQ-0174) at a higher fare -> SHOULD deduplicate to cheaper one
      {
        id: 'off-sq-mid-expensive',
        owner: { iata_code: 'SQ', name: 'Singapore Airlines' },
        total_amount: '1790.00',
        total_currency: 'EUR',
        cabin_class: 'economy',
        slices: [
          {
            duration: 'PT23H40M',
            origin: { iata_code: 'ZRH', name: 'Zurich Airport', city_name: 'Zurich' },
            destination: { iata_code: 'DAD', name: 'Da Nang International Airport', city_name: 'Da Nang' },
            segments: [
              {
                operating_carrier: { iata_code: 'SQ' },
                operating_carrier_flight_number: '0345',
                origin: { iata_code: 'ZRH' },
                destination: { iata_code: 'SIN' },
                departing_at: '2026-12-20T10:15:00',
                arriving_at: '2026-12-21T05:55:00',
                passengers: [{ cabin_class_marketing_name: 'Economy Flex', baggages: [{ type: 'checked' }] }],
              },
              {
                operating_carrier: { iata_code: 'SQ' },
                operating_carrier_flight_number: '0174',
                origin: { iata_code: 'SIN' },
                destination: { iata_code: 'DAD' },
                departing_at: '2026-12-21T14:10:00',
                arriving_at: '2026-12-21T15:55:00',
              },
            ],
          },
        ],
      },
    ];

    const mapped = duffelProvider._mapDuffelOffers(rawOffers, 'ZRH', 'DAD');
    // Final destination arrival time must be DAD arrival (10:55), NOT SIN layover arrival (05:55)!
    expect(mapped[0].arrivalTime).toBe('2026-12-21T10:55:00');
    expect(mapped[1].arrivalTime).toBe('2026-12-21T15:55:00');

    const normalized = mapped.map((f) => normalizerService.normalizeFlight(f));
    const dedup = normalizerService.deduplicateFlights(normalized);

    // Must preserve BOTH distinct connecting routes (SQ-0172 & SQ-0174), while deduping the duplicate expensive SQ-0174
    expect(dedup.length).toBe(2);
  });
});
