/**
 * Unit Test: Nuitée Connect (LiteAPI) Hotel Provider (RED Phase)
 * 
 * Verifies integration with Nuitée Connect / LiteAPI (https://api.liteapi.travel/v3.0):
 * - API Key verification (X-API-Key header)
 * - Hotel search & rate resolution in VND
 * - Comprehensive review capture (user reviews, pros/cons, rating scores)
 * - AI Sentiment analysis categories
 * - Hotel details (HD images, policies, check-in/out times)
 * - BookingService integration prioritizing Nuitée as primary provider
 */

const nuiteeProvider = require('../../../src/providers/nuitee.provider');
const bookingService = require('../../../src/services/booking.service');
const cacheService = require('../../../src/services/cache.service');

describe('Unit Test: Nuitée Connect Hotel Provider (RED Phase)', () => {
  const originalFetch = global.fetch;
  const originalNuiteeKey = process.env.NUITEE_API_KEY;

  beforeEach(() => {
    process.env.NUITEE_API_KEY = 'sand_test_key_nuitee_12345';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.NUITEE_API_KEY = originalNuiteeKey;
    jest.clearAllMocks();
  });

  describe('RED-NUITEE-01: API Key Validation', () => {
    test('should throw error if NUITEE_API_KEY is not configured', async () => {
      delete process.env.NUITEE_API_KEY;
      await expect(
        nuiteeProvider.searchHotels({
          city: 'Da Nang',
          checkIn: '2026-12-01',
          checkOut: '2026-12-04',
        })
      ).rejects.toThrow(/NUITEE_API_KEY is not configured/i);
    });
  });

  describe('RED-NUITEE-02: Hotel Search & Unified Schema Normalization with Rates', () => {
    test('should fetch hotel list and live rates, normalizing to UnifiedHotel schema with VND prices', async () => {
      const mockHotelsData = {
        data: [
          {
            id: 'lpe00f4',
            name: 'Meliá Vinpearl Danang Riverfront',
            hotelDescription: '<p>Spectacular Riverfront Views</p>',
            currency: 'VND',
            country: 'vn',
            city: 'Da Nang',
            latitude: 16.071164,
            longitude: 108.229441,
            address: '341 Tran Hung Dao Street',
            main_photo: 'https://static.cupid.travel/hotels/409230190.jpg',
            thumbnail: 'https://static.cupid.travel/hotels/thumbnail/409230190.jpg',
            stars: 5,
            rating: 9.8,
            reviewCount: 1895,
            facilityIds: [1, 2, 3],
          },
        ],
      };

      const mockRatesData = {
        data: [
          {
            hotelId: 'lpe00f4',
            roomTypes: [
              {
                roomTypeId: 'DELUXE_01',
                offerId: 'offer_deluxe_123',
                rates: [
                  {
                    rateId: 'rate_01',
                    name: 'DELUXE RIVER VIEW',
                    boardName: 'Room Only',
                    retailRate: {
                      total: [{ amount: 2971334, currency: 'VND' }],
                      suggestedSellingPrice: [{ amount: 3087216, currency: 'VND' }],
                    },
                  },
                ],
              },
            ],
          },
        ],
      };

      global.fetch = jest.fn((url, options) => {
        const urlStr = String(url);
        expect(options.headers['X-API-Key']).toBe('sand_test_key_nuitee_12345');

        if (urlStr.includes('/data/hotels')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => mockHotelsData,
          });
        }
        if (urlStr.includes('/hotels/rates')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => mockRatesData,
          });
        }
        return Promise.reject(new Error(`Unhandled URL: ${urlStr}`));
      });

      const hotels = await nuiteeProvider.searchHotels({
        city: 'Da Nang',
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
        guests: 2,
        rooms: 1,
      });

      expect(Array.isArray(hotels)).toBe(true);
      expect(hotels.length).toBe(1);

      const hotel = hotels[0];
      expect(hotel.id).toBe('lpe00f4');
      expect(hotel.provider).toBe('NUITEE');
      expect(hotel.name).toBe('Meliá Vinpearl Danang Riverfront');
      expect(hotel.city).toBe('Da Nang');
      expect(hotel.address).toBe('341 Tran Hung Dao Street');
      expect(hotel.starRating).toBe(5);
      expect(hotel.reviewScore).toBe(9.8);
      expect(hotel.reviewCount).toBe(1895);
      expect(hotel.currency).toBe('VND');
      expect(hotel.pricePerNight).toBe(2971334);
      expect(hotel.thumbnailUrl).toBe('https://static.cupid.travel/hotels/thumbnail/409230190.jpg');
      expect(hotel.heroPhoto).toBe('https://static.cupid.travel/hotels/409230190.jpg');
      expect(hotel.coordinates).toEqual({ lat: 16.071164, lng: 108.229441 });
      expect(hotel.availableRooms).toBeDefined();
      expect(hotel.availableRooms.length).toBeGreaterThan(0);
      expect(hotel.availableRooms[0].roomName).toBe('DELUXE RIVER VIEW');
    });
  });

  describe('RED-NUITEE-03: Reviews & AI Sentiment Analysis Capture', () => {
    test('should fetch individual reviews and AI sentiment categories via /data/reviews', async () => {
      const mockReviewsResponse = {
        data: [
          {
            averageScore: 10,
            country: 'vn',
            type: 'family with young children',
            name: 'Nguyễn Văn Đức',
            date: '2026-10-15 10:00:00',
            headline: 'Kỳ nghỉ tuyệt vời',
            pros: 'View ngắm sông Hàn tuyệt đẹp, nhân viên chu đáo',
            cons: 'Thang máy hơi đông vào giờ cao điểm',
            source: 'Tripadvisor',
          },
          {
            averageScore: 9,
            country: 'kr',
            type: 'couple',
            name: 'Kim Min-jun',
            date: '2026-10-12 14:30:00',
            headline: 'Best hotel in Da Nang',
            pros: 'Swimming pool and rooftop bar are world-class',
            cons: 'None',
            source: 'Nuitee',
          },
        ],
        sentimentAnalysis: {
          categories: [
            {
              name: 'Cleanliness',
              rating: 9.6,
              description: 'Phòng ốc sạch sẽ, được dọn dẹp hàng ngày tiêu chuẩn 5 sao.',
            },
            {
              name: 'Location',
              rating: 9.8,
              description: 'Vị trí đắc địa ven sông Hàn, ngắm trọn cầu Rồng và cầu quay.',
            },
            {
              name: 'Service',
              rating: 9.4,
              description: 'Nhân viên thân thiện, hỗ trợ nhiệt tình 24/7.',
            },
          ],
          pros: ['View sông Hàn xuất sắc', 'Hồ bơi vô cực đẹp', 'Buffet sáng đa dạng'],
          cons: ['Giờ check-in đông khách'],
        },
      };

      global.fetch = jest.fn((url, options) => {
        expect(String(url)).toContain('/data/reviews');
        expect(options.headers['X-API-Key']).toBe('sand_test_key_nuitee_12345');
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => mockReviewsResponse,
        });
      });

      const reviewsResult = await nuiteeProvider.getHotelReviews('lpe00f4', { getSentiment: true });

      expect(reviewsResult).toBeDefined();
      expect(Array.isArray(reviewsResult.reviews)).toBe(true);
      expect(reviewsResult.reviews.length).toBe(2);
      expect(reviewsResult.reviews[0].author).toBe('Nguyễn Văn Đức');
      expect(reviewsResult.reviews[0].headline).toBe('Kỳ nghỉ tuyệt vời');
      expect(reviewsResult.reviews[0].pros).toContain('View ngắm sông Hàn');
      expect(reviewsResult.reviews[0].score).toBe(10);

      // AI Sentiment Analysis check
      expect(reviewsResult.sentiment).toBeDefined();
      expect(reviewsResult.sentiment.categories.length).toBe(3);
      expect(reviewsResult.sentiment.categories[0].name).toBe('Cleanliness');
      expect(reviewsResult.sentiment.pros).toContain('View sông Hàn xuất sắc');
      expect(reviewsResult.sentiment.cons).toContain('Giờ check-in đông khách');
    });
  });

  describe('RED-NUITEE-04: Full Hotel Metadata & HD Media Gallery', () => {
    test('should fetch detailed hotel metadata including HD image gallery and checkin/checkout policies', async () => {
      const mockHotelDetail = {
        data: {
          id: 'lpe00f4',
          name: 'Meliá Vinpearl Danang Riverfront',
          hotelDescription: '<p>Chi tiết đầy đủ về khách sạn...</p>',
          hotelImportantInformation: 'Yêu cầu xuất trình CCCD/Hộ chiếu khi check-in.',
          checkinCheckoutTimes: {
            checkin_start: '02:00 PM',
            checkout: '12:00 PM',
            special_instructions: 'Lễ tân phục vụ 24/7.',
          },
          hotelImages: [
            {
              url: 'https://static.cupid.travel/hotels/409230190.jpg',
              urlHd: 'https://static.cupid.travel/hotels/hd/409230190.jpg',
              defaultImage: true,
            },
            {
              url: 'https://static.cupid.travel/hotels/409230893.jpg',
              urlHd: 'https://static.cupid.travel/hotels/hd/409230893.jpg',
              defaultImage: false,
            },
          ],
        },
      };

      global.fetch = jest.fn((url, options) => {
        expect(String(url)).toContain('/data/hotel?hotelId=lpe00f4');
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => mockHotelDetail,
        });
      });

      const details = await nuiteeProvider.getHotelDetails('lpe00f4');
      expect(details.id).toBe('lpe00f4');
      expect(details.description).toContain('Chi tiết đầy đủ');
      expect(details.policies.checkinStart).toBe('02:00 PM');
      expect(details.policies.checkout).toBe('12:00 PM');
      expect(details.policies.importantInfo).toContain('Yêu cầu xuất trình CCCD');
      expect(details.images.length).toBe(2);
      expect(details.images[0].urlHd).toBe('https://static.cupid.travel/hotels/hd/409230190.jpg');
    });
  });

  describe('RED-NUITEE-05: BookingService Orchestration & Prioritization', () => {
    test('should prioritize Nuitée Connect as primary live hotel provider returning dataSource NUITEE_LIVE', async () => {
      jest.spyOn(cacheService, 'get').mockResolvedValue(null);
      jest.spyOn(cacheService, 'set').mockResolvedValue(true);

      jest.spyOn(nuiteeProvider, 'searchHotels').mockResolvedValue([
        {
          id: 'lpe00f4',
          provider: 'NUITEE',
          name: 'Meliá Vinpearl Danang Riverfront',
          city: 'Da Nang',
          address: '341 Tran Hung Dao',
          starRating: 5,
          reviewScore: 9.8,
          pricePerNight: 2970000,
          currency: 'VND',
          thumbnailUrl: 'https://static.cupid.travel/hotels/thumbnail/409230190.jpg',
        },
      ]);

      const result = await bookingService.searchHotels({
        city: 'Da Nang',
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
        guests: 2,
        rooms: 1,
      });

      expect(result.meta.dataSource).toBe('NUITEE_LIVE');
      expect(result.hotels.length).toBe(1);
      expect(result.hotels[0].provider).toBe('NUITEE');
      expect(result.hotels[0].pricePerNight).toBe(2970000);
      expect(result.hotels[0].totalPrice).toBe(2970000 * 3); // 3 nights
    });
  });
});
