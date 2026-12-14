const normalizerService = require('../../../src/services/normalizer.service');
const mockProvider = require('../../../src/providers/mock.provider');

describe('TD-133 RED: 100% English Flight Baggage & Transfer Normalization', () => {
  it('RED-TD133-BE-01: normalizerService & mockProvider output zero Vietnamese baggage/transfer strings', async () => {
    const normalizedDefault = normalizerService.normalizeFlight({
      id: 'flt-en-1',
      airlineCode: 'VJ',
      airlineName: 'VietJet Air',
      flightNumber: 'VJ-0505',
      origin: 'HAN',
      destination: 'DAD',
      departureTime: '2027-03-10T20:50:00Z',
      arrivalTime: '2027-03-10T22:10:00Z',
      durationMinutes: 80,
      stops: 1,
      price: { amount: 1193940, currency: 'VND' },
    });

    expect(normalizedDefault.baggageSummary).toMatch(/checked bag/i);
    expect(normalizedDefault.baggageSummary).not.toMatch(/kiện|ký gửi|xách tay/i);
    expect(normalizedDefault.baggageTransfer).toMatch(/Automatic baggage transfer/i);
    expect(normalizedDefault.baggageTransfer).not.toMatch(/hành lý|tự động|thủ công/i);

    // Translates legacy cached Vietnamese strings cleanly to English
    const normalizedLegacy = normalizerService.normalizeFlight({
      id: 'flt-legacy-vi',
      airlineCode: 'VJ',
      airlineName: 'VietJet Air',
      flightNumber: 'VJ-0505',
      origin: 'HAN',
      destination: 'DAD',
      stops: 1,
      baggageSummary: '1 kiện ký gửi (20kg) • 1 kiện xách tay (7kg)',
      baggageTransfer: 'Tự chuyển hành lý (Thủ công)',
      price: { amount: 1193940, currency: 'VND' },
    });
    expect(normalizedLegacy.baggageSummary).toBe('1 checked bag (20kg) • 1 carry-on (7kg)');
    expect(normalizedLegacy.baggageTransfer).toBe('Self-transfer baggage (Manual)');

    const mockFlights = await mockProvider.searchFlights({
      origin: 'HAN',
      destination: 'DAD',
      departureDate: '2027-03-10',
    });
    for (const f of mockFlights) {
      expect(f.baggageSummary || '').not.toMatch(/kiện|ký gửi|xách tay/i);
      expect(f.baggageTransfer || '').not.toMatch(/hành lý|tự động|thủ công/i);
    }
  });
});
