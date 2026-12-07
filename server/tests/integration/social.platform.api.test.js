const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');
const gamificationService = require('../../src/services/gamification.service');

describe('TD-84 TDD RED: Production-Grade Travel Social Media Platform & Gamification XP', () => {
  const rootDir = path.resolve(__dirname, '../../..');
  const aliceId = 'user-social-alice-001';
  const bobId = 'user-social-bob-002';
  const charlieId = 'user-social-charlie-003';

  const aliceToken = generateAccessToken({ userId: aliceId, email: 'alice@nomadix.vn' });
  const bobToken = generateAccessToken({ userId: bobId, email: 'bob@nomadix.vn' });
  const charlieToken = generateAccessToken({ userId: charlieId, email: 'charlie@nomadix.vn' });

  test('RED-SOC-REAL-01: Zero sample seed posts on fresh DB, real Mongoose social models & repository exist, real users list & Cloudinary media upload work', async () => {
    const modelPath = path.join(rootDir, 'server/src/models/social.model.js');
    const repoPath = path.join(rootDir, 'server/src/repositories/social.repository.js');
    expect(fs.existsSync(modelPath)).toBe(true);
    expect(fs.existsSync(repoPath)).toBe(true);

    // Fresh feed MUST have 0 fake seed posts
    const emptyFeed = await request(app)
      .get('/api/v1/social/feed?limit=20')
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(emptyFeed.status).toBe(200);
    expect(emptyFeed.body.data.items).toEqual([]);

    // Real registered users endpoint for Direct Messaging & Friend Discovery
    const usersRes = await request(app)
      .get('/api/v1/social/users')
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(usersRes.status).toBe(200);
    expect(Array.isArray(usersRes.body.data)).toBe(true);
    expect(usersRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(usersRes.body.data.some((u) => u.email === 'abc@gmail.com')).toBe(true);

    // Real media upload endpoint (Cloudinary provider)
    const uploadRes = await request(app)
      .post('/api/v1/social/media/upload')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ fileName: 'my-real-photo.jpg', fileData: '' });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data.url).toMatch(/^https:\/\//);
    expect(uploadRes.body.data.exifStripped).toBe(true);
  });

  test('RED-SOC-ARCH-01: Architecture Mermaid doc, PostgreSQL+PostGIS DDL (11 tables + GIST + CHECK), and 4 TypeScript core modules exist', () => {
    const archDocPath = path.join(rootDir, 'docs/architecture/social-travel-platform-architecture.md');
    const ddlPath = path.join(rootDir, 'docker/init-db/02-social-postgis-schema.sql');
    const tsDir = path.join(rootDir, 'server/src/modules/social');

    expect(fs.existsSync(archDocPath)).toBe(true);
    expect(fs.existsSync(ddlPath)).toBe(true);

    const archDoc = fs.readFileSync(archDocPath, 'utf8');
    expect(archDoc).toContain('```mermaid');
    expect(archDoc).toMatch(/Presigned/i);
    expect(archDoc).toMatch(/EXIF/i);
    expect(archDoc).toMatch(/PostGIS|ST_DWithin/i);
    expect(archDoc).toMatch(/Hybrid Fan-out/i);
    expect(archDoc).toMatch(/Redis Pub\/Sub|Socket\.io/i);

    const ddl = fs.readFileSync(ddlPath, 'utf8');
    const requiredTables = [
      'users',
      'cities',
      'places',
      'posts',
      'post_media',
      'post_interactions',
      'comments',
      'friendships',
      'conversations',
      'messages',
      'reports',
    ];
    for (const tbl of requiredTables) {
      expect(ddl).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${tbl}\\b`, 'i'));
    }
    expect(ddl).toMatch(/CREATE EXTENSION IF NOT EXISTS postgis/i);
    expect(ddl).toMatch(/USING GIST/i);
    expect(ddl).toMatch(/CHECK\s*\(\s*user_low_id\s*<\s*user_high_id\s*\)/i);
    expect(ddl).toMatch(/UNIQUE\s*\(\s*user_low_id\s*,\s*user_high_id\s*\)/i);

    const tsModules = [
      'media.presign.worker.ts',
      'geoTrending.service.ts',
      'friendship.privacy.service.ts',
      'chat.gateway.ts',
    ];
    for (const file of tsModules) {
      const fullPath = path.join(tsDir, file);
      expect(fs.existsSync(fullPath)).toBe(true);
    }

    const mediaWorkerSrc = fs.readFileSync(path.join(tsDir, 'media.presign.worker.ts'), 'utf8');
    expect(mediaWorkerSrc).toMatch(/presign/i);
    expect(mediaWorkerSrc).toMatch(/EXIF|rotate\(\)|withMetadata/i);

    const geoSrc = fs.readFileSync(path.join(tsDir, 'geoTrending.service.ts'), 'utf8');
    expect(geoSrc).toMatch(/ST_DWithin/);
    expect(geoSrc).toMatch(/POWER\(/i);

    const friendSrc = fs.readFileSync(path.join(tsDir, 'friendship.privacy.service.ts'), 'utf8');
    expect(friendSrc).toMatch(/userLowId|user_low_id/);
    expect(friendSrc).toMatch(/BLOCKED/);

    const chatSrc = fs.readFileSync(path.join(tsDir, 'chat.gateway.ts'), 'utf8');
    expect(chatSrc).toMatch(/LOCATION_CARD/);
    expect(chatSrc).toMatch(/typing/i);
  });

  test('RED-SOC-API-02: Presigned URL validation, AI Moderation gate, Post CRUD, Cursor Pagination, Like, Comment & Bookmarks (Saved)', async () => {
    // 1. Presigned URL rejects disallowed MIME & oversized file (> 10MB)
    const badMimeRes = await request(app)
      .post('/api/v1/social/media/presign')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ mimeType: 'application/pdf', sizeBytes: 102400 });
    expect(badMimeRes.status).toBe(400);

    const oversizedRes = await request(app)
      .post('/api/v1/social/media/presign')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ mimeType: 'image/jpeg', sizeBytes: 15 * 1024 * 1024 });
    expect(oversizedRes.status).toBe(400);

    // Valid presigned upload URL
    const presignRes = await request(app)
      .post('/api/v1/social/media/presign')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ mimeType: 'image/webp', sizeBytes: 512000, fileName: 'son-tra.webp' });
    expect(presignRes.status).toBe(200);
    expect(presignRes.body.data).toMatchObject({
      uploadUrl: expect.stringMatching(/^https:\/\//),
      cdnUrl: expect.stringMatching(/^https:\/\//),
      exifStrippingQueued: true,
    });

    // 2. AI Moderation blocks toxic / unsafe travel post content
    const toxicRes = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        caption: 'Free crypto scam malware click here hate violence',
        category: 'Sights',
        privacy: 'PUBLIC',
        city: 'Đà Nẵng',
        placeName: 'Cầu Rồng',
        lat: 16.0611,
        lng: 108.2273,
        media: [{ url: presignRes.body.data.cdnUrl }],
      });
    expect(toxicRes.status).toBe(422);
    expect(toxicRes.body.error.code).toBe('CONTENT_MODERATION_REJECTED');

    // 3. Create 2 valid PUBLIC posts and test Cursor-based Pagination
    const create1 = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        caption: 'Hoàng hôn tuyệt đẹp tại Sơn Trà Marina chiều nay!',
        category: 'Drinks',
        rating: 5,
        privacy: 'PUBLIC',
        city: 'Đà Nẵng',
        placeName: 'Sơn Trà Marina',
        lat: 16.1069,
        lng: 108.2504,
        media: [{ url: 'https://cdn.nomadix.vn/clean/son-tra-1.webp', width: 1080, height: 1350 }],
      });
    expect(create1.status).toBe(201);
    const postId = create1.body.data.id;
    expect(create1.body.data.xpAwarded).toBe(120);

    const create2 = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        caption: 'Mì Quảng Bà Mua đậm đà chuẩn vị miền Trung.',
        category: 'Food',
        rating: 4.8,
        privacy: 'PUBLIC',
        city: 'Đà Nẵng',
        placeName: 'Mì Quảng Bà Mua',
        lat: 16.0678,
        lng: 108.2208,
        media: [{ url: 'https://cdn.nomadix.vn/clean/mi-quang.webp' }],
      });
    expect(create2.status).toBe(201);

    const create3 = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        caption: 'Dạo phố cổ Hội An buổi tối đầy đèn lồng.',
        category: 'Sights',
        rating: 4.9,
        privacy: 'PUBLIC',
        city: 'Hội An',
        placeName: 'Chùa Cầu Hội An',
        lat: 15.8771,
        lng: 108.3262,
        media: [{ url: 'https://cdn.nomadix.vn/clean/hoi-an.webp' }],
      });
    expect(create3.status).toBe(201);

    // Cursor pagination page 1 & page 2 (no duplicate IDs)
    const page1 = await request(app)
      .get('/api/v1/social/feed?limit=2')
      .set('Authorization', `Bearer ${bobToken}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data.items.length).toBe(2);
    expect(page1.body.data.nextCursor).toBeTruthy();

    const page2 = await request(app)
      .get(`/api/v1/social/feed?limit=2&cursor=${encodeURIComponent(page1.body.data.nextCursor)}`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(page2.status).toBe(200);
    const page1Ids = new Set(page1.body.data.items.map((p) => p.id));
    for (const item of page2.body.data.items) {
      expect(page1Ids.has(item.id)).toBe(false);
    }

    // 4. Bob likes, comments, and bookmarks Alice's post
    const likeRes = await request(app)
      .post(`/api/v1/social/posts/${postId}/like`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(likeRes.status).toBe(200);
    expect(likeRes.body.data.liked).toBe(true);
    expect(likeRes.body.data.likeCount).toBe(1);

    const commentRes = await request(app)
      .post(`/api/v1/social/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ body: 'View cực phẩm luôn bạn ơi! Mấy giờ chụp là đẹp nhất?' });
    expect(commentRes.status).toBe(201);
    expect(commentRes.body.data.comment.body).toMatch(/View cực phẩm/);

    const bookmarkRes = await request(app)
      .post(`/api/v1/social/posts/${postId}/bookmark`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(bookmarkRes.status).toBe(200);
    expect(bookmarkRes.body.data.bookmarked).toBe(true);

    // Bob's Saved collection contains the bookmarked post
    const savedRes = await request(app)
      .get('/api/v1/social/bookmarks')
      .set('Authorization', `Bearer ${bobToken}`);
    expect(savedRes.status).toBe(200);
    expect(savedRes.body.data.items.some((p) => p.id === postId)).toBe(true);
  });

  test('RED-SOC-GEO-03: Geo-Trending filters by radiusKm (5/20/50km) and category, ranked by Time-Decay Trending Score', async () => {
    // Create a far-away post in Hanoi (~760km from Da Nang)
    await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        caption: 'Phở Thìn Lò Đúc Hà Nội sáng sớm.',
        category: 'Food',
        rating: 4.9,
        privacy: 'PUBLIC',
        city: 'Hà Nội',
        placeName: 'Phở Thìn',
        lat: 21.0169,
        lng: 105.8551,
        media: [{ url: 'https://cdn.nomadix.vn/clean/pho-thin.webp' }],
      });

    // Query Geo-Trending within 20km of Da Nang center
    const trendingRes = await request(app)
      .get('/api/v1/social/trending?lat=16.0678&lng=108.2208&radiusKm=20')
      .set('Authorization', `Bearer ${bobToken}`);

    expect(trendingRes.status).toBe(200);
    const items = trendingRes.body.data.items;
    expect(items.length).toBeGreaterThanOrEqual(2);
    // Hanoi post must be excluded by 20km radius
    expect(items.some((p) => p.city === 'Hà Nội')).toBe(false);
    // Every item must carry distanceKm <= 20 and trendingScore > 0, sorted descending
    for (let i = 0; i < items.length; i++) {
      expect(items[i].distanceKm).toBeLessThanOrEqual(20);
      expect(typeof items[i].trendingScore).toBe('number');
      if (i > 0) {
        expect(items[i - 1].trendingScore).toBeGreaterThanOrEqual(items[i].trendingScore);
      }
    }

    // Category filter: Food only
    const foodOnly = await request(app)
      .get('/api/v1/social/trending?lat=16.0678&lng=108.2208&radiusKm=20&category=Food')
      .set('Authorization', `Bearer ${bobToken}`);
    expect(foodOnly.status).toBe(200);
    expect(foodOnly.body.data.items.every((p) => p.category === 'Food')).toBe(true);
  });

  test('RED-SOC-FRIEND-04: Canonical Friend Graph, Privacy (FRIENDS_ONLY/PRIVATE), Two-Way Block, Report, Direct Messaging & Gamification XP', async () => {
    // 1. Alice creates a FRIENDS_ONLY post and a PRIVATE post
    const friendsOnlyRes = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        caption: 'Bí mật quán rooftop chỉ dành cho bạn thân!',
        category: 'Sights',
        privacy: 'FRIENDS_ONLY',
        city: 'Đà Nẵng',
        placeName: 'Secret Rooftop',
        lat: 16.07,
        lng: 108.22,
        media: [{ url: 'https://cdn.nomadix.vn/clean/rooftop.webp' }],
      });
    expect(friendsOnlyRes.status).toBe(201);
    const friendsOnlyId = friendsOnlyRes.body.data.id;

    const privateRes = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        caption: 'Nhật ký cá nhân riêng tư.',
        category: 'Stay',
        privacy: 'PRIVATE',
        city: 'Đà Nẵng',
        placeName: 'My Homestay',
        lat: 16.07,
        lng: 108.22,
        media: [{ url: 'https://cdn.nomadix.vn/clean/private.webp' }],
      });
    expect(privateRes.status).toBe(201);
    const privateId = privateRes.body.data.id;

    // Before friendship: Bob cannot see FRIENDS_ONLY or PRIVATE
    const feedBeforeFriend = await request(app)
      .get('/api/v1/social/feed?limit=30')
      .set('Authorization', `Bearer ${bobToken}`);
    expect(feedBeforeFriend.body.data.items.some((p) => p.id === friendsOnlyId)).toBe(false);
    expect(feedBeforeFriend.body.data.items.some((p) => p.id === privateId)).toBe(false);

    // 2. Canonical Friend Graph: Alice sends request to Bob; Bob accepts
    const reqFriend = await request(app)
      .post('/api/v1/social/friends/request')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ targetUserId: bobId });
    expect(reqFriend.status).toBe(201);
    expect(reqFriend.body.data.userLowId < reqFriend.body.data.userHighId).toBe(true);

    const acceptFriend = await request(app)
      .post('/api/v1/social/friends/accept')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ requesterUserId: aliceId });
    expect(acceptFriend.status).toBe(200);
    expect(acceptFriend.body.data.status).toBe('ACCEPTED');

    // After friendship: Bob sees FRIENDS_ONLY, still cannot see PRIVATE
    const feedAfterFriend = await request(app)
      .get('/api/v1/social/feed?limit=30')
      .set('Authorization', `Bearer ${bobToken}`);
    expect(feedAfterFriend.body.data.items.some((p) => p.id === friendsOnlyId)).toBe(true);
    expect(feedAfterFriend.body.data.items.some((p) => p.id === privateId)).toBe(false);

    // 3. Direct Messaging (1-1 with LOCATION_CARD + Read Receipts)
    const convRes = await request(app)
      .post('/api/v1/social/conversations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ participantIds: [bobId], isGroup: false });
    expect(convRes.status).toBe(201);
    const convId = convRes.body.data.id;

    const msgRes = await request(app)
      .post(`/api/v1/social/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        type: 'LOCATION_CARD',
        content: 'Hẹn nhau ở Sơn Trà Marina lúc 4h chiều nhé!',
        attachment: { placeName: 'Sơn Trà Marina', city: 'Đà Nẵng', lat: 16.1069, lng: 108.2504 },
      });
    expect(msgRes.status).toBe(201);
    expect(msgRes.body.data.type).toBe('LOCATION_CARD');

    const readRes = await request(app)
      .post(`/api/v1/social/conversations/${convId}/read`)
      .set('Authorization', `Bearer ${bobToken}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.readBy).toContain(bobId);

    // 4. Two-Way Block: Charlie blocks Alice -> Neither sees each other's posts
    const blockRes = await request(app)
      .post('/api/v1/social/blocks')
      .set('Authorization', `Bearer ${charlieToken}`)
      .send({ targetUserId: aliceId });
    expect(blockRes.status).toBe(200);

    const charlieFeed = await request(app)
      .get('/api/v1/social/feed?limit=30')
      .set('Authorization', `Bearer ${charlieToken}`);
    expect(charlieFeed.body.data.items.some((p) => p.authorId === aliceId)).toBe(false);

    // 5. Content Safety Report
    const reportRes = await request(app)
      .post('/api/v1/social/reports')
      .set('Authorization', `Bearer ${charlieToken}`)
      .send({ targetType: 'POST', targetId: friendsOnlyId, reason: 'SPAM', details: 'Duplicate promo' });
    expect(reportRes.status).toBe(201);
    expect(reportRes.body.data.status).toBe('PENDING_REVIEW');

    // 6. Gamification XP awarded from Social & UGC contributions
    expect(typeof gamificationService.awardSocialXp).toBe('function');
    const ugcXp = await gamificationService.awardSocialXp(aliceId, 'UGC_PLACE_CONTRIBUTED');
    expect(ugcXp.xpEarned).toBe(150);
    expect(ugcXp.newXpTotal).toBeGreaterThanOrEqual(150);
  });

  test('RED-SOC-XP-01: POST /social/posts and POST /social/posts/:id/comments return full XP & currentLevel synced with GET /gamification/profile', async () => {
    const xpUserId = 'user-xp-sync-001';
    const xpToken = generateAccessToken({ userId: xpUserId, email: 'xpuser@nomadix.vn' });

    const beforeProfile = await request(app)
      .get('/api/v1/gamification/profile')
      .set('Authorization', `Bearer ${xpToken}`);
    expect(beforeProfile.status).toBe(200);
    const startXp = beforeProfile.body.data.xp;

    const postRes = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${xpToken}`)
      .send({
        caption: 'Sunrise at Ban Co Peak Da Nang!',
        category: 'Adventure',
        privacy: 'PUBLIC',
        city: 'Da Nang',
        placeName: 'Ban Co Peak',
        rating: 5,
      });

    expect(postRes.status).toBe(201);
    expect(postRes.body.data.xpAwarded).toBe(120);
    expect(postRes.body.data.newXpTotal).toBe(startXp + 120);
    expect(postRes.body.data.currentLevel).toEqual(
      expect.objectContaining({
        level: expect.any(Number),
        title: expect.any(String),
      })
    );

    const postId = postRes.body.data.id;
    const commentRes = await request(app)
      .post(`/api/v1/social/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${xpToken}`)
      .send({ body: 'Amazing panorama view!' });

    expect(commentRes.status).toBe(201);
    expect(commentRes.body.data.xpAwarded).toBe(25);
    expect(commentRes.body.data.newXpTotal).toBe(startXp + 145);
    expect(commentRes.body.data.currentLevel).toEqual(
      expect.objectContaining({
        level: expect.any(Number),
        title: expect.any(String),
      })
    );

    const afterProfile = await request(app)
      .get('/api/v1/gamification/profile')
      .set('Authorization', `Bearer ${xpToken}`);
    expect(afterProfile.status).toBe(200);
    expect(afterProfile.body.data.xp).toBe(startXp + 145);
    expect(afterProfile.body.data.level).toBe(commentRes.body.data.currentLevel.level);

    // Base64 photo upload persists to served /uploads/social when Cloudinary uses mock keys
    const png1x1 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const mediaRes = await request(app)
      .post('/api/v1/social/media/upload')
      .set('Authorization', `Bearer ${xpToken}`)
      .send({ fileName: 'test_persist.png', fileData: png1x1 });
    expect(mediaRes.status).toBe(201);
    expect(mediaRes.body.data.url).toMatch(/^https?:\/\//);
    if (mediaRes.body.data.url.includes('/uploads/social/')) {
      const relPath = mediaRes.body.data.url.slice(mediaRes.body.data.url.indexOf('/uploads/'));
      const fetchedImg = await request(app).get(relPath);
      expect(fetchedImg.status).toBe(200);
      expect(fetchedImg.headers['content-type']).toMatch(/image\/png/);
      const fileOnDisk = path.join(rootDir, 'server', relPath);
      if (fs.existsSync(fileOnDisk)) fs.unlinkSync(fileOnDisk);
    }
  });
});
