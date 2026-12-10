const request = require('supertest');
const app = require('../../src/app');
const { generateAccessToken } = require('../../src/services/token.service');

describe('TD-90 TDD RED: Shareable Travel Plans, Hot Planner Ranking & 1-Tap Clone API', () => {
  const plannerId = 'user-planner-alice-901';
  const explorerId = 'user-explorer-bob-902';

  const plannerToken = generateAccessToken({ userId: plannerId, email: 'alice.planner@nomadix.app' });
  const explorerToken = generateAccessToken({ userId: explorerId, email: 'bob.explorer@nomadix.app' });

  let popularPlanPostId = null;
  let secondaryPlanPostId = null;

  test('RED-PLANNER-01: Publishing a PLAN post stores sharedPlan snapshot and GET /api/v1/social/hot-planners ranks plans by engagement & clones', async () => {
    const planPayloadA = {
      postType: 'PLAN',
      caption: 'My complete 3-day Da Nang & Hoi An coastal itinerary — zero wasted transit!',
      category: 'Sights',
      rating: 5,
      privacy: 'PUBLIC',
      city: 'Da Nang',
      placeName: 'Da Nang & Hoi An 3D2N',
      lat: 16.0678,
      lng: 108.2208,
      sharedPlan: {
        sourceTripId: 'trip-danang-src-01',
        title: 'Da Nang & Hoi An 3D2N Essentials',
        destinationCity: 'Da Nang',
        durationDays: 3,
        estimatedBudget: 350,
        currency: 'USD',
        days: [
          {
            dayIndex: 1,
            title: 'Day 1: Beaches & Bridges',
            items: [
              { title: 'My Khe Beach', category: 'Nature', duration: '2h', lat: 16.0592, lng: 108.2478 },
              { title: 'Dragon Bridge', category: 'Sights', duration: '1.5h', lat: 16.0611, lng: 108.2273 },
            ],
          },
          {
            dayIndex: 2,
            title: 'Day 2: Ba Na Hills',
            items: [
              { title: 'Golden Bridge', category: 'Sights', duration: '3h', lat: 15.9951, lng: 107.9963 },
            ],
          },
          {
            dayIndex: 3,
            title: 'Day 3: Hoi An Old Town',
            items: [
              { title: 'Japanese Covered Bridge', category: 'Culture', duration: '2h', lat: 15.8771, lng: 108.3262 },
            ],
          },
        ],
      },
    };

    const planPayloadB = {
      postType: 'PLAN',
      caption: 'Quick 2-day Tokyo foodie & Shibuya sprint.',
      category: 'Food',
      rating: 4.8,
      privacy: 'PUBLIC',
      city: 'Tokyo',
      placeName: 'Tokyo 2D1N Sprint',
      lat: 35.6762,
      lng: 139.6503,
      sharedPlan: {
        sourceTripId: 'trip-tokyo-src-02',
        title: 'Tokyo 2D1N Foodie Sprint',
        destinationCity: 'Tokyo',
        durationDays: 2,
        estimatedBudget: 500,
        currency: 'USD',
        days: [
          {
            dayIndex: 1,
            title: 'Day 1: Shibuya & Shinjuku',
            items: [
              { title: 'Shibuya Crossing', category: 'Sights', duration: '1h', lat: 35.6595, lng: 139.7004 },
            ],
          },
        ],
      },
    };

    // Also create a regular MOMENT post — must NOT appear in Hot Planner list
    const momentRes = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        postType: 'MOMENT',
        caption: 'Just a sunset photo, not a trip itinerary.',
        category: 'Sights',
        privacy: 'PUBLIC',
        city: 'Da Nang',
        placeName: 'My Khe Beach',
      });
    expect(momentRes.status).toBe(201);

    const createA = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send(planPayloadA);
    expect(createA.status).toBe(201);
    expect(createA.body.data.postType).toBe('PLAN');
    expect(createA.body.data.sharedPlan.title).toBe('Da Nang & Hoi An 3D2N Essentials');
    expect(createA.body.data.sharedPlan.durationDays).toBe(3);
    expect(createA.body.data.sharedPlan.stopsCount).toBe(4);
    popularPlanPostId = createA.body.data.id;

    const createB = await request(app)
      .post('/api/v1/social/posts')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send(planPayloadB);
    expect(createB.status).toBe(201);
    secondaryPlanPostId = createB.body.data.id;

    // Explorer likes plan A so it outranks plan B
    await request(app)
      .post(`/api/v1/social/posts/${popularPlanPostId}/like`)
      .set('Authorization', `Bearer ${explorerToken}`);

    // Query Hot Planner endpoint
    const hotRes = await request(app)
      .get('/api/v1/social/hot-planners')
      .set('Authorization', `Bearer ${explorerToken}`);
    expect(hotRes.status).toBe(200);
    const items = hotRes.body.data.items;
    expect(Array.isArray(items)).toBe(true);
    expect(items.length).toBeGreaterThanOrEqual(2);
    // Only PLAN posts should be returned
    expect(items.every((p) => p.postType === 'PLAN' && p.sharedPlan)).toBe(true);
    // Plan A has higher hotScore than Plan B
    const idxA = items.findIndex((p) => p.id === popularPlanPostId);
    const idxB = items.findIndex((p) => p.id === secondaryPlanPostId);
    expect(idxA).toBeGreaterThanOrEqual(0);
    expect(idxB).toBeGreaterThan(idxA);
    expect(items[idxA].hotScore).toBeGreaterThan(items[idxB].hotScore);
  });

  test('RED-PLANNER-02: POST /api/v1/social/posts/:postId/clone creates an editable Itinerary copy for the caller, increments cloneCount, and awards XP to the original planner', async () => {
    const cloneRes = await request(app)
      .post(`/api/v1/social/posts/${popularPlanPostId}/clone`)
      .set('Authorization', `Bearer ${explorerToken}`)
      .send({});

    expect(cloneRes.status).toBe(201);
    expect(cloneRes.body.success).toBe(true);
    expect(cloneRes.body.data.cloneCount).toBe(1);
    expect(cloneRes.body.data.authorXpAwarded).toBeGreaterThan(0);

    const clonedTrip = cloneRes.body.data.itinerary;
    expect(clonedTrip).toBeTruthy();
    expect(clonedTrip.title).toContain('Da Nang & Hoi An 3D2N Essentials');
    expect(clonedTrip.destinationCity).toBe('Da Nang');
    expect(Array.isArray(clonedTrip.days)).toBe(true);
    expect(clonedTrip.days.length).toBe(3);
    expect(clonedTrip.days[0].items.length).toBe(2);

    // Cloned itinerary must now appear in Explorer's own GET /api/v1/itineraries
    const myTripsRes = await request(app)
      .get('/api/v1/itineraries')
      .set('Authorization', `Bearer ${explorerToken}`);
    expect(myTripsRes.status).toBe(200);
    const myTrips = myTripsRes.body.data.itineraries || myTripsRes.body.data;
    expect(myTrips.some((t) => (t._id || t.id) === (clonedTrip._id || clonedTrip.id))).toBe(true);
  });
});
