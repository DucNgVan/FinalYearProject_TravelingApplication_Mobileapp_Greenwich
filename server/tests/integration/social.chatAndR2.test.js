const request = require('supertest');
const app = require('../../src/app');
const socialService = require('../../src/services/social.service');
const userRepository = require('../../src/repositories/user.repository');
const tokenService = require('../../src/services/token.service');

describe('TD-95 TDD RED: 2-Device Chat Delivery & Cloudflare R2 Image/Video Storage', () => {
  let tokenA;
  let tokenB;
  let userAId;
  let userBId;

  beforeAll(async () => {
    const emailA = `chat_a_${Date.now()}@nomadix.test`;
    const emailB = `chat_b_${Date.now()}@nomadix.test`;
    const uA = await userRepository.create({
      email: emailA,
      passwordHash: '$2b$12$dummyhashvalue123456789012345678901234567890123456789012',
      fullName: 'Device A Traveler',
      role: 'traveler',
    });
    const uB = await userRepository.create({
      email: emailB,
      passwordHash: '$2b$12$dummyhashvalue123456789012345678901234567890123456789012',
      fullName: 'Device B Traveler',
      role: 'traveler',
    });
    userAId = uA.id;
    userBId = uB.id;
    tokenA = tokenService.generateAccessToken({ userId: userAId, email: emailA, role: 'traveler' });
    tokenB = tokenService.generateAccessToken({ userId: userBId, email: emailB, role: 'traveler' });

    // Make Device A & Device B accepted friends (Friends-Only messaging rule)
    await request(app)
      .post('/api/v1/social/friends/request')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ targetUserId: userBId });
    await request(app)
      .post('/api/v1/social/friends/accept')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ requesterUserId: userAId });
  });

  test('RED-CHAT-FIX-01: POST /social/conversations/:id/messages accepts attachment: null on TEXT messages and Device B immediately receives the persisted message', async () => {
    const convRes = await request(app)
      .post('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ participantIds: [userBId], isGroup: false, title: 'Device B Traveler' });

    expect(convRes.status).toBe(201);
    const convId = convRes.body.data.id;

    // Exact payload client sends for TEXT messages (attachment: null!)
    const msgRes = await request(app)
      .post(`/api/v1/social/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        type: 'TEXT',
        content: 'Hello from Device A!',
        senderName: 'Device A Traveler',
        attachment: null,
      });

    expect(msgRes.status).toBe(201);
    expect(msgRes.body.data.content).toBe('Hello from Device A!');

    // Device B fetches conversations and MUST see Device A's message immediately
    const listResB = await request(app)
      .get('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(listResB.status).toBe(200);
    const convB = (listResB.body.data || []).find((c) => c.id === convId);
    expect(convB).toBeTruthy();
    expect(convB.messages.some((m) => m.content === 'Hello from Device A!')).toBe(true);
  });

  test('RED-R2-01: cloudflareR2.provider signs AWS SigV4 requests, uploads both IMAGE and VIDEO to socialnomadix R2 bucket, and generates valid Presigned PUT URLs', async () => {
    const cloudflareR2Provider = require('../../src/providers/cloudflareR2.provider');

    const prevEnv = {
      R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
      R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
      R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
    };

    process.env.R2_ACCOUNT_ID = '0bb634d5e64c83ae72d7396df05d88ea';
    process.env.R2_ACCESS_KEY_ID = 'test_r2_access_key';
    process.env.R2_SECRET_ACCESS_KEY = 'test_r2_secret_key';
    process.env.R2_BUCKET_NAME = 'socialnomadix';
    process.env.R2_PUBLIC_URL = 'https://pub-socialnomadix.r2.dev';

    const originalFetch = global.fetch;
    const capturedCalls = [];
    global.fetch = jest.fn(async (url, opts) => {
      capturedCalls.push({ url, opts });
      return { ok: true, status: 200, text: async () => '' };
    });

    try {
      expect(cloudflareR2Provider.isConfigured()).toBe(true);

      // 1. Upload Image
      const imgResult = await cloudflareR2Provider.uploadObject({
        key: 'social/u1/photo-1.jpg',
        buffer: Buffer.from('fake-jpeg-bytes'),
        contentType: 'image/jpeg',
      });
      expect(imgResult.provider).toBe('CLOUDFLARE_R2');
      expect(imgResult.url).toBe('https://pub-socialnomadix.r2.dev/social/u1/photo-1.jpg');
      expect(capturedCalls[0].url).toBe(
        'https://0bb634d5e64c83ae72d7396df05d88ea.r2.cloudflarestorage.com/socialnomadix/social/u1/photo-1.jpg'
      );
      expect(capturedCalls[0].opts.method).toBe('PUT');
      expect(capturedCalls[0].opts.headers.Authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=/);
      expect(capturedCalls[0].opts.headers['x-amz-content-sha256']).toMatch(/^[a-f0-9]{64}$/);

      // 2. Upload Video
      const vidResult = await cloudflareR2Provider.uploadObject({
        key: 'social/u1/clip-1.mp4',
        buffer: Buffer.from('fake-mp4-video-bytes'),
        contentType: 'video/mp4',
      });
      expect(vidResult.url).toBe('https://pub-socialnomadix.r2.dev/social/u1/clip-1.mp4');
      expect(capturedCalls[1].opts.headers['Content-Type']).toBe('video/mp4');

      // 3. Presigned PUT URL for large video direct upload
      const presigned = cloudflareR2Provider.createPresignedPutUrl({
        key: 'social/u1/big-reel.mp4',
        contentType: 'video/mp4',
        expiresInSeconds: 600,
      });
      expect(presigned.uploadUrl).toContain(
        'https://0bb634d5e64c83ae72d7396df05d88ea.r2.cloudflarestorage.com/socialnomadix/social/u1/big-reel.mp4'
      );
      expect(presigned.uploadUrl).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
      expect(presigned.uploadUrl).toContain('X-Amz-Signature=');
      expect(presigned.publicUrl).toBe('https://pub-socialnomadix.r2.dev/social/u1/big-reel.mp4');
    } finally {
      global.fetch = originalFetch;
      Object.entries(prevEnv).forEach(([k, v]) => {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      });
    }
  });

  test('RED-MEDIA-HOST-01: socialService supports video/mp4 presign + upload and never leaks localhost URL when PUBLIC_BASE_URL or LAN host is available', async () => {
    const prevR2Key = process.env.R2_ACCESS_KEY_ID;
    const prevR2Secret = process.env.R2_SECRET_ACCESS_KEY;
    const prevPublic = process.env.PUBLIC_BASE_URL;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    process.env.PUBLIC_BASE_URL = 'http://192.168.1.55:5001';
    try {
      const presignVideo = socialService.createPresignedMediaUpload({
        userId: userAId,
        mimeType: 'video/mp4',
        sizeBytes: 25 * 1024 * 1024, // 25MB video
        fileName: 'danang-sunset.mp4',
      });
      expect(presignVideo.mediaType).toBe('VIDEO');
      expect(presignVideo.uploadUrl).toBeTruthy();

      const tinyBase64Video = 'data:video/mp4;base64,' + Buffer.from('mp4data').toString('base64');
      const uploaded = await socialService.uploadRealMedia({
        userId: userAId,
        fileName: 'reel.mp4',
        fileData: tinyBase64Video,
        baseUrl: 'http://localhost:5001',
      });
      expect(uploaded.mediaType).toBe('VIDEO');
      expect(uploaded.url).not.toContain('localhost');
      expect(uploaded.url).toContain('192.168.1.55:5001');
    } finally {
      if (prevR2Key === undefined) delete process.env.R2_ACCESS_KEY_ID;
      else process.env.R2_ACCESS_KEY_ID = prevR2Key;
      if (prevR2Secret === undefined) delete process.env.R2_SECRET_ACCESS_KEY;
      else process.env.R2_SECRET_ACCESS_KEY = prevR2Secret;
      if (prevPublic === undefined) delete process.env.PUBLIC_BASE_URL;
      else process.env.PUBLIC_BASE_URL = prevPublic;
    }
  });
});
