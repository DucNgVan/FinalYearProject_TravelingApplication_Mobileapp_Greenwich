const duffelProvider = require('../../../src/providers/duffel.provider');

describe('TDD RED (TD-159): DuffelProvider Post-Booking & Conditions Snapshot', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('RED-PB-PROV-01: _mapDuffelOffers preserves exact conditions (including null) and raw provider currency/amount', async () => {
    const mockOfferResponse = {
      data: {
        offers: [
          {
            id: 'off_pb_001',
            owner: { iata_code: 'ZZ', name: 'Duffel Airways' },
            total_amount: '120.50',
            total_currency: 'USD',
            cabin_class: 'economy',
            conditions: {
              refund_before_departure: {
                allowed: true,
                penalty_amount: '20.00',
                penalty_currency: 'USD',
              },
              change_before_departure: null,
            },
            slices: [
              {
                id: 'sli_001',
                origin: { iata_code: 'SGN', name: 'Tan Son Nhat', city_name: 'Ho Chi Minh City' },
                destination: { iata_code: 'HAN', name: 'Noi Bai', city_name: 'Hanoi' },
                duration: 'PT2H10M',
                segments: [
                  {
                    operating_carrier: { iata_code: 'ZZ' },
                    operating_carrier_flight_number: '101',
                    departing_at: '2027-01-15T08:00:00Z',
                    arriving_at: '2027-01-15T10:10:00Z',
                  },
                ],
              },
            ],
            passengers: [{ id: 'pas_001', type: 'adult' }],
          },
          {
            id: 'off_pb_002',
            owner: { iata_code: 'VJ', name: 'Vietjet Air' },
            total_amount: '80.00',
            total_currency: 'USD',
            cabin_class: 'economy',
            conditions: {
              refund_before_departure: null,
              change_before_departure: null,
            },
            slices: [
              {
                id: 'sli_002',
                duration: 'PT2H00M',
                segments: [
                  {
                    operating_carrier: { iata_code: 'VJ' },
                    operating_carrier_flight_number: '120',
                    departing_at: '2027-01-15T11:00:00Z',
                    arriving_at: '2027-01-15T13:00:00Z',
                  },
                ],
              },
            ],
          },
        ],
      },
    };

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(mockOfferResponse),
    });

    const DuffelProviderClass = duffelProvider.constructor;
    const provider = new DuffelProviderClass('duffel_test_token_red');
    const flights = await provider.searchFlights({
      origin: 'SGN',
      destination: 'HAN',
      departureDate: '2027-01-15',
    });

    expect(flights[0].providerPrice).toEqual({
      amount: 120.5,
      currency: 'USD',
    });
    expect(flights[0].conditions).toEqual({
      refund_before_departure: {
        allowed: true,
        penalty_amount: '20.00',
        penalty_currency: 'USD',
      },
      change_before_departure: null,
    });
    expect(flights[0].sliceIds).toEqual(['sli_001']);
    expect(flights[0].passengerIds).toEqual(['pas_001']);

    // Null conditions MUST remain null (never fabricated as allowed/free)
    expect(flights[1].conditions).toEqual({
      refund_before_departure: null,
      change_before_departure: null,
    });
  });

  test('RED-PB-PROV-02: createOrder, getOrder, createOrderCancellation, confirmOrderCancellation call Duffel v2 endpoints properly', async () => {
    const DuffelProviderClass = duffelProvider.constructor;
    const provider = new DuffelProviderClass('duffel_test_token_red');

    expect(typeof provider.createOrder).toBe('function');
    expect(typeof provider.getOrder).toBe('function');
    expect(typeof provider.createOrderCancellation).toBe('function');
    expect(typeof provider.confirmOrderCancellation).toBe('function');

    global.fetch = jest
      .fn()
      // 1. POST /air/orders
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          data: {
            id: 'ord_0001',
            booking_reference: 'ZZPNR1',
            available_actions: ['cancel', 'change'],
            conditions: {
              refund_before_departure: { allowed: true, penalty_amount: '15.00', penalty_currency: 'USD' },
              change_before_departure: { allowed: true, penalty_amount: '25.00', penalty_currency: 'USD' },
            },
            slices: [{ id: 'sli_ord_1' }],
            total_amount: '120.50',
            total_currency: 'USD',
            airline_initiated_changes: [],
          },
        }),
      })
      // 2. GET /air/orders/ord_0001
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          data: {
            id: 'ord_0001',
            available_actions: ['cancel'],
            conditions: { refund_before_departure: null, change_before_departure: null },
            airline_initiated_changes: [],
          },
        }),
      })
      // 3. POST /air/order_cancellations
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          data: {
            id: 'ore_0001',
            order_id: 'ord_0001',
            refund_amount: '105.50',
            refund_currency: 'USD',
            refund_to: 'balance',
            expires_at: '2027-01-15T08:15:00Z',
          },
        }),
      })
      // 4. POST /air/order_cancellations/ore_0001/actions/confirm
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          data: {
            id: 'ore_0001',
            order_id: 'ord_0001',
            confirmed_at: '2027-01-15T08:02:00Z',
            refund_amount: '105.50',
            refund_currency: 'USD',
            refund_to: 'balance',
          },
        }),
      });

    const created = await provider.createOrder({
      offerId: 'off_pb_001',
      amount: '120.50',
      currency: 'USD',
      passengers: [
        {
          id: 'pas_001',
          given_name: 'Duc',
          family_name: 'Nguyen',
          born_on: '1999-05-10',
          gender: 'm',
          title: 'mr',
          email: 'duc@nomadix.app',
          phone_number: '+84901234567',
        },
      ],
    });
    expect(created.id).toBe('ord_0001');
    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      'https://api.duffel.com/air/orders',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer duffel_test_token_red',
          'Duffel-Version': 'v2',
        }),
      })
    );

    const synced = await provider.getOrder('ord_0001');
    expect(synced.available_actions).toEqual(['cancel']);

    const quote = await provider.createOrderCancellation('ord_0001');
    expect(quote.id).toBe('ore_0001');
    expect(quote.refund_to).toBe('balance');

    const confirmed = await provider.confirmOrderCancellation('ore_0001', 'idem-key-123');
    expect(confirmed.confirmed_at).toBe('2027-01-15T08:02:00Z');
  });
});
