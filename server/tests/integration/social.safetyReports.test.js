const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');
const userRepository = require('../../src/repositories/user.repository');
const { hashPassword } = require('../../src/utils/password.util');

describe('TD-93 TDD RED: Trust & Safety Reporting (Post/User/Conversation) & Tiered Ban Enforcement (SOCIAL_BAN vs ACCOUNT_BAN)', () => {
  let reporterId = 'user-safe-rep-931';
  let offenderId = 'user-safe-off-932';
  let severeOffenderId = 'user-safe-sev-933';
  const adminId = 'user-safe-admin-930';

  let reporterToken;
  let offenderToken;
  let severeToken;
  const adminToken = generateAccessToken({ userId: adminId, email: 'admin@nomadix.app', role: 'ADMIN' });

  let offenderPostId = null;
  let reportPostId = null;
  let reportUserId = null;
  let reportConvId = null;

  beforeAll(async () => {
    const pwHash = await hashPassword('SafePass123!');
    const r = await userRepository.create({
      fullName: 'Safe Reporter',
      email: 'safe.reporter@nomadix.app',
      passwordHash: pwHash,
    }).catch(() => null);
    const o = await userRepository.create({
      fullName: 'Spam Offender',
      email: 'spam.offender@nomadix.app',
      passwordHash: pwHash,
    }).catch(() => null);
    const s = await userRepository.create({
      fullName: 'Severe Threat User',
      email: 'severe.threat@nomadix.app',
      passwordHash: pwHash,
    }).catch(() => null);

    if (r?.id) reporterId = r.id;
    if (o?.id) offenderId = o.id;
    if (s?.id) severeOffenderId = s.id;

    reporterToken = generateAccessToken({ userId: reporterId, email: 'safe.reporter@nomadix.app' });
    offenderToken = generateAccessToken({ userId: offenderId, email: 'spam.offender@nomadix.app' });
    severeToken = generateAccessToken({ userId: severeOffenderId, email: 'severe.threat@nomadix.app' });

    // Offender publishes a post so reporter can report it
    const postRes = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${offenderToken}`)
      .send({
        caption: 'Suspicious questionable travel deal in Da Nang',
        category: 'Sights',
        privacy: 'PUBLIC',
        city: 'Da Nang',
        placeName: 'Dragon Bridge',
      });
    offenderPostId = postRes.body.data.id;
  });

  test('RED-SAFE-BE-01: Users can report POST, USER, and CONVERSATION with THREATS / SENSITIVE_CONTENT / HARASSMENT reasons & details, and list reports in review queue', async () => {
    // 1. Report POST
    const r1 = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        targetType: 'POST',
        targetId: offenderPostId,
        targetUserId: offenderId,
        reason: 'SENSITIVE_CONTENT',
        details: 'Contains inappropriate graphic imagery.',
      });
    expect(r1.status).toBe(201);
    expect(r1.body.data.status).toBe('PENDING_REVIEW');
    reportPostId = r1.body.data.id;

    // 2. Report USER
    const r2 = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        targetType: 'USER',
        targetId: offenderId,
        targetUserId: offenderId,
        reason: 'HARASSMENT',
        details: 'Repeated unsolicited harassment.',
      });
    expect(r2.status).toBe(201);
    reportUserId = r2.body.data.id;

    // 3. Report CONVERSATION with THREATS
    const r3 = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        targetType: 'CONVERSATION',
        targetId: 'conv-threat-931',
        targetUserId: severeOffenderId,
        reason: 'THREATS',
        details: 'Threatening language inside direct chat.',
      });
    expect(r3.status).toBe(201);
    reportConvId = r3.body.data.id;

    // 4. Cannot self-report
    const selfRep = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        targetType: 'USER',
        targetId: reporterId,
        reason: 'OTHER',
      });
    expect(selfRep.status).toBe(400);
    expect(selfRep.body.error.code).toBe('CANNOT_REPORT_SELF');

    // 5. Admin lists social safety reports queue
    const listRes = await request(app)
      .get('/api/v1/social/reports')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    const items = listRes.body.data.items;
    expect(items.some((i) => i.id === reportPostId)).toBe(true);
    expect(items.some((i) => i.id === reportUserId)).toBe(true);
    expect(items.some((i) => i.id === reportConvId)).toBe(true);
  });

  test('RED-SAFE-BE-02: Report with alsoBlockUserId triggers immediate two-way block; Admin REMOVE_CONTENT removes offending post', async () => {
    const repWithBlock = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        targetType: 'POST',
        targetId: offenderPostId,
        targetUserId: offenderId,
        reason: 'HARASSMENT',
        details: 'Block and report immediately',
        alsoBlockUserId: offenderId,
      });
    expect(repWithBlock.status).toBe(201);
    expect(repWithBlock.body.data.blockedUser).toBe(true);

    // Reporter's feed immediately hides offender's posts due to two-way block
    const feedRes = await request(app)
      .get('/api/v1/social/feed?limit=50')
      .set('Authorization', `Bearer ${reporterToken}`);
    expect(feedRes.body.data.items.some((p) => p.authorId === offenderId)).toBe(false);

    // Admin resolves report with REMOVE_CONTENT -> post is removed from feed for everyone
    const removeRes = await request(app)
      .patch(`/api/v1/social/reports/${reportPostId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'REMOVE_CONTENT', resolutionNote: 'Confirmed inappropriate content' });
    expect(removeRes.status).toBe(200);
    expect(removeRes.body.data.status).toBe('ACTION_TAKEN');
    expect(removeRes.body.data.action).toBe('REMOVE_CONTENT');
  });

  test('RED-SAFE-BE-03: Tiered Enforcement — SOCIAL_BAN blocks posting/messaging (403 SOCIAL_BANNED) while preserving Trips/Bookings/Login; ACCOUNT_BAN suspends full login (403 ACCOUNT_SUSPENDED)', async () => {
    // 1. Admin applies SOCIAL_BAN on Spam Offender via report
    const socialBanRes = await request(app)
      .patch(`/api/v1/social/reports/${reportUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'SOCIAL_BAN', resolutionNote: 'Repeated harassment in social feed' });
    expect(socialBanRes.status).toBe(200);
    expect(socialBanRes.body.data.action).toBe('SOCIAL_BAN');

    // Spam Offender CANNOT post or send friend requests (403 SOCIAL_BANNED)
    const blockedPost = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${offenderToken}`)
      .send({ caption: 'Trying to post while social banned', city: 'Da Nang', placeName: 'Beach' });
    expect(blockedPost.status).toBe(403);
    expect(blockedPost.body.error.code).toBe('SOCIAL_BANNED');

    const blockedFriendReq = await request(app)
      .post('/api/v1/social/friends/request')
      .set('Authorization', `Bearer ${offenderToken}`)
      .send({ targetUserId: reporterId });
    expect(blockedFriendReq.status).toBe(403);
    expect(blockedFriendReq.body.error.code).toBe('SOCIAL_BANNED');

    // CRITICAL: Spam Offender CAN STILL log in and access their Travel Plans / Bookings!
    const loginStillWorks = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'spam.offender@nomadix.app', password: 'SafePass123!' });
    expect(loginStillWorks.status).toBe(200);

    const tripsStillWork = await request(app)
      .get('/api/v1/itineraries')
      .set('Authorization', `Bearer ${offenderToken}`);
    expect(tripsStillWork.status).toBe(200);

    // 2. Admin applies ACCOUNT_BAN on Severe Threat User via THREATS conversation report
    const accBanRes = await request(app)
      .patch(`/api/v1/social/reports/${reportConvId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'ACCOUNT_BAN', resolutionNote: 'Confirmed violent threats in chat' });
    expect(accBanRes.status).toBe(200);
    expect(accBanRes.body.data.action).toBe('ACCOUNT_BAN');

    // Severe Threat User is completely blocked from logging in (403 ACCOUNT_SUSPENDED)
    const blockedLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'severe.threat@nomadix.app', password: 'SafePass123!' });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});
