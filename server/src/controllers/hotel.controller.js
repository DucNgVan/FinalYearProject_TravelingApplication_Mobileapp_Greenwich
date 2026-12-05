const bookingService = require('../services/booking.service');

class HotelController {
  async search(req, res, next) {
    try {
      const result = await bookingService.searchHotels(req.query);
      return res.status(200).json({
        success: true,
        data: {
          hotels: result.hotels,
        },
        meta: result.meta,
      });
    } catch (err) {
      next(err);
    }
  }

  async getReviews(req, res, next) {
    try {
      const { hotelId } = req.params;
      const reviews = await bookingService.getHotelReviews(hotelId, req.query);
      return res.status(200).json({
        success: true,
        data: reviews,
      });
    } catch (err) {
      next(err);
    }
  }

  async getDetails(req, res, next) {
    try {
      const { hotelId } = req.params;
      const details = await bookingService.getHotelDetails(hotelId);
      return res.status(200).json({
        success: true,
        data: details,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new HotelController();
