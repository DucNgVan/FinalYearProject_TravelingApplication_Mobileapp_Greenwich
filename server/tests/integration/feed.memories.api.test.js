const request = require('supertest');
const app = require('../../src/app');

describe('TDD RED: Home Social Feed & Trip GPS Memories REST API', () => {
  test('RED-FEED-BE-01: POST/GET /api/v1/feed supports creating posts, toggling likes, and adding comments', async () => {
    const createRes = await request(app)
      .post('/api/v1/feed')
      .send({
        authorName: 'Linh Hoàng',
        placeName: 'Sơn Trà Marina',
        address: 'Hồ Xanh, Sơn Trà, Đà Nẵng, Vietnam',
        lat: 16.0984,
        lng: 108.2821,
        rating: 4.5,
        caption: 'Quán coffee view biển đẹp nhất Đà Nẵng!',
        photos: [
          'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800',
          'https://images.unsplash.com/photo-1559592413-7cec4d0cae2b?w=800',
        ],
      });

    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.success).toBe(true);
    const postId = createRes.body.data.id;
    expect(postId).toBeTruthy();

    const listRes = await request(app).get('/api/v1/feed');
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.data.some((p) => p.id === postId)).toBe(true);

    const likeRes = await request(app)
      .post(`/api/v1/feed/${postId}/like`)
      .send({ userId: 'u-tester-1' });
    expect(likeRes.statusCode).toBe(200);
    expect(likeRes.body.data.likesCount).toBe(1);

    const commentRes = await request(app)
      .post(`/api/v1/feed/${postId}/comments`)
      .send({ authorName: 'Nguyễn Văn Đức', text: 'Góc chụp đẹp quá!' });
    expect(commentRes.statusCode).toBe(201);
    expect(commentRes.body.data.comments).toHaveLength(1);
    expect(commentRes.body.data.comments[0].text).toBe('Góc chụp đẹp quá!');
  });

  test('RED-FEED-BE-02: POST/GET /api/v1/trips/:tripId/memories persists photo, note, and real GPS coordinates', async () => {
    const tripId = 'trip-mem-test-01';
    const saveRes = await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .send({
        authorName: 'Nguyễn Văn Đức',
        photoUri: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800',
        note: 'Hoàng hôn tuyệt đẹp ở Sơn Trà Marina',
        locationName: 'Sơn Trà Marina, Đà Nẵng',
        address: 'Hồ Xanh, Sơn Trà, Đà Nẵng',
        lat: 16.0984,
        lng: 108.2821,
      });

    expect(saveRes.statusCode).toBe(201);
    expect(saveRes.body.success).toBe(true);
    expect(saveRes.body.data.lat).toBe(16.0984);
    expect(saveRes.body.data.lng).toBe(108.2821);

    const getRes = await request(app).get(`/api/v1/trips/${tripId}/memories`);
    expect(getRes.statusCode).toBe(200);
    expect(getRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(getRes.body.data[0].note).toContain('Hoàng hôn');
  });
});
