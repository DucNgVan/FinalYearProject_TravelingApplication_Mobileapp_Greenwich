const mongoose = require('mongoose');

const TripMemorySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    tripId: { type: String, required: true, index: true },
    stopId: { type: String, default: null, index: true },
    dayNumber: { type: Number, default: null },
    authorId: { type: String, required: true, index: true },
    authorName: { type: String, default: 'Nomadix Explorer' },
    photoUri: { type: String, default: null },
    note: { type: String, default: '' },
    locationName: { type: String, default: 'Pinned GPS Location' },
    city: { type: String, default: '' },
    category: { type: String, default: 'Sights' },
    address: { type: String, default: '' },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    visibility: {
      type: String,
      enum: ['PRIVATE', 'PUBLIC_BLUEPRINT'],
      default: 'PRIVATE',
      index: true,
    },
    allowAnonymousPoiPhoto: { type: Boolean, default: false },
    poiVerifiedAt: { type: String, default: null },
    createdAt: { type: String, required: true, index: true },
  },
  { versionKey: false }
);

const UgcPlaceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    city: { type: String, required: true, index: true },
    category: { type: String, default: 'Sights', index: true },
    address: { type: String, default: '' },
    lat: { type: Number, default: 0 },
    lng: { type: Number, default: 0 },
    geoLocation: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [108.2208, 16.0678] },
    },
    rating: { type: Number, default: 4.8 },
    openingHours: { type: String, default: 'Community verified' },
    signatureDishes: { type: [String], default: [] },
    authorName: { type: String, default: 'Anonymous Verified Traveler' },
    checkInCount: { type: Number, default: 1 },
    lastVerifiedAt: { type: String, default: null },
    verifiedPhotoCount: { type: Number, default: 0 },
    verifiedPhotos: { type: [mongoose.Schema.Types.Mixed], default: [] },
    source: {
      type: String,
      enum: ['COMMUNITY_UGC', 'ON_DEMAND_CACHED'],
      default: 'COMMUNITY_UGC',
      index: true,
    },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);
UgcPlaceSchema.index({ geoLocation: '2dsphere' });

const SupportMessageSubSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    ticketId: { type: String, required: true },
    senderRole: { type: String, default: 'USER' },
    senderName: { type: String, default: 'User' },
    message: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { _id: false }
);

const SupportTicketSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    ticketNumber: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, default: 'Valued Traveler' },
    userEmail: { type: String, default: 'traveler@nomadix.app' },
    subject: { type: String, required: true },
    category: { type: String, default: 'GENERAL' },
    priority: { type: String, default: 'MEDIUM' },
    status: { type: String, default: 'OPEN', index: true },
    bookingRef: { type: String, default: null },
    bookingSummary: { type: String, default: null },
    refundAmount: { type: Number, default: 0 },
    refundStatus: { type: String, default: 'NONE' },
    assignedAgent: { type: String, default: null },
    resolutionNotes: { type: String, default: null },
    messages: { type: [SupportMessageSubSchema], default: [] },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const UserGamificationBadgeSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    badgeId: { type: String, required: true },
    name: { type: String, required: true },
    type: {
      type: String,
      enum: ['LEVEL', 'CITY', 'LANDMARK'],
      default: 'CITY',
      index: true,
    },
    city: { type: String, default: null },
    badgeTier: { type: String, default: 'EXPLORER' },
    minLevel: { type: Number, default: null },
    tripId: { type: String, default: null },
    unlockedAt: { type: String, required: true },
  },
  { versionKey: false }
);
UserGamificationBadgeSchema.index({ userId: 1, badgeId: 1 }, { unique: true });

const UserNotificationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: ['CHAT', 'FLIGHT', 'HOTEL', 'TRIP', 'SUPPORT', 'REPORT', 'EXPENSE', 'SETTLEMENT', 'INFO'],
      default: 'INFO',
      index: true,
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    read: { type: Boolean, default: false, index: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    createdAt: { type: String, required: true, index: true },
  },
  { versionKey: false }
);

const UserPushTokenSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    token: { type: String, required: true, unique: true, index: true },
    platform: { type: String, enum: ['ios', 'android', 'web', 'unknown'], default: 'unknown' },
    deviceName: { type: String, default: '' },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const TripMemoryModel =
  mongoose.models.TripMemory || mongoose.model('TripMemory', TripMemorySchema);
const UgcPlaceModel =
  mongoose.models.UgcPlace || mongoose.model('UgcPlace', UgcPlaceSchema);
const SupportTicketModel =
  mongoose.models.SupportTicket || mongoose.model('SupportTicket', SupportTicketSchema);
const UserGamificationBadgeModel =
  mongoose.models.UserGamificationBadge ||
  mongoose.model('UserGamificationBadge', UserGamificationBadgeSchema);
const UserNotificationModel =
  mongoose.models.UserNotification ||
  mongoose.model('UserNotification', UserNotificationSchema);
const UserPushTokenModel =
  mongoose.models.UserPushToken ||
  mongoose.model('UserPushToken', UserPushTokenSchema);

module.exports = {
  TripMemoryModel,
  UgcPlaceModel,
  SupportTicketModel,
  UserGamificationBadgeModel,
  UserNotificationModel,
  UserPushTokenModel,
};
