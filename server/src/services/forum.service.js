const forumRepository = require('../repositories/forum.repository');
const chatSocket = require('../realtime/chat.socket');

class ForumService {
  async listQuestions(filters = {}) {
    return await forumRepository.findQuestions(filters);
  }

  async createQuestion({ city, title, content, tags, authorId, authorName }) {
    if (!city || !title || !title.trim()) {
      const err = new Error('City and question title are required');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    return await forumRepository.createQuestion({
      city,
      title,
      content,
      tags,
      authorId,
      authorName,
    });
  }

  async addAnswer({ questionId, authorId, authorName, content, isVerifiedLocalGuide }) {
    if (!content || !content.trim()) {
      const err = new Error('Answer content is required');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const answer = await forumRepository.addAnswer(questionId, {
      authorId,
      authorName,
      content,
      isVerifiedLocalGuide,
    });

    if (!answer) {
      const err = new Error('Question not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    return answer;
  }

  async upvoteAnswer({ questionId, answerId, userId }) {
    const answer = await forumRepository.upvoteAnswer(questionId, answerId, userId);
    if (!answer) {
      const err = new Error('Question or answer not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    return answer;
  }

  async reportContent({ targetType, targetId, reason, details, reporterId, reporterName }) {
    if (!targetType || !targetId || !reason) {
      const err = new Error('targetType, targetId, and reason are required');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const created = await forumRepository.createReport({
      targetType,
      targetId,
      reason,
      details,
      reporterId,
      reporterName,
    });
    try {
      chatSocket.emitAdminReportUpdate({ ...created, source: 'FORUM' }, 'REPORT_CREATED');
    } catch (_) {}
    return created;
  }

  async listModerationReports(filters = {}) {
    return await forumRepository.findReports(filters);
  }

  async resolveModerationReport({ reportId, moderatorId, action, moderatorNote }) {
    if (!['REMOVE_CONTENT', 'DISMISS'].includes(action)) {
      const err = new Error('Invalid moderation action');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const updated = await forumRepository.resolveReport(reportId, {
      moderatorId,
      action,
      moderatorNote,
    });

    if (!updated) {
      const err = new Error('Moderation report not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    try {
      chatSocket.emitAdminReportUpdate({ ...updated, source: 'FORUM' }, 'REPORT_RESOLVED');
    } catch (_) {}

    return updated;
  }
}

module.exports = new ForumService();
