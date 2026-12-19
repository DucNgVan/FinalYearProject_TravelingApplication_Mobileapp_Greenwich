const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');
const supportRepository = require('../../src/repositories/support.repository');
const itineraryRepository = require('../../src/repositories/itinerary.repository');
const socialRepository = require('../../src/repositories/social.repository');
const chatSocket = require('../../src/realtime/chat.socket');

describe('TDD RED (TD-162): Unified Social+Explore+Forum Reports, Unique Ticket Numbers & Nomadix Website-Aligned Admin Console', () => {
  const reporterId = `u-rep-162-${Date.now()}`;
  const authorId = `u-auth-162-${Date.now()}`;

  const reporterToken = generateAccessToken({
    userId: reporterId,
    email: 'reporter.162@nomadix.app',
    fullName: 'Lan Phuong',
    role: 'traveler',
  });

  const authorToken = generateAccessToken({
    userId: authorId,
    email: 'author.162@nomadix.app',
    fullName: 'Hoang Nam',
    role: 'traveler',
  });

  const adminToken = generateAccessToken({
    userId: 'agent-desk-01',
    email: 'support.desk@nomadix.app',
    fullName: 'Alex Danvers',
    role: 'ADMIN',
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('RED-TD162-01: Support tickets always receive unique ticketNumber values even if in-memory ticketCounter resets to 1001', async () => {
    const t1 = await supportRepository.createTicket({
      userId: reporterId,
      userName: 'Lan Phuong',
      userEmail: 'reporter.162@nomadix.app',
      subject: 'First ticket after restart',
      category: 'GENERAL',
      message: 'Need help with check-in',
    });

    // Simulate server restart resetting in-memory counter back to 1001
    supportRepository.ticketCounter = 1001;

    const t2 = await supportRepository.createTicket({
      userId: reporterId,
      userName: 'Lan Phuong',
      userEmail: 'reporter.162@nomadix.app',
      subject: 'Second ticket after restart',
      category: 'GENERAL',
      message: 'Need help with baggage',
    });

    expect(t1.ticketNumber).toBeTruthy();
    expect(t2.ticketNumber).toBeTruthy();
    expect(t2.ticketNumber).not.toBe(t1.ticketNumber);
  });

  test('RED-TD162-02: GET /api/v1/support/admin/reports unifies Social (POST & BLUEPRINT) and Forum reports with enriched preview/reporter info and blocks non-ADMIN users', async () => {
    // 1. Seed a public Explore Blueprint & a Social Post
    const trip = await itineraryRepository.create({
      ownerId: authorId,
      title: 'Suspicious Scam Da Nang Deal',
      destination: 'Da Nang',
      privacyLevel: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
      publishedPhotoIds: [],
      days: [],
      collaborators: [{ userId: authorId, role: 'OWNER', status: 'ACCEPTED' }],
    });

    const post = await socialRepository.createPost({
      id: `post-162-${Date.now()}`,
      authorId,
      authorName: 'Hoang Nam',
      caption: 'Click this shady link for free flights!!!',
      mediaUrls: ['https://example.com/spam.jpg'],
      locationName: 'Da Nang',
      visibility: 'PUBLIC',
      likes: [],
      comments: [],
      createdAt: new Date().toISOString(),
    });

    // 2. Submit Social reports (BLUEPRINT + POST) & a Forum report
    const bpRptRes = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        targetType: 'BLUEPRINT',
        targetId: trip.id,
        targetUserId: authorId,
        reason: 'MISINFORMATION',
        details: 'This public blueprint contains phishing links.',
      });
    expect(bpRptRes.status).toBe(201);

    const postRptRes = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        targetType: 'POST',
        targetId: post.id,
        reason: 'SPAM',
        details: 'Spam link in social feed.',
      });
    expect(postRptRes.status).toBe(201);

    const forumRptRes = await request(app)
      .post('/api/v1/forum/reports')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        targetType: 'QUESTION',
        targetId: 'q-162-test',
        reason: 'HARASSMENT',
        details: 'Abusive language in Q&A.',
      });
    expect(forumRptRes.status).toBe(201);

    // Non-ADMIN must be blocked with 403
    const forbiddenRes = await request(app)
      .get('/api/v1/support/admin/reports')
      .set('Authorization', `Bearer ${reporterToken}`);
    expect(forbiddenRes.status).toBe(403);

    // ADMIN receives unified Social + Forum reports with human-readable preview
    const unifiedRes = await request(app)
      .get('/api/v1/support/admin/reports')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(unifiedRes.status).toBe(200);
    const reports = unifiedRes.body.data?.reports || [];
    const bpItem = reports.find((r) => r.source === 'SOCIAL' && r.targetId === trip.id);
    const postItem = reports.find((r) => r.source === 'SOCIAL' && r.targetId === post.id);
    const forumItem = reports.find((r) => r.source === 'FORUM' && r.targetId === 'q-162-test');

    expect(bpItem).toBeDefined();
    expect(bpItem.targetPreview?.title).toContain('Suspicious Scam Da Nang Deal');
    expect(postItem).toBeDefined();
    expect(postItem.targetPreview?.caption).toContain('shady link');
    expect(forumItem).toBeDefined();
  });

  test('RED-TD162-03: PATCH /api/v1/support/admin/reports/SOCIAL/:id with REMOVE_CONTENT revokes reported BLUEPRINT to PRIVATE and emits admin:report_updated socket event', async () => {
    expect(typeof chatSocket.emitAdminReportUpdate).toBe('function');
    const reportEmitSpy = jest.spyOn(chatSocket, 'emitAdminReportUpdate').mockImplementation(() => {});

    const trip = await itineraryRepository.create({
      ownerId: authorId,
      title: 'Fake Location Blueprint',
      destination: 'Phu Quoc',
      privacyLevel: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
      publishedPhotoIds: ['photo-1'],
      days: [],
      collaborators: [{ userId: authorId, role: 'OWNER', status: 'ACCEPTED' }],
    });

    const createRes = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        targetType: 'BLUEPRINT',
        targetId: trip.id,
        targetUserId: authorId,
        reason: 'FAKE_LOCATION',
        details: 'Does not exist.',
      });
    expect(createRes.status).toBe(201);
    const reportId = createRes.body.data.id;

    const resolveRes = await request(app)
      .patch(`/api/v1/support/admin/reports/SOCIAL/${encodeURIComponent(reportId)}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        action: 'REMOVE_CONTENT',
        resolutionNote: 'Unpublished misleading Explore blueprint.',
      });

    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('ACTION_TAKEN');
    expect(reportEmitSpy).toHaveBeenCalled();

    // Verify Blueprint was actually revoked back to PRIVATE
    const updatedTrip = await itineraryRepository.findById(trip.id);
    expect(updatedTrip.privacyLevel).toBe('PRIVATE');
    expect(updatedTrip.publishedPhotoIds).toEqual([]);
  });

  test('RED-TD162-04: Admin UI uses authentic Nomadix Website AppShell & palette, splits 3 job-specific workspaces (Support Inbox, Refunds & Bookings, Social & Safety Reports), drops AI KPI clutter & emoji icons, and mirrors client/preview/admin.html', async () => {
    const res = await request(app).get('/admin');
    expect(res.status).toBe(200);
    const html = res.text;

    // Exact Nomadix Website palette (Light + Dark + Danger Crimson)
    expect(html).toContain('#F5F6F2');
    expect(html).toContain('#FFFFFF');
    expect(html).toContain('#0E1B2C');
    expect(html).toContain('#0B7A75');
    expect(html).toContain('#B91C1C');
    expect(html).toContain('#121316');
    expect(html).toContain('#1C1D21');

    // 3 specific job workspaces + unified Social & Safety Reports integration
    expect(html).toContain('Support Inbox');
    expect(html).toContain('Refunds & Bookings');
    expect(html).toContain('Social & Safety Reports');
    expect(html).toContain('/support/admin/reports');
    expect(html).toContain('SOCIAL_BAN');
    expect(html).toContain('ACCOUNT_BAN');

    // Backwards-compatible functional hooks preserved
    expect(html).toContain('Booking & Customer Inspector');
    expect(html).toContain('Quick Macros');
    expect(html).toContain('adminFetch');
    expect(html).toContain('/socket.io/socket.io.js');

    // Zero noisy AI-dashboard KPI buzzwords & zero emoji UI icons
    expect(html).not.toContain('99.4% CSAT');
    expect(html).not.toContain('SLA &lt; 5m');
    expect(html).not.toContain('Synced via REST');
    expect(html).not.toMatch(/🙋|💳|✈|🏨|✅|➤/);

    // Mirror parity
    const serverAdminPath = path.resolve(__dirname, '../../public/admin.html');
    const previewAdminPath = path.resolve(__dirname, '../../../client/preview/admin.html');
    expect(fs.readFileSync(serverAdminPath, 'utf8')).toBe(fs.readFileSync(previewAdminPath, 'utf8'));
  });
});
