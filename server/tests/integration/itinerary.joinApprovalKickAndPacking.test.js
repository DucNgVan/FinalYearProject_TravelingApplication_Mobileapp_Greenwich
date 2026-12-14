const request = require('supertest');
const app = require('../../src/app');
const userRepository = require('../../src/repositories/user.repository');
const { generateAccessToken } = require('../../src/services/token.service');

describe('TD-138 Backend RED: Join Approval Queue, Owner Kick Editor, Multi-Assignee Packing & Public Share Link', () => {
  let ownerUser;
  let requesterUser;
  let editorUser;
  let ownerToken;
  let requesterToken;
  let editorToken;
  let tripId;
  let inviteCode;

  beforeAll(async () => {
    const s = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    ownerUser = await userRepository.create({
      email: `owner-138-${s}@nomadix.vn`,
      passwordHash: 'hash',
      fullName: 'Duc Owner',
    });
    requesterUser = await userRepository.create({
      email: `req-138-${s}@nomadix.vn`,
      passwordHash: 'hash',
      fullName: 'Linh Requester',
    });
    editorUser = await userRepository.create({
      email: `ed-138-${s}@nomadix.vn`,
      passwordHash: 'hash',
      fullName: 'Bao Editor',
    });

    ownerToken = generateAccessToken({ userId: ownerUser.id, email: ownerUser.email, role: 'traveler' });
    requesterToken = generateAccessToken({ userId: requesterUser.id, email: requesterUser.email, role: 'traveler' });
    editorToken = generateAccessToken({ userId: editorUser.id, email: editorUser.email, role: 'traveler' });

    const createRes = await request(app)
      .post('/api/v1/itineraries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Da Nang Approval Trip',
        destinationCity: 'Da Nang',
        startDate: '2027-04-01',
        endDate: '2027-04-03',
        totalDays: 3,
      });
    const created = createRes.body.data?.itinerary || createRes.body.data;
    tripId = created.id || created._id;
    inviteCode = created.inviteCode;
  });

  test('RED-TD138-BE-01: Joining via invite code or share link creates PENDING JOIN_REQUEST; requester cannot self-approve or view private trip until Owner approves', async () => {
    const joinRes = await request(app)
      .post('/api/v1/itineraries/join')
      .set('Authorization', `Bearer ${requesterToken}`)
      .send({ inviteCode });

    expect(joinRes.status).toBe(200);
    expect(joinRes.body.data.pendingApproval).toBe(true);
    const reqEntry = (joinRes.body.data.itinerary?.collaborators || []).find(
      (c) => String(c.userId) === String(requesterUser.id)
    );
    expect(reqEntry).toBeDefined();
    expect(reqEntry.status).toBe('PENDING');
    expect(reqEntry.joinSource).toBe('JOIN_REQUEST');

    // Requester CANNOT view private itinerary details while still awaiting owner approval
    const detailBlocked = await request(app)
      .get(`/api/v1/itineraries/${tripId}`)
      .set('Authorization', `Bearer ${requesterToken}`);
    expect(detailBlocked.status).toBe(403);

    // Requester CANNOT self-approve their own JOIN_REQUEST
    const selfApprove = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/collaborators/${requesterUser.id}/status`)
      .set('Authorization', `Bearer ${requesterToken}`)
      .send({ status: 'ACCEPTED' });
    expect(selfApprove.status).toBe(403);

    // Owner approves -> now ACCEPTED and can view trip details
    const ownerApprove = await request(app)
      .patch(`/api/v1/itineraries/${tripId}/collaborators/${requesterUser.id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'ACCEPTED' });
    expect(ownerApprove.status).toBe(200);
    const approvedEntry = ownerApprove.body.data.collaborators.find(
      (c) => String(c.userId) === String(requesterUser.id)
    );
    expect(approvedEntry.status).toBe('ACCEPTED');

    const detailAllowed = await request(app)
      .get(`/api/v1/itineraries/${tripId}`)
      .set('Authorization', `Bearer ${requesterToken}`);
    expect(detailAllowed.status).toBe(200);
  });

  test('RED-TD138-BE-02: Owner can kick an accepted EDITOR collaborator cleanly', async () => {
    // Invite and accept editorUser
    await request(app)
      .post(`/api/v1/itineraries/${tripId}/collaborators`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: editorUser.email, role: 'EDITOR' });

    await request(app)
      .patch(`/api/v1/itineraries/${tripId}/collaborators/${editorUser.id}/status`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ status: 'ACCEPTED' });

    // Owner kicks EDITOR
    const kickRes = await request(app)
      .delete(`/api/v1/itineraries/${tripId}/collaborators/${editorUser.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(kickRes.status).toBe(200);
    expect(
      kickRes.body.data.collaborators.some((c) => String(c.userId) === String(editorUser.id))
    ).toBe(false);
  });

  test('RED-TD138-BE-03: Packing item supports multi-assignee array (e.g. 2 of 3 squad members)', async () => {
    const packRes = await request(app)
      .post(`/api/v1/itineraries/${tripId}/packing-list`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Shared Power Bank',
        category: 'Electronics',
        assignees: ['Duc Owner', 'Linh Requester'],
      });

    expect(packRes.status).toBe(201);
    expect(packRes.body.data.assignees).toEqual(['Duc Owner', 'Linh Requester']);
    expect(packRes.body.data.assignee).toBe('Duc Owner, Linh Requester');
  });

  test('RED-TD138-BE-04: Public GET /join/:inviteCode share link renders deep-link HTML page', async () => {
    const res = await request(app).get(`/join/${inviteCode}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain(`nomadix://join/${inviteCode}`);
    expect(res.text).toContain(inviteCode);
  });
});
