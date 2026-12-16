const bookingRepository = require('../repositories/booking.repository');

class UserBookingService {
  async listUserBookings(userId) {
    return bookingRepository.listUserBookings(userId);
  }

  async createFlightBooking(userId, payload = {}) {
    if (!payload || typeof payload !== 'object') {
      const err = new Error('Flight booking payload is required');
      err.code = 'INVALID_BOOKING_PAYLOAD';
      err.statusCode = 400;
      throw err;
    }
    return bookingRepository.createFlightBooking(userId, payload);
  }

  async createHotelBooking(userId, payload = {}) {
    if (!payload || typeof payload !== 'object') {
      const err = new Error('Hotel booking payload is required');
      err.code = 'INVALID_BOOKING_PAYLOAD';
      err.statusCode = 400;
      throw err;
    }
    return bookingRepository.createHotelBooking(userId, payload);
  }

  async updateBookingStatus(userId, bookingId, status) {
    return bookingRepository.updateBookingStatus(userId, bookingId, status);
  }
}

module.exports = new UserBookingService();
