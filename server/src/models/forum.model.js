const mongoose = require('mongoose');

const answerSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    authorId: { type: String, required: true },
    authorName: { type: String, default: 'Traveler' },
    content: { type: String, required: true },
    isVerifiedLocalGuide: { type: Boolean, default: false },
    upvotes: { type: Number, default: 0 },
    upvotedBy: { type: [String], default: [] },
    isHidden: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const forumQuestionSchema = new mongoose.Schema(
  {
    city: { type: String, required: true, index: true },
    title: { type: String, required: true },
    content: { type: String, default: '' },
    tags: { type: [String], default: [] },
    authorId: { type: String, required: true },
    authorName: { type: String, default: 'Nomad Explorer' },
    answers: { type: [answerSchema], default: [] },
    isHidden: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const moderationReportSchema = new mongoose.Schema(
  {
    targetType: { type: String, enum: ['QUESTION', 'ANSWER'], required: true },
    targetId: { type: String, required: true },
    reason: { type: String, required: true },
    details: { type: String, default: '' },
    reporterId: { type: String, required: true },
    reporterName: { type: String, default: 'Community Member' },
    status: {
      type: String,
      enum: ['PENDING', 'RESOLVED_REMOVED', 'RESOLVED_DISMISSED'],
      default: 'PENDING',
    },
    moderatorId: { type: String, default: null },
    moderatorNote: { type: String, default: '' },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const ForumQuestionModel =
  mongoose.models.ForumQuestion || mongoose.model('ForumQuestion', forumQuestionSchema);
const ModerationReportModel =
  mongoose.models.ModerationReport || mongoose.model('ModerationReport', moderationReportSchema);

module.exports = {
  ForumQuestionModel,
  ModerationReportModel,
};
