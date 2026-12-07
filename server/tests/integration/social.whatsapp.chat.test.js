const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');

describe('Phase 5 TDD RED: WhatsApp-Style Messaging (No Self-DM, Friends & Multi-User Group Chat)', () => {
  const aliceId = 'wa-user-alice-001';
  const bobId = 'wa-user-bob-002';
  const charlieId = 'wa-user-charlie-003';
  const daveId = 'wa-user-dave-004';

  const aliceToken = generateAccessToken({ userId: aliceId, email: 'alice.wa@nomadix.vn' });
  const bobToken = generateAccessToken({ userId: bobId, email: 'bob.wa@nomadix.vn' });
  const charlieToken = generateAccessToken({ userId: charlieId, email: 'charlie.wa@nomadix.vn' });
  const daveToken = generateAccessToken({ userId: daveId, email: 'dave.wa@nomadix.vn' });

  test('RED-CHAT-WA-01: Strictly forbids messaging yourself (400 CANNOT_MESSAGE_SELF)', async () => {
    const selfDmRes = await request(app)
      .post('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        participantIds: [aliceId],
        isGroup: false,
        title: 'Myself',
      });

    expect(selfDmRes.status).toBe(400);
    expect(selfDmRes.body.error.code).toBe('CANNOT_MESSAGE_SELF');
  });

  test('RED-CHAT-WA-02: Group chat requires at least 2 OTHER accepted friends (3 total including creator)', async () => {
    // Establish friendships first (strict Friends-Only messaging rule)
    for (const [targetId, targetTok] of [[bobId, bobToken], [charlieId, charlieToken], [daveId, daveToken]]) {
      await request(app).post('/api/v1/social/friends/request').set('Authorization', `Bearer ${aliceToken}`).send({ targetUserId: targetId });
      await request(app).post('/api/v1/social/friends/accept').set('Authorization', `Bearer ${targetTok}`).send({ requesterUserId: aliceId });
    }

    const invalidGroupRes = await request(app)
      .post('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        participantIds: [bobId],
        isGroup: true,
        title: 'Too Small Group',
      });

    expect(invalidGroupRes.status).toBe(400);
    expect(invalidGroupRes.body.error.code).toBe('INVALID_GROUP_PARTICIPANTS');

    const validGroupRes = await request(app)
      .post('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        participantIds: [bobId, charlieId],
        isGroup: true,
        title: 'Da Nang Squad',
      });

    expect(validGroupRes.status).toBe(201);
    expect(validGroupRes.body.data.isGroup).toBe(true);
    expect(validGroupRes.body.data.participants).toEqual(
      expect.arrayContaining([aliceId, bobId, charlieId])
    );
    expect(validGroupRes.body.data.adminIds).toContain(aliceId);

    const groupId = validGroupRes.body.data.id;

    // Add friend member (WhatsApp-style group management)
    const addRes = await request(app)
      .post(`/api/v1/social/conversations/${groupId}/participants`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ userId: daveId });
    expect(addRes.status).toBe(200);
    expect(addRes.body.data.participants).toContain(daveId);

    // Leave group
    const leaveRes = await request(app)
      .delete(`/api/v1/social/conversations/${groupId}/participants/me`)
      .set('Authorization', `Bearer ${charlieToken}`);
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.body.data.participants).not.toContain(charlieId);
  });

  test('RED-CHAT-WA-03: Directory excludes current user by ID & email and attaches friendshipStatus, plus /friends/requests endpoint works', async () => {
    const eveId = 'wa-user-eve-005';
    const eveToken = generateAccessToken({ userId: eveId, email: 'eve.wa@nomadix.vn' });

    // Send friend request from Alice -> Eve
    const reqRes = await request(app)
      .post('/api/v1/social/friends/request')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ targetUserId: eveId });
    expect(reqRes.status).toBe(201);

    // Eve checks incoming friend requests
    const incomingRes = await request(app)
      .get('/api/v1/social/friends/requests')
      .set('Authorization', `Bearer ${eveToken}`);
    expect(incomingRes.status).toBe(200);
    expect(incomingRes.body.data.incoming.some((r) => r.requesterId === aliceId)).toBe(true);

    // Directory for abc@gmail.com must NEVER include abc@gmail.com
    const demoToken = generateAccessToken({
      userId: 'b1ffcd88-9c0b-4ef8-bb6d-6bb9bd380b22',
      email: 'abc@gmail.com',
    });
    const dirRes = await request(app)
      .get('/api/v1/social/users')
      .set('Authorization', `Bearer ${demoToken}`);
    expect(dirRes.status).toBe(200);
    expect(dirRes.body.data.some((u) => u.email === 'abc@gmail.com')).toBe(false);
    expect(dirRes.body.data.every((u) => typeof u.friendshipStatus === 'string')).toBe(true);
  });
});
