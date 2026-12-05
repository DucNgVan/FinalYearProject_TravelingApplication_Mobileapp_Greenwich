const express = require('express');
const forumController = require('../controllers/forum.controller');
const { authenticate, optionalAuthenticate } = require('../middlewares/auth.middleware');

const forumRouter = express.Router();
const moderationRouter = express.Router();

// Module 6: Verified Community Q&A Forum Endpoints
forumRouter.get('/questions', (req, res, next) => forumController.getQuestions(req, res, next));
forumRouter.post('/questions', optionalAuthenticate, (req, res, next) => forumController.createQuestion(req, res, next));
forumRouter.post('/questions/:questionId/answers', optionalAuthenticate, (req, res, next) =>
  forumController.addAnswer(req, res, next)
);
forumRouter.post('/questions/:questionId/answers/:answerId/upvote', optionalAuthenticate, (req, res, next) =>
  forumController.upvoteAnswer(req, res, next)
);
forumRouter.post('/reports', optionalAuthenticate, (req, res, next) => forumController.createReport(req, res, next));

// Module 7: Admin Content Moderation Queue Endpoints
moderationRouter.get('/reports', authenticate, (req, res, next) =>
  forumController.getModerationReports(req, res, next)
);
moderationRouter.patch('/reports/:reportId', authenticate, (req, res, next) =>
  forumController.resolveModerationReport(req, res, next)
);

module.exports = {
  forumRouter,
  moderationRouter,
};
