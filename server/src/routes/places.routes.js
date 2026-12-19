const express = require('express');
const placesController = require('../controllers/places.controller');
const { optionalAuthenticate } = require('../middlewares/auth.middleware');
const {
  validate,
  validateQuery,
  placesSearchSchema,
  placesAiPlanSchema,
} = require('../middlewares/validate.middleware');

const router = express.Router();

// GET /api/v1/places/cities - Global city & destination autocomplete (worldwide GPS)
router.get('/cities', placesController.searchCities);

// GET /api/v1/places/search - Query cached & curated places
router.get('/search', validateQuery(placesSearchSchema), placesController.search);

// GET /api/v1/places/discover - 3-Tier OnDetour Places Engine (Curated VN -> UGC -> On-Demand Cache)
router.get('/discover', optionalAuthenticate, placesController.discoverTiered);

// POST /api/v1/places/ugc - User Check-in / Crowdsourced Hidden Gem creation
router.post('/ugc', optionalAuthenticate, placesController.createUgcPlace);

// POST /api/v1/places/:placeId/checkin - Increment place popularity check-in counter
router.post('/:placeId/checkin', optionalAuthenticate, placesController.checkInPlace);

// POST /api/v1/places/cache-select - Persist an external API place selected by user into local DB
router.post('/cache-select', optionalAuthenticate, placesController.cacheSelectedPlace);

// POST /api/v1/places/ai-plan - AI clustering of selected places into daily itinerary
router.post('/ai-plan', validate(placesAiPlanSchema), placesController.generateAiPlan);

// POST /api/v1/places/multi-agent-plan - 5-Agent Gemini + Weather + Budget + Critic Planner
router.post('/multi-agent-plan', optionalAuthenticate, placesController.generateMultiAgentPlan);

module.exports = router;
