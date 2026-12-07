const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');
const userRepository = require('../../src/repositories/user.repository');

describe('TD-92 TDD RED: Strict Friends-Only Messaging & Complete Friendship Lifecycle API', () => {
  let userAId = 'user-frchat-a-921';
  let userBId = 'user-frchat-b-922';
  let userCId = 'user-frchat-c-923';

  let tokenA = generateAccessToken({ userId: userAId, email: 'an.nguyen@nomadix.app' });
  let tokenB = generateAccessToken({ userId: userBId, email: 'binh.tran@nomadix.app' });
  let tokenC = generateAccessToken({ userId: userCId, email: 'chi.le@nomadix.app' });

  beforeAll(async () => {
    // Seed real user records in repository so friend requests & conversations enrich names
    const uA = await userRepository.create({
      fullName: 'An Nguyen',
      email: 'an.nguyen@nomadix.app',
      passwordHash: 'hashed-test-pw',
    }).catch(() => null);
    const uB = await userRepository.create({
      fullName: 'Binh Tran',
      email: 'binh.tran@nomadix.app',
      passwordHash: 'hashed-test-pw',
    }).catch(() => null);
    const uC = await userRepository.create({
      fullName: 'Chi Le',
      email: 'chi.le@nomadix.app',
      passwordHash: 'hashed-test-pw',
    }).catch(() => null);
    if (uA?.id) {
      userAId = uA.id;
      tokenA = generateAccessToken({ userId: userAId, email: uA.email });
    }
    if (uB?.id) {
      userBId = uB.id;
      tokenB = generateAccessToken({ userId: userBId, email: uB.email });
    }
    if (uC?.id) {
      userCId = uC.id;
      tokenC = generateAccessToken({ userId: userCId, email: uC.email });
    }
  });

  test('RED-FRIEND-CHAT-01: Non-friends cannot start 1-1 or group conversations (403 FRIENDSHIP_REQUIRED)', async () => {
    // 1-1 chat between non-friends A & B must be blocked with 403 FRIENDSHIP_REQUIRED
    const directRes = await request(app)
      .post('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ participantIds: [userBId], isGroup: false });

    expect(directRes.status).toBe(403);
    expect(directRes.body.error.code).toBe('FRIENDSHIP_REQUIRED');

    // Group chat containing non-friends B & C must also be blocked with 403 FRIENDSHIP_REQUIRED
    const groupRes = await request(app)
      .post('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ participantIds: [userBId, userCId], isGroup: true, title: 'Da Nang Crew' });

    expect(groupRes.status).toBe(403);
    expect(groupRes.body.error.code).toBe('FRIENDSHIP_REQUIRED');
  });

  test('RED-FRIEND-CHAT-02: Full friendship flow (Request -> Enriched Incoming -> Decline -> Re-request -> Accept -> Saved Conversation -> Unfriend blocks new messages)', async () => {
    // 1. A sends friend request to B
    const req1 = await request(app)
      .post('/api/v1/social/friends/request')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ targetUserId: userBId });
    expect(req1.status).toBe(201);

    // 2. B inspects incoming requests -> enriched with real requesterName & requesterEmail
    const incomingRes = await request(app)
      .get('/api/v1/social/friends/requests')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(incomingRes.status).toBe(200);
    const reqFromA = incomingRes.body.data.incoming.find((r) => r.requesterId === userAId);
    expect(reqFromA).toBeTruthy();
    expect(reqFromA.requesterName).toBe('An Nguyen');
    expect(reqFromA.requesterEmail).toBe('an.nguyen@nomadix.app');

    // 3. B declines the request -> still cannot chat
    const declineRes = await request(app)
      .post('/api/v1/social/friends/decline')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ requesterUserId: userAId });
    expect(declineRes.status).toBe(200);
    expect(declineRes.body.data.declined).toBe(true);

    const blockedAfterDecline = await request(app)
      .post('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ participantIds: [userBId], isGroup: false });
    expect(blockedAfterDecline.status).toBe(403);

    // 4. A sends request again & B accepts
    await request(app)
      .post('/api/v1/social/friends/request')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ targetUserId: userBId });

    const acceptRes = await request(app)
      .post('/api/v1/social/friends/accept')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ requesterUserId: userAId });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.status).toBe('ACCEPTED');

    // 5. Now A and B can create a saved 1-1 conversation and exchange messages
    const convRes = await request(app)
      .post('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ participantIds: [userBId], isGroup: false });
    expect(convRes.status).toBe(201);
    const convId = convRes.body.data.id;

    const sendRes = await request(app)
      .post(`/api/v1/social/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ type: 'TEXT', content: 'Hey Binh, ready for our Da Nang trip?' });
    expect(sendRes.status).toBe(201);

    // 6. Saved conversation list returns enriched friend name & last message
    const listRes = await request(app)
      .get('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listRes.status).toBe(200);
    const savedConv = listRes.body.data.find((c) => c.id === convId);
    expect(savedConv).toBeTruthy();
    expect(savedConv.title).toBe('Binh Tran');
    expect(savedConv.messages.length).toBeGreaterThanOrEqual(1);

    // 7. After unfriending, sending a new message in that 1-1 conversation is blocked (403 FRIENDSHIP_REQUIRED)
    const unfriendRes = await request(app)
      .delete(`/api/v1/social/friends/${userBId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(unfriendRes.status).toBe(200);

    const blockedMsgRes = await request(app)
      .post(`/api/v1/social/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ type: 'TEXT', content: 'Message after unfriend should fail' });
    expect(blockedMsgRes.status).toBe(403);
    expect(blockedMsgRes.body.error.code).toBe('FRIENDSHIP_REQUIRED');
  });
});
