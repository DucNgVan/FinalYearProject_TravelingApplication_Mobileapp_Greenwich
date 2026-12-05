const crypto = require('crypto');

class ForumRepository {
  constructor() {
    this.questionModel = null;
    this.reportModel = null;
    this.questions = [];
    this.reports = [];
  }

  setModels(questionModel, reportModel) {
    this.questionModel = questionModel;
    this.reportModel = reportModel;
  }

  async findQuestions({ city, search } = {}) {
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
    this.questions.unshift(newQuestion);
    return newQuestion;
  }

  async addAnswer(questionId, { authorId, authorName, content, isVerifiedLocalGuide }) {
    const question = await this.findQuestionById(questionId);
    if (!question) return null;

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
    question.answers.push(newAnswer);
    return newAnswer;
  }

  async upvoteAnswer(questionId, answerId, userId) {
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
    this.reports.unshift(report);
    return report;
  }

  async findReports({ status } = {}) {
    if (status) {
      return this.reports.filter((r) => r.status === status);
    }
    return [...this.reports];
  }

  async resolveReport(reportId, { moderatorId, action, moderatorNote }) {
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
    report.resolvedAt = new Date().toISOString();
    return report;
  }
}

module.exports = new ForumRepository();
