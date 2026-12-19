const express = require('express');
const router = express.Router();
const supportController = require('../controllers/support.controller');
const { authenticate, optionalAuthenticate } = require('../middlewares/auth.middleware');

// Tier-0 Knowledge Base & Tier-1 RAG AI Support Chatbox endpoints
router.get('/kb', (req, res, next) => {
  supportController.getKnowledgeBase(req, res, next);
});

router.post('/ai-chat', optionalAuthenticate, (req, res, next) => {
  supportController.aiChat(req, res, next);
});

router.post('/triage/deflected', optionalAuthenticate, (req, res, next) => {
  supportController.recordDeflection(req, res, next);
});

// Customer ticket endpoints (supports both authenticated travelers and booking-PIN guest inquiries)
router.post('/tickets', optionalAuthenticate, (req, res, next) => {
  supportController.createTicket(req, res, next);
});

router.get('/tickets/my', optionalAuthenticate, (req, res, next) => {
  supportController.getMyTickets(req, res, next);
});

router.get('/tickets/:id', optionalAuthenticate, (req, res, next) => {
  supportController.getTicketDetails(req, res, next);
});

router.post('/tickets/:id/messages', optionalAuthenticate, (req, res, next) => {
  supportController.addMessage(req, res, next);
});

// Admin Agent Console endpoints
router.post('/admin/session', (req, res, next) => {
  supportController.createAdminSession(req, res, next);
});

router.get('/admin/tickets', authenticate, (req, res, next) => {
  supportController.getAdminTickets(req, res, next);
});

router.patch('/admin/tickets/:id/status', authenticate, (req, res, next) => {
  supportController.updateTicketStatus(req, res, next);
});

router.post('/admin/tickets/:id/refund', authenticate, (req, res, next) => {
  supportController.approveRefund(req, res, next);
});

router.get('/admin/stats', authenticate, (req, res, next) => {
  supportController.getAdminStats(req, res, next);
});

router.get('/admin/bookings', authenticate, (req, res, next) => {
  supportController.listAdminBookings(req, res, next);
});

router.get('/admin/bookings/:refOrId', authenticate, (req, res, next) => {
  supportController.getAdminBookingDetail(req, res, next);
});

router.post('/admin/bookings/:refOrId/reconcile', authenticate, (req, res, next) => {
  supportController.reconcileAdminBooking(req, res, next);
});

router.get('/admin/reports', authenticate, (req, res, next) => {
  supportController.listAdminUnifiedReports(req, res, next);
});

router.patch('/admin/reports/:source/:reportId', authenticate, (req, res, next) => {
  supportController.resolveAdminUnifiedReport(req, res, next);
});

router.get('/admin/sanctions', authenticate, (req, res, next) => {
  supportController.listAdminSanctions(req, res, next);
});

router.post('/admin/sanctions/:userId/lift', authenticate, (req, res, next) => {
  supportController.liftAdminSanction(req, res, next);
});

module.exports = router;
