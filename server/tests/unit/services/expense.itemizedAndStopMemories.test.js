const request = require('supertest');
const app = require('../../../src/app');
const expenseService = require('../../../src/services/expense.service');
const { generateAccessToken } = require('../../../src/services/token.service');

describe('TD-106 Backend RED: Itemized Bill Splitting & Stop-Attached Squad Memories', () => {
  test('RED-BILL-BE-01: expenseService.calculateSplits supports itemized coffee/food bills (individual + shared dishes + proportional tax/tip) with zero remainder error', () => {
    // 3 friends at a cafe/restaurant:
    // - Minh: Matcha Latte (65,000)
    // - Linh: Iced Coffee (35,000)
    // - Shared by Minh, Linh, Huy: Fruit Plate (120,000 -> 40,000 each)
    // Subtotal = 220,000; Service/Tax = 22,000 (10%) -> Grand Total = 242,000
    // Expected shares:
    //   Minh: 105,000 + 10,500 = 115,500
    //   Linh:  75,000 +  7,500 =  82,500
    //   Huy:   40,000 +  4,000 =  44,000
    // Sum = 242,000 exactly!
    const splits = expenseService.calculateSplits({
      amount: 242000,
      splitStrategy: 'itemized',
      items: [
        { name: 'Matcha Latte', price: 65000, assignedTo: ['u-minh'] },
        { name: 'Iced Coffee', price: 35000, assignedTo: ['u-linh'] },
        { name: 'Shared Fruit Plate', price: 120000, assignedTo: ['u-minh', 'u-linh', 'u-huy'] },
      ],
      taxTipAmount: 22000,
    });

    const byUser = Object.fromEntries(splits.map((s) => [s.userId, s.splitAmount]));
    expect(byUser['u-minh']).toBe(115500);
    expect(byUser['u-linh']).toBe(82500);
    expect(byUser['u-huy']).toBe(44000);
    expect(splits.reduce((sum, s) => sum + s.splitAmount, 0)).toBe(242000);
  });

  test('RED-MEM-STOP-BE-01: POST /api/v1/trips/:tripId/memories persists stopId & dayNumber and allows BOTH trip OWNER and invited squad MEMBER to attach photos privately', async () => {
    const ownerToken = generateAccessToken({
      userId: 'u-owner-stop',
      email: 'owner.stop@nomadix.app',
      role: 'traveler',
    });
    const memberToken = generateAccessToken({
      userId: 'u-member-stop',
      email: 'member.stop@nomadix.app',
      role: 'traveler',
    });

    const tripId = `trip-stop-mem-${Date.now()}`;

    // Owner attaches photo directly to stop-1 on Day 1
    const ownerRes = await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        stopId: 'stop-hanoi-1',
        dayNumber: 1,
        locationName: 'Hoan Kiem Lake',
        city: 'Ha Noi',
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/owner-lake.jpg',
        note: 'Morning walk around the lake',
      });

    expect(ownerRes.status).toBe(201);
    expect(ownerRes.body.data.stopId).toBe('stop-hanoi-1');
    expect(ownerRes.body.data.dayNumber).toBe(1);
    expect(ownerRes.body.data.visibility).toBe('PRIVATE');
    expect(ownerRes.body.data.allowAnonymousPoiPhoto).toBe(false);

    // Squad member attaches photo to the SAME stop-1
    const memberRes = await request(app)
      .post(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        stopId: 'stop-hanoi-1',
        dayNumber: 1,
        locationName: 'Hoan Kiem Lake',
        city: 'Ha Noi',
        photoUri: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/social/member-lake.jpg',
        note: 'Egg coffee view from member',
      });

    expect(memberRes.status).toBe(201);
    expect(memberRes.body.data.stopId).toBe('stop-hanoi-1');
    expect(memberRes.body.data.authorId).toBe('u-member-stop');

    const listRes = await request(app)
      .get(`/api/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${memberToken}`);

    expect(listRes.status).toBe(200);
    const stopPhotos = (listRes.body.data || []).filter((m) => m.stopId === 'stop-hanoi-1');
    expect(stopPhotos.length).toBe(2);
  });
});
