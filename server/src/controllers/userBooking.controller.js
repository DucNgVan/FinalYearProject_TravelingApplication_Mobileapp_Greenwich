const userBookingService = require('../services/userBooking.service');

class UserBookingController {
  async listBookings(req, res, next) {
    try {
      const data = await userBookingService.listUserBookings(req.user.userId);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async createFlightBooking(req, res, next) {
    try {
      const result = await userBookingService.createFlightBooking(req.user.userId, req.body);
      res.status(result.created ? 201 : 200).json({
        success: true,
        data: { ticket: result.ticket },
      });
    } catch (err) {
      next(err);
    }
  }

  async createHotelBooking(req, res, next) {
    try {
      const result = await userBookingService.createHotelBooking(req.user.userId, req.body);
      res.status(result.created ? 201 : 200).json({
        success: true,
        data: { stay: result.stay },
      });
    } catch (err) {
      next(err);
    }
  }

  async updateBookingStatus(req, res, next) {
    try {
      const updated = await userBookingService.updateBookingStatus(
        req.user.userId,
        req.params.bookingId,
        req.body.status
      );
      res.status(200).json({
        success: true,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new UserBookingController();
