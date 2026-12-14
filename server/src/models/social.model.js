const mongoose = require('mongoose');

const MediaSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    mediaType: { type: String, enum: ['IMAGE', 'VIDEO'], default: 'IMAGE' },
    width: { type: Number, default: 1080 },
    height: { type: Number, default: 1350 },
    exifStripped: { type: Boolean, default: true },
  },
  { _id: false }
);

const CommentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    body: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { _id: false }
);

const SocialPostSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    authorId: { type: String, required: true, index: true },
    authorName: { type: String, required: true },
    authorAvatar: { type: String, default: 'NT' },
    isKol: { type: Boolean, default: false },
    postType: {
      type: String,
      enum: ['MOMENT', 'PLAN'],
      default: 'MOMENT',
      index: true,
    },
    sharedPlan: { type: mongoose.Schema.Types.Mixed, default: null },
    clonedBy: { type: [String], default: [] },
    cloneCount: { type: Number, default: 0 },
    caption: { type: String, required: true },
    category: {
      type: String,
      enum: ['Food', 'Sights', 'Stay', 'Adventure', 'Drinks', 'Restaurant'],
      default: 'Sights',
      index: true,
    },
    rating: { type: Number, default: null },
    privacy: {
      type: String,
      enum: ['PUBLIC', 'FRIENDS_ONLY', 'PRIVATE'],
      default: 'PUBLIC',
      index: true,
    },
    city: { type: String, default: 'Đà Nẵng', index: true },
    placeName: { type: String, default: 'Việt Nam' },
    placeId: { type: String, default: null },
    lat: { type: Number, default: 16.0678 },
    lng: { type: Number, default: 108.2208 },
    geoLocation: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [108.2208, 16.0678] }, // [lng, lat]
    },
    media: { type: [MediaSchema], default: [] },
    likedBy: { type: [String], default: [] },
    bookmarkedBy: { type: [String], default: [] },
    comments: { type: [CommentSchema], default: [] },
    createdAt: { type: String, required: true, index: true },
  },
  { versionKey: false }
);

SocialPostSchema.index({ geoLocation: '2dsphere' });
SocialPostSchema.index({ createdAt: -1, id: -1 });

const SocialFriendshipSchema = new mongoose.Schema(
  {
    pairKey: { type: String, required: true, unique: true, index: true },
    userLowId: { type: String, required: true, index: true },
    userHighId: { type: String, required: true, index: true },
    requesterId: { type: String, required: true },
    blockedById: { type: String, default: null },
    status: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'DECLINED', 'BLOCKED'],
      required: true,
      index: true,
    },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const MessageSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    conversationId: { type: String, required: true },
    senderId: { type: String, required: true },
    senderName: { type: String, default: 'Traveler' },
    senderAvatarUrl: { type: String, default: null },
    type: {
      type: String,
      enum: ['TEXT', 'IMAGE', 'VIDEO', 'LOCATION', 'LOCATION_CARD', 'POST_CARD'],
      default: 'TEXT',
    },
    content: { type: String, default: '' },
    attachment: { type: mongoose.Schema.Types.Mixed, default: null },
    readBy: { type: [String], default: [] },
    createdAt: { type: String, required: true },
  },
  { _id: false }
);

const SocialConversationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    isGroup: { type: Boolean, default: false },
    title: { type: String, default: 'Direct Chat' },
    tripId: { type: String, default: null },
    participants: { type: [String], required: true, index: true },
    adminIds: { type: [String], default: [] },
    participantNames: { type: mongoose.Schema.Types.Mixed, default: {} },
    messages: { type: [MessageSchema], default: [] },
    readBy: { type: [String], default: [] },
    lastMessageAt: { type: String, required: true, index: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const SocialReportSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    reporterId: { type: String, required: true },
    targetType: {
      type: String,
      enum: ['POST', 'COMMENT', 'USER', 'CONVERSATION', 'MESSAGE', 'BLUEPRINT'],
      required: true,
    },
    targetId: { type: String, required: true },
    targetUserId: { type: String, default: null },
    reason: { type: String, required: true },
    details: { type: String, default: '' },
    status: { type: String, default: 'PENDING_REVIEW' },
    action: { type: String, default: null },
    resolutionNote: { type: String, default: '' },
    resolvedBy: { type: String, default: null },
    resolvedAt: { type: String, default: null },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const SocialSanctionSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    socialBanned: { type: Boolean, default: false },
    accountSuspended: { type: Boolean, default: false },
    reason: { type: String, default: '' },
    updatedBy: { type: String, default: null },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const SocialPostModel =
  mongoose.models.SocialPost || mongoose.model('SocialPost', SocialPostSchema);
const SocialFriendshipModel =
  mongoose.models.SocialFriendship || mongoose.model('SocialFriendship', SocialFriendshipSchema);
const SocialConversationModel =
  mongoose.models.SocialConversation ||
  mongoose.model('SocialConversation', SocialConversationSchema);
const SocialReportModel =
  mongoose.models.SocialReport || mongoose.model('SocialReport', SocialReportSchema);
const SocialSanctionModel =
  mongoose.models.SocialSanction || mongoose.model('SocialSanction', SocialSanctionSchema);

module.exports = {
  SocialPostModel,
  SocialFriendshipModel,
  SocialConversationModel,
  SocialReportModel,
  SocialSanctionModel,
};
