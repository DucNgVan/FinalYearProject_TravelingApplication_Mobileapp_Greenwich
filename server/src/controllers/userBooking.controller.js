const userBookingService = require('../services/userBooking.service');
const postBookingService = require('../services/postBooking.service');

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

  async getLiveBookingState(req, res, next) {
    try {
      const forceRefresh = String(req.query.refresh || '').toLowerCase() === 'true';
      const data = await postBookingService.getLiveBookingState(
        req.user.userId,
        req.params.bookingId,
        { forceRefresh }
      );
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async createCancellationQuote(req, res, next) {
    try {
      const data = await postBookingService.createCancellationQuote(
        req.user.userId,
        req.params.bookingId
      );
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async confirmCancellationQuote(req, res, next) {
    try {
      const idempotencyKey =
        req.headers['idempotency-key'] ||
        req.body?.idempotencyKey ||
        null;
      const data = await postBookingService.confirmCancellationQuote(
        req.user.userId,
        req.params.bookingId,
        req.params.cancellationId,
        {
          idempotencyKey,
          acknowledgedPolicy: Boolean(req.body?.acknowledgedPolicy),
          userName: req.user?.fullName || req.body?.userName || 'Traveler',
          userEmail: req.user?.email || req.body?.userEmail || '',
        }
      );
      const statusCode = data?.escalatedToManualReview ? 202 : 200;
      res.status(statusCode).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async createManualPostBookingRequest(req, res, next) {
    try {
      const data = await postBookingService.createManualPostBookingRequest(
        req.user.userId,
        req.params.bookingId,
        {
          requestType: req.body?.requestType,
          details: req.body?.details,
          userName: req.user?.fullName || req.body?.userName || 'Traveler',
          userEmail: req.user?.email || req.body?.userEmail || '',
        }
      );
      res.status(201).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async getBookingAudit(req, res, next) {
    try {
      const data = await postBookingService.getBookingAudit(
        req.user.userId,
        req.params.bookingId
      );
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async requestOrderChangeOffers(req, res, next) {
    try {
      const data = await postBookingService.requestOrderChangeOffers(
        req.user.userId,
        req.params.bookingId,
        {
          newDepartureDate: req.body?.newDepartureDate,
          origin: req.body?.origin || null,
          destination: req.body?.destination || null,
          cabinClass: req.body?.cabinClass || null,
          slicesToRemove: req.body?.slicesToRemove || null,
        }
      );
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async confirmOrderChangeOffer(req, res, next) {
    try {
      const idempotencyKey =
        req.headers['idempotency-key'] ||
        req.body?.idempotencyKey ||
        null;
      const data = await postBookingService.confirmOrderChangeOffer(
        req.user.userId,
        req.params.bookingId,
        {
          orderChangeOfferId: req.body?.orderChangeOfferId,
          paymentReceiptRef: req.body?.paymentReceiptRef || null,
          idempotencyKey,
          userName: req.user?.fullName || req.body?.userName || 'Traveler',
          userEmail: req.user?.email || req.body?.userEmail || '',
        }
      );
      const statusCode = data?.escalatedToManualReview ? 202 : 200;
      res.status(statusCode).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async respondToAirlineChange(req, res, next) {
    try {
      const data = await postBookingService.respondToAirlineChange(
        req.user.userId,
        req.params.bookingId,
        req.params.changeId,
        {
          choice: req.body?.choice || 'ACCEPT',
          alternativeDetails: req.body?.alternativeDetails || '',
          userName: req.user?.fullName || req.body?.userName || 'Traveler',
          userEmail: req.user?.email || req.body?.userEmail || '',
        }
      );
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async handleDuffelWebhook(req, res, next) {
    try {
      const signatureHeader =
        req.headers['x-duffel-signature'] || req.headers['X-Duffel-Signature'] || '';
      const rawBody = req.rawBody !== undefined ? req.rawBody : JSON.stringify(req.body || {});
      const data = await postBookingService.handleDuffelWebhook({
        rawBody,
        signatureHeader,
        payload: req.body || {},
      });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new UserBookingController();
