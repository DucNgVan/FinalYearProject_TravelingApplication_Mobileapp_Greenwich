const crypto = require('crypto');
const mongoose = require('mongoose');

function logMongoWarn(op, err) {
  if (process.env.NODE_ENV !== 'test') {
    console.warn(`[ForumRepository] MongoDB ${op} failed, falling back to memory:`, err.message);
  }
}

class ForumRepository {
  constructor() {
    this.questionModel = null;
    this.reportModel = null;
    this.questions = [];
    this.reports = [];
  }

  setModels(questionModel, reportModel) {
    this.questionModel = questionModel || null;
    this.reportModel = reportModel || null;
  }

  isMongoReady(model) {
    return Boolean(model && mongoose.connection && mongoose.connection.readyState === 1);
  }

  async findQuestions({ city, search } = {}) {
    if (this.isMongoReady(this.questionModel)) {
      try {
        const filter = { isHidden: { $ne: true } };
        if (city && city.toLowerCase() !== 'all') {
          filter.city = new RegExp(`^${city.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
        }
        if (search && search.trim()) {
          const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
          filter.$or = [{ title: rx }, { content: rx }];
        }
        const docs = await this.questionModel.find(filter).sort({ createdAt: -1 }).lean();
        return docs.map((q) => ({
          ...q,
          id: q.id || String(q._id),
          answers: (q.answers || []).filter((a) => !a.isHidden),
        }));
      } catch (err) {
        logMongoWarn('findQuestions', err);
      }
    }

    let list = this.questions.filter((q) => !q.isHidden);

    if (city && city.toLowerCase() !== 'all') {
      const normCity = city.trim().toLowerCase();
      list = list.filter((q) => q.city.toLowerCase() === normCity);
    }

    if (search && search.trim()) {
      const kw = search.trim().toLowerCase();
      list = list.filter(
        (q) =>
          q.title.toLowerCase().includes(kw) ||
          (q.content || '').toLowerCase().includes(kw)
      );
    }

    return list.map((q) => ({
      ...q,
      answers: (q.answers || []).filter((a) => !a.isHidden),
    }));
  }

  async findQuestionById(id) {
    if (this.isMongoReady(this.questionModel)) {
      try {
        const doc = await this.questionModel.findOne({ $or: [{ id }, { _id: id }] }).lean();
        if (doc) return { ...doc, id: doc.id || String(doc._id) };
      } catch (err) {
        logMongoWarn('findQuestionById', err);
      }
    }
    return this.questions.find((q) => q.id === id) || null;
  }

  async createQuestion({ city, title, content, tags, authorId, authorName }) {
    const newQuestion = {
      id: `q-${crypto.randomUUID().slice(0, 8)}`,
      city: city.trim(),
      title: title.trim(),
      content: (content || '').trim(),
      tags: Array.isArray(tags) ? tags : [],
      authorId,
      authorName: authorName || 'Nomad Explorer',
      answers: [],
      isHidden: false,
      createdAt: new Date().toISOString(),
    };

    if (this.isMongoReady(this.questionModel)) {
      try {
        const created = await this.questionModel.create(newQuestion);
        const obj = created.toObject();
        return { ...obj, id: obj.id || String(obj._id) };
      } catch (err) {
        logMongoWarn('createQuestion', err);
      }
    }

    this.questions.unshift(newQuestion);
    return newQuestion;
  }

  async addAnswer(questionId, { authorId, authorName, content, isVerifiedLocalGuide }) {
    const newAnswer = {
      id: `ans-${crypto.randomUUID().slice(0, 8)}`,
      authorId,
      authorName: authorName || 'Traveler',
      content: content.trim(),
      isVerifiedLocalGuide: Boolean(isVerifiedLocalGuide),
      upvotes: 0,
      upvotedBy: [],
      isHidden: false,
      createdAt: new Date().toISOString(),
    };

    if (this.isMongoReady(this.questionModel)) {
      try {
        const updated = await this.questionModel.findOneAndUpdate(
          { id: questionId },
          { $push: { answers: newAnswer } },
          { new: true }
        );
        if (updated) return newAnswer;
      } catch (err) {
        logMongoWarn('addAnswer', err);
      }
    }

    const question = await this.findQuestionById(questionId);
    if (!question) return null;
    question.answers.push(newAnswer);
    return newAnswer;
  }

  async upvoteAnswer(questionId, answerId, userId) {
    if (this.isMongoReady(this.questionModel)) {
      try {
        const doc = await this.questionModel.findOne({ id: questionId });
        if (doc) {
          const answer = (doc.answers || []).find((a) => a.id === answerId);
          if (!answer) return null;
          if (!answer.upvotedBy.includes(userId)) {
            answer.upvotedBy.push(userId);
            answer.upvotes += 1;
            await doc.save();
          }
          return answer.toObject ? answer.toObject() : answer;
        }
      } catch (err) {
        logMongoWarn('upvoteAnswer', err);
      }
    }

    const question = await this.findQuestionById(questionId);
    if (!question) return null;
    const answer = (question.answers || []).find((a) => a.id === answerId);
    if (!answer) return null;
    if (!answer.upvotedBy.includes(userId)) {
      answer.upvotedBy.push(userId);
      answer.upvotes += 1;
    }
    return answer;
  }

  async createReport({ targetType, targetId, reason, details, reporterId, reporterName }) {
    const report = {
      id: `rep-${crypto.randomUUID().slice(0, 8)}`,
      targetType,
      targetId,
      reason,
      details: details || '',
      reporterId,
      reporterName: reporterName || 'Community Member',
      status: 'PENDING',
      moderatorId: null,
      moderatorNote: '',
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    };

    if (this.isMongoReady(this.reportModel)) {
      try {
        const created = await this.reportModel.create(report);
        const obj = created.toObject();
        return { ...obj, id: obj.id || String(obj._id) };
      } catch (err) {
        logMongoWarn('createReport', err);
      }
    }

    this.reports.unshift(report);
    return report;
  }

  async findReports({ status } = {}) {
    if (this.isMongoReady(this.reportModel)) {
      try {
        const filter = status ? { status } : {};
        const docs = await this.reportModel.find(filter).sort({ createdAt: -1 }).lean();
        return docs.map((r) => ({ ...r, id: r.id || String(r._id) }));
      } catch (err) {
        logMongoWarn('findReports', err);
      }
    }

    if (status) {
      return this.reports.filter((r) => r.status === status);
    }
    return [...this.reports];
  }

  async resolveReport(reportId, { moderatorId, action, moderatorNote }) {
    const nextStatus = action === 'REMOVE_CONTENT' ? 'RESOLVED_REMOVED' : 'RESOLVED_DISMISSED';
    const resolvedAt = new Date().toISOString();

    if (this.isMongoReady(this.reportModel)) {
      try {
        const rep = await this.reportModel.findOneAndUpdate(
          { id: reportId },
          {
            $set: {
              status: nextStatus,
              moderatorId: moderatorId || 'admin',
              moderatorNote: moderatorNote || '',
              resolvedAt,
            },
          },
          { new: true }
        );
        if (rep) {
          if (action === 'REMOVE_CONTENT' && this.isMongoReady(this.questionModel)) {
            if (rep.targetType === 'QUESTION') {
              await this.questionModel.updateOne({ id: rep.targetId }, { $set: { isHidden: true } });
            } else if (rep.targetType === 'ANSWER') {
              await this.questionModel.updateOne(
                { 'answers.id': rep.targetId },
                { $set: { 'answers.$.isHidden': true } }
              );
            }
          }
          return rep.toObject();
        }
      } catch (err) {
        logMongoWarn('resolveReport', err);
      }
    }

    const report = this.reports.find((r) => r.id === reportId);
    if (!report) return null;

    if (action === 'REMOVE_CONTENT') {
      report.status = 'RESOLVED_REMOVED';
      if (report.targetType === 'QUESTION') {
        const q = this.questions.find((item) => item.id === report.targetId);
        if (q) q.isHidden = true;
      } else if (report.targetType === 'ANSWER') {
        this.questions.forEach((q) => {
          const ans = (q.answers || []).find((a) => a.id === report.targetId);
          if (ans) ans.isHidden = true;
        });
      }
    } else {
      report.status = 'RESOLVED_DISMISSED';
    }

    report.moderatorId = moderatorId || 'admin';
    report.moderatorNote = moderatorNote || '';
    report.resolvedAt = resolvedAt;
    return report;
  }
}

module.exports = new ForumRepository();
