const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const authRoutes = require('./routes/auth.routes');
const flightRoutes = require('./routes/flight.routes');
const hotelRoutes = require('./routes/hotel.routes');
const itineraryRoutes = require('./routes/itinerary.routes');
const expenseRoutes = require('./routes/expense.routes');
const placesRoutes = require('./routes/places.routes');
const currencyRoutes = require('./routes/currency.routes');
const weatherRoutes = require('./routes/weather.routes');
const gamificationRoutes = require('./routes/gamification.routes');
const supportRoutes = require('./routes/support.routes');
const { forumRouter, moderationRouter } = require('./routes/forum.routes');
const paymentRoutes = require('./routes/payment.routes');
const { feedRouter, memoryRouter } = require('./routes/feed.routes');
const socialRoutes = require('./routes/social.routes');
const blueprintRoutes = require('./routes/blueprint.routes');
const { recapApiRouter, recapPublicRouter } = require('./routes/recap.routes');
const tripChatRoutes = require('./routes/tripChat.routes');
const notificationRoutes = require('./routes/notification.routes');

const app = express();

// Security and utility middlewares
app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);
app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Welcome & API Manifest endpoint
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: '🚀 Nomadix Smart Travel & Collaborative Expense API Gateway',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      auth: '/api/v1/auth',
      flights: '/api/v1/flights/search',
      hotels: '/api/v1/hotels/search',
      itineraries: '/api/v1/itineraries',
      expenses: '/api/v1/trips/:tripId/expenses',
      debts: '/api/v1/trips/:tripId/debts',
      places: '/api/v1/places/search',
    },
  });
});

// Healthcheck endpoint with real database health status
app.get('/health', async (req, res) => {
  let dbStatus = {
    postgres: 'NOT_CONFIGURED',
    mongodb: 'NOT_CONFIGURED',
    redis: 'NOT_CONFIGURED',
  };

  try {
    const databaseManager = require('./db/connection');
    dbStatus = await databaseManager.checkDatabaseHealth();
  } catch (_) {}

  res.status(200).json({
    status: 'UP',
    timestamp: new Date().toISOString(),
    databases: dbStatus,
  });
});

// Serve dedicated Booking.com-style Omnichannel Support Agent Console & Interactive Web Recaps
app.get('/admin', (req, res) => {
  res.sendFile(path.resolve(__dirname, '../../client/preview/admin.html'));
});
app.use('/recap', recapPublicRouter);
app.use('/preview', express.static(path.resolve(__dirname, '../../client/preview')));
app.use('/uploads', express.static(path.resolve(__dirname, '../uploads')));

// API Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/flights', flightRoutes);
app.use('/api/v1/hotels', hotelRoutes);
app.use('/api/v1/itineraries', itineraryRoutes);
app.use('/api/v1/blueprints', blueprintRoutes);
app.use('/api/v1/trips', recapApiRouter);
app.use('/api/v1/trips', tripChatRoutes);
app.use('/api/v1/trips', memoryRouter);
app.use('/api/v1/trips', expenseRoutes);
app.use('/api/v1/feed', feedRouter);
app.use('/api/v1/social', socialRoutes);
app.use('/api/v1/places', placesRoutes);
app.use('/api/v1/currency', currencyRoutes);
app.use('/api/v1/weather', weatherRoutes);
app.use('/api/v1/gamification', gamificationRoutes);
app.use('/api/v1/support', supportRoutes);
app.use('/api/v1/forum', forumRouter);
app.use('/api/v1/moderation', moderationRouter);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/notifications', notificationRoutes);

// Test-only crash route for 500 error handler verification
if (process.env.NODE_ENV === 'test') {
  app.get('/test-error', (req, res, next) => {
    next(new Error('Simulated internal failure'));
  });
}

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Cannot ${req.method} ${req.originalUrl}`,
    },
  });
});

// Centralized Error Handling Middleware
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const errorCode = err.code || 'INTERNAL_SERVER_ERROR';

  res.status(statusCode).json({
    success: false,
    error: {
      code: errorCode,
      message: err.message || 'An unexpected error occurred',
      ...(err.existingTicketId ? { existingTicketId: err.existingTicketId } : {}),
    },
  });
});

module.exports = app;
