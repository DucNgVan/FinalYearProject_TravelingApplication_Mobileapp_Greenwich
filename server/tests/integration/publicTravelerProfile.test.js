const request = require('supertest');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const itineraryService = require('../../src/services/itinerary.service');
const gamificationService = require('../../src/services/gamification.service');
const tokenService = require('../../src/services/token.service');

describe('TDD RED (TD-119): Public Traveler Profile API (Rich Stats & Badges, Zero Email/Phone PII)', () => {
  let traveler;
  let viewerToken;

  beforeAll(async () => {
    const suffix = Date.now();
    traveler = await userRepository.create({
      email: `secret-email-${suffix}@nomadix.vn`,
      passwordHash: 'hash-traveler',
      fullName: 'Nguyen Van Duc',
      phoneNumber: '+84901234567',
    });

    const viewer = await userRepository.create({
      email: `viewer-profile-${suffix}@nomadix.vn`,
      passwordHash: 'hash-viewer',
      fullName: 'Viewer Account',
    });
    viewerToken = tokenService.generateAccessToken({
      userId: viewer.id,
      email: viewer.email,
      role: 'traveler',
    });

    // Give traveler real trips, XP (Lv.2 >= 300 XP), and a verified city badge
    await itineraryService.createItinerary(traveler.id, {
      title: 'Da Nang Beach Trip',
      destinationCity: 'Da Nang',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      visibility: 'PRIVATE',
    });
    await gamificationService.awardSocialXp(traveler.id, 'PLAN_SHARED'); // +150
    await gamificationService.awardSocialXp(traveler.id, 'PLAN_SHARED'); // +150 => 300 XP (Lv.2)
    await gamificationService.evaluateCityBadgeForTrip({
      userId: traveler.id,
      city: 'Da Nang',
      hasPhoto: true,
    });
  });

  test('RED-TD119-BE-01: GET /api/v1/gamification/users/:userId/public-profile returns full stats, levelFrame & badges while strictly excluding email and phone', async () => {
    const res = await request(app)
      .get(`/api/v1/gamification/users/${traveler.id}/public-profile`)
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const profile = res.body.data;
    expect(profile.id).toBe(traveler.id);
    expect(profile.displayName).toBe('Nguyen Van Duc');
    expect(profile.level).toBeGreaterThanOrEqual(2);
    expect(profile.xp).toBeGreaterThanOrEqual(300);
    expect(profile.levelFrame).toEqual(
      expect.objectContaining({
        level: expect.any(Number),
        label: expect.any(String),
      })
    );
    expect(profile.tripsCount).toBeGreaterThanOrEqual(1);
    expect(typeof profile.checkinsCount).toBe('number');
    expect(profile.badgesCount).toBeGreaterThanOrEqual(2);
    expect(Array.isArray(profile.earnedBadges)).toBe(true);
    expect(profile.earnedBadges.some((b) => /Da Nang Explorer/i.test(b.name))).toBe(true);

    // STRICT PRIVACY: email and phone MUST NEVER appear anywhere in response
    expect(profile.email).toBeUndefined();
    expect(profile.phone).toBeUndefined();
    expect(profile.phoneNumber).toBeUndefined();
    const rawJson = JSON.stringify(res.body);
    expect(rawJson).not.toContain(traveler.email);
    expect(rawJson).not.toContain('84901234567');
  });
});
