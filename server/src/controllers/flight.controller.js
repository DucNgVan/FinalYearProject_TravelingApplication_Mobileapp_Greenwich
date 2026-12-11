const bookingService = require('../services/booking.service');
const duffelProvider = require('../providers/duffel.provider');
const {
  AIRPORT_REGIONS,
  GLOBAL_AIRPORTS,
  searchGlobalAirports,
} = require('../data/globalAirports');

class FlightController {
  async searchAirports(req, res, next) {
    try {
      const q = String(req.query?.q || '').trim();
      const region = String(req.query?.region || 'ALL').toUpperCase();
      const limit = Math.min(50, Math.max(1, Number(req.query?.limit) || 20));

      const localMatches = searchGlobalAirports(q, { region, limit });

      // Enrich with live Duffel Places API (9,000+ airports globally) when typing >=2 chars outside unit tests
      let merged = [...localMatches];
      const canQueryLive =
        q.length >= 2 &&
        region === 'ALL' &&
        process.env.NODE_ENV !== 'test' &&
        !process.env.JEST_WORKER_ID &&
        Boolean(process.env.DUFFEL_API_TOKEN);

      if (canQueryLive) {
        const liveMatches = await duffelProvider.searchAirports(q);
        const seen = new Set(merged.map((a) => a.code));
        for (const item of liveMatches) {
          if (item?.code && !seen.has(item.code)) {
            seen.add(item.code);
            merged.push(item);
          }
        }
      }

      return res.status(200).json({
        success: true,
        data: {
          airports: merged.slice(0, limit),
          regions: AIRPORT_REGIONS,
          totalCatalogCount: GLOBAL_AIRPORTS.length,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async search(req, res, next) {
    try {
      const result = await bookingService.searchFlights(req.query);
      return res.status(200).json({
        success: true,
        data: {
          flights: result.flights,
        },
        meta: result.meta,
      });
    } catch (err) {
      next(err);
    }
  }

  async discovery(req, res, next) {
    try {
      const result = await bookingService.getFlightDiscovery({
        departureDate: req.query.departureDate,
      });
      return res.status(200).json({
        success: true,
        data: {
          trendingDeals: result.trendingDeals,
          popularDirectRoutes: result.popularDirectRoutes,
        },
        meta: result.meta,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new FlightController();
