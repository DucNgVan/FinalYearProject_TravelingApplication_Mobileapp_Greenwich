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

module.exports = router;
