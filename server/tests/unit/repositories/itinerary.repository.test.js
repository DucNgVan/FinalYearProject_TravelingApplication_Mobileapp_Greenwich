const itineraryRepository = require('../../../src/repositories/itinerary.repository');
const ItineraryModel = require('../../../src/models/itinerary.model');
const mongoose = require('mongoose');

describe('Unit Test: ItineraryRepository with Mock Mongoose Model', () => {
  const mockTripDoc = {
    _id: 'mock-trip-id',
    title: 'Da Nang Trip',
    toObject: () => ({ id: 'mock-trip-id', title: 'Da Nang Trip' }),
  };

  const mockModel = {
    create: jest.fn().mockResolvedValue(mockTripDoc),
    findById: jest.fn().mockResolvedValue(mockTripDoc),
    find: jest.fn().mockResolvedValue([mockTripDoc]),
    findByIdAndUpdate: jest.fn().mockResolvedValue(mockTripDoc),
    findByIdAndDelete: jest.fn().mockResolvedValue(true),
  };

  const ItineraryRepositoryClass = itineraryRepository.constructor;
  const repoWithModel = new ItineraryRepositoryClass(mockModel);

  test('should call model methods when model is provided', async () => {
    const created = await repoWithModel.create({ title: 'Da Nang Trip' });
    expect(mockModel.create).toHaveBeenCalled();
    expect(created.title).toBe('Da Nang Trip');

    const found = await repoWithModel.findById('mock-trip-id');
    expect(mockModel.findById).toHaveBeenCalled();
    expect(found.id).toBe('mock-trip-id');

    const list = await repoWithModel.findByUser('user-1');
    expect(mockModel.find).toHaveBeenCalled();
    expect(list).toHaveLength(1);

    const updated = await repoWithModel.update('mock-trip-id', { title: 'Updated' });
    expect(mockModel.findByIdAndUpdate).toHaveBeenCalled();
    expect(updated).toBeDefined();

    const deleted = await repoWithModel.delete('mock-trip-id');
    expect(mockModel.findByIdAndDelete).toHaveBeenCalled();
    expect(deleted).toBe(true);
  });

  test('should fallback to memory store if model throws an error', async () => {
    const mockFailingModel = {
      findById: jest.fn().mockRejectedValue(new Error('Mongo disconnected')),
      find: jest.fn().mockRejectedValue(new Error('Mongo disconnected')),
      create: jest.fn().mockRejectedValue(new Error('Mongo disconnected')),
      findByIdAndUpdate: jest.fn().mockRejectedValue(new Error('Mongo disconnected')),
      findByIdAndDelete: jest.fn().mockRejectedValue(new Error('Mongo disconnected')),
    };

    const repoFailing = new ItineraryRepositoryClass(mockFailingModel);
    const created = await repoFailing.create({ title: 'Fallback Trip' });
    expect(created.title).toBe('Fallback Trip');

    const found = await repoFailing.findById(created.id);
    expect(found).toBeDefined();
    expect(found.title).toBe('Fallback Trip');

    const updated = await repoFailing.update(created.id, { title: 'Updated Fallback' });
    expect(updated.title).toBe('Updated Fallback');

    const deleted = await repoFailing.delete(created.id);
    expect(deleted).toBe(true);
  });

  test('RED-ITIN-MONGO-01: create() never passes invalid UUID _id to Mongoose, passes real ItineraryModel validation with empty address & aiAgentMeta, and normalizes string id', async () => {
    let passedToCreate = null;
    const realObjectId = new mongoose.Types.ObjectId();

    const validatingModel = {
      create: jest.fn().mockImplementation(async (payload) => {
        passedToCreate = payload;
        // Run REAL Mongoose schema casting & validation (catches CastError on _id & ValidationError on location.address!)
        const doc = new ItineraryModel(payload);
        const validationErr = doc.validateSync();
        if (validationErr) {
          throw validationErr;
        }
        return {
          ...doc.toObject(),
          _id: realObjectId,
          toObject: () => ({ ...doc.toObject(), _id: realObjectId }),
        };
      }),
      find: jest.fn().mockResolvedValue([
        {
          _id: realObjectId,
          toObject: () => ({
            _id: realObjectId,
            title: 'Da Nang Multi-Agent Trip',
            destinationCity: 'Da Nang',
            aiAgentMeta: { source: 'MULTI_AGENT_AI', critiquePassed: true },
          }),
        },
      ]),
    };

    const repo = new ItineraryRepositoryClass(validatingModel);
    const created = await repo.create({
      title: 'Da Nang Multi-Agent Trip',
      destinationCity: 'Da Nang',
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      totalDays: 3,
      collaborators: [{ userId: 'user-123', role: 'OWNER', status: 'ACCEPTED' }],
      days: [
        {
          dayNumber: 1,
          dayIndex: 1,
          date: 'Day 1',
          items: [
            {
              id: 'spot-1',
              name: 'Dragon Bridge',
              location: {
                name: 'Dragon Bridge',
                address: '',
                coordinates: { lat: 16.0611, lng: 108.2273 },
              },
            },
          ],
        },
      ],
      aiAgentMeta: { source: 'MULTI_AGENT_AI', critiquePassed: true },
    });

    expect(validatingModel.create).toHaveBeenCalledTimes(1);
    // Must NOT pass a 36-char UUID string as _id to Mongoose ObjectId schema
    expect(passedToCreate._id).toBeUndefined();
    // Returned object MUST come from MongoDB (with realObjectId), NOT silent RAM fallback!
    expect(created.id).toBe(String(realObjectId));
    expect(created.aiAgentMeta).toEqual(
      expect.objectContaining({ source: 'MULTI_AGENT_AI', critiquePassed: true })
    );

    const fetched = await repo.findByUser('user-123');
    expect(fetched).toHaveLength(1);
    expect(fetched[0].id).toBe(String(realObjectId));
  });
});
