const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const communityModels = require('../../../src/models/community.model');
const forumRepository = require('../../../src/repositories/forum.repository');
const feedRepository = require('../../../src/repositories/feed.repository');
const placeUgcRepository = require('../../../src/repositories/placeUgc.repository');
const supportRepository = require('../../../src/repositories/support.repository');

describe('Phase 2 TDD RED: MongoDB Atlas Persistence for Forum, TripMemories, PlaceUGC & Support', () => {
  const readyStateDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

  beforeEach(() => {
    Object.defineProperty(mongoose.connection, 'readyState', {
      configurable: true,
      get: () => 1,
    });
  });

  afterEach(() => {
    if (readyStateDescriptor) {
      Object.defineProperty(mongoose.connection, 'readyState', readyStateDescriptor);
    } else {
      delete mongoose.connection.readyState;
    }
    forumRepository.setModels(null, null);
    if (typeof feedRepository.setModel === 'function') feedRepository.setModel(null);
    if (typeof placeUgcRepository.setModels === 'function') placeUgcRepository.setModels(null, null);
    if (typeof supportRepository.setModel === 'function') supportRepository.setModel(null);
  });

  test('RED-MONGO-01: community.model.js defines TripMemoryModel, UgcPlaceModel, and SupportTicketModel', () => {
    const modelPath = path.resolve(__dirname, '../../../src/models/community.model.js');
    expect(fs.existsSync(modelPath)).toBe(true);
    expect(communityModels.TripMemoryModel).toBeDefined();
    expect(communityModels.UgcPlaceModel).toBeDefined();
    expect(communityModels.SupportTicketModel).toBeDefined();
  });

  test('RED-MONGO-02: ForumRepository persists questions and reports to Mongoose models when connected', async () => {
    const createdDocs = [];
    const mockQuestionModel = {
      create: jest.fn(async (doc) => {
        createdDocs.push(doc);
        return { toObject: () => doc };
      }),
      find: jest.fn(() => ({
        sort: () => ({
          lean: async () => createdDocs,
        }),
      })),
    };
    const mockReportModel = {
      create: jest.fn(async (doc) => ({ toObject: () => doc })),
      find: jest.fn(() => ({
        sort: () => ({
          lean: async () => [],
        }),
      })),
    };

    forumRepository.setModels(mockQuestionModel, mockReportModel);

    const q = await forumRepository.createQuestion({
      city: 'Da Nang',
      title: 'Best banh mi spot?',
      content: 'Looking for local favorites',
      tags: ['food'],
      authorId: 'u-1',
      authorName: 'Alice',
    });

    expect(mockQuestionModel.create).toHaveBeenCalled();
    expect(q.title).toBe('Best banh mi spot?');

    const list = await forumRepository.findQuestions({ city: 'Da Nang' });
    expect(mockQuestionModel.find).toHaveBeenCalled();
    expect(list.length).toBeGreaterThanOrEqual(1);
  });

  test('RED-MONGO-03: FeedRepository persists Trip Memories to TripMemoryModel when MongoDB is connected', async () => {
    expect(typeof feedRepository.setModel).toBe('function');
    const docs = [];
    const mockMemoryModel = {
      create: jest.fn(async (doc) => {
        docs.push(doc);
        return { toObject: () => doc };
      }),
      find: jest.fn(() => ({
        sort: () => ({
          lean: async () => docs,
        }),
      })),
      deleteOne: jest.fn(async () => ({ deletedCount: 1 })),
    };

    feedRepository.setModel(mockMemoryModel);
    await feedRepository.createMemory('trip-101', {
      authorId: 'u-1',
      note: 'Sunset at My Khe',
      lat: 16.06,
      lng: 108.24,
    });
    const list = await feedRepository.listMemories('trip-101');

    expect(mockMemoryModel.create).toHaveBeenCalled();
    expect(mockMemoryModel.find).toHaveBeenCalledWith({ tripId: 'trip-101' });
    expect(list.length).toBe(1);
  });

  test('RED-MONGO-04: PlaceUgcRepository & SupportRepository persist to MongoDB models when connected', async () => {
    expect(typeof placeUgcRepository.setModels).toBe('function');
    expect(typeof supportRepository.setModel).toBe('function');

    const mockUgcModel = {
      create: jest.fn(async (doc) => ({ toObject: () => doc })),
      find: jest.fn(() => ({
        sort: () => ({
          lean: async () => [],
        }),
      })),
    };
    const mockTicketModel = {
      create: jest.fn(async (doc) => ({ toObject: () => doc })),
      find: jest.fn(() => ({
        sort: () => ({
          lean: async () => [],
        }),
      })),
    };

    placeUgcRepository.setModels(mockUgcModel);
    supportRepository.setModel(mockTicketModel);

    await placeUgcRepository.createUgcPlace({
      name: 'Hidden Cafe Hoi An',
      city: 'Hoi An',
      category: 'Drinks',
      lat: 15.88,
      lng: 108.33,
    });
    await supportRepository.createTicket({
      userId: 'u-1',
      subject: 'Need flight invoice',
      message: 'Please send PDF',
    });

    expect(mockUgcModel.create).toHaveBeenCalled();
    expect(mockTicketModel.create).toHaveBeenCalled();
  });
});
