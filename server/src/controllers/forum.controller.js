const forumService = require('../services/forum.service');

class ForumController {
  async getQuestions(req, res, next) {
    try {
      const { city, search } = req.query;
      const questions = await forumService.listQuestions({ city, search });
      res.status(200).json({
        success: true,
        data: { questions },
      });
    } catch (err) {
      next(err);
    }
  }

  async createQuestion(req, res, next) {
    try {
      const question = await forumService.createQuestion({
        ...req.body,
        authorId: req.user?.userId || 'guest',
        authorName: req.body.authorName || req.user?.fullName || req.user?.email || 'Nomad Explorer',
      });
      res.status(201).json({
        success: true,
        data: { question },
      });
    } catch (err) {
      next(err);
    }
  }

  async addAnswer(req, res, next) {
    try {
      const { questionId } = req.params;
      const answer = await forumService.addAnswer({
        questionId,
        authorId: req.user?.userId || 'guest',
        authorName: req.body.authorName || req.user?.fullName || req.user?.email || 'Traveler',
        content: req.body.content,
        isVerifiedLocalGuide: Boolean(req.body.isVerifiedLocalGuide || req.user?.isVerifiedLocal),
      });
      res.status(201).json({
        success: true,
        data: { answer },
      });
    } catch (err) {
      next(err);
    }
  }

  async upvoteAnswer(req, res, next) {
    try {
      const { questionId, answerId } = req.params;
      const answer = await forumService.upvoteAnswer({
        questionId,
        answerId,
        userId: req.user?.userId || 'guest',
      });
      res.status(200).json({
        success: true,
        data: { answer },
      });
    } catch (err) {
      next(err);
    }
  }

  async createReport(req, res, next) {
    try {
      const report = await forumService.reportContent({
        ...req.body,
        reporterId: req.user?.userId || 'guest',
        reporterName: req.user?.fullName || req.user?.email || 'Community Member',
      });
      res.status(201).json({
        success: true,
        data: { report },
      });
    } catch (err) {
      next(err);
    }
  }

  async getModerationReports(req, res, next) {
    try {
      const reports = await forumService.listModerationReports({ status: req.query.status });
      res.status(200).json({
        success: true,
        data: { reports },
      });
    } catch (err) {
      next(err);
    }
  }

  async resolveModerationReport(req, res, next) {
    try {
      const { reportId } = req.params;
      const report = await forumService.resolveModerationReport({
        reportId,
        moderatorId: req.user?.userId || 'admin',
        action: req.body.action,
        moderatorNote: req.body.moderatorNote,
      });
      res.status(200).json({
        success: true,
        data: { report },
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new ForumController();
