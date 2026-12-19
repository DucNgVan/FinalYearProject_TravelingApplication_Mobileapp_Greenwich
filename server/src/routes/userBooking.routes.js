const express = require('express');
const userBookingController = require('../controllers/userBooking.controller');
const { authenticate } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/', authenticate, (req, res, next) =>
  userBookingController.listBookings(req, res, next)
);

router.post('/flights', authenticate, (req, res, next) =>
  userBookingController.createFlightBooking(req, res, next)
);

router.post('/hotels', authenticate, (req, res, next) =>
  userBookingController.createHotelBooking(req, res, next)
);

router.patch('/:bookingId/status', authenticate, (req, res, next) =>
  userBookingController.updateBookingStatus(req, res, next)
);

router.get('/:bookingId/live-state', authenticate, (req, res, next) =>
  userBookingController.getLiveBookingState(req, res, next)
);

router.post('/:bookingId/cancellations/quote', authenticate, (req, res, next) =>
  userBookingController.createCancellationQuote(req, res, next)
);

router.post('/:bookingId/cancellations/:cancellationId/confirm', authenticate, (req, res, next) =>
  userBookingController.confirmCancellationQuote(req, res, next)
);

router.post('/:bookingId/manual-request', authenticate, (req, res, next) =>
  userBookingController.createManualPostBookingRequest(req, res, next)
);

router.get('/:bookingId/audit', authenticate, (req, res, next) =>
  userBookingController.getBookingAudit(req, res, next)
);

router.post('/:bookingId/changes/requests', authenticate, (req, res, next) =>
  userBookingController.requestOrderChangeOffers(req, res, next)
);

router.post('/:bookingId/changes/confirm', authenticate, (req, res, next) =>
  userBookingController.confirmOrderChangeOffer(req, res, next)
);

router.post('/:bookingId/airline-changes/:changeId/respond', authenticate, (req, res, next) =>
  userBookingController.respondToAirlineChange(req, res, next)
);

module.exports = router;
