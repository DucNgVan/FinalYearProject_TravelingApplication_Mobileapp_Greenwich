const fs = require('fs');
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
const userBookingRoutes = require('./routes/userBooking.routes');
const { feedRouter, memoryRouter } = require('./routes/feed.routes');
const socialRoutes = require('./routes/social.routes');
const blueprintRoutes = require('./routes/blueprint.routes');
const { recapApiRouter, recapPublicRouter } = require('./routes/recap.routes');
const tripChatRoutes = require('./routes/tripChat.routes');
const notificationRoutes = require('./routes/notification.routes');
const userBookingController = require('./controllers/userBooking.controller');

const app = express();

// Security and utility middlewares
app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);
app.use(cors());
app.use(
  express.json({
    limit: '15mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);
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
  const serverPublicAdmin = path.resolve(__dirname, '../public/admin.html');
  const clientPreviewAdmin = path.resolve(__dirname, '../../client/preview/admin.html');
  const target = fs.existsSync(serverPublicAdmin) ? serverPublicAdmin : clientPreviewAdmin;
  res.sendFile(target);
});
app.use('/recap', recapPublicRouter);

// Public Squad Share-Link Landing & Deep-Link Redirect (/join/:inviteCode)
app.get('/join/:inviteCode', (req, res) => {
  const safeCode = String(req.params.inviteCode || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (!safeCode) {
    return res.status(400).send('Invalid invite code');
  }
  const webOrigin = (process.env.WEB_APP_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const webJoinUrl = `${webOrigin}/join/${encodeURIComponent(safeCode)}`;
  const mobileDeepLink = `nomadix://join/${encodeURIComponent(safeCode)}`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Join Nomadix Squad Trip</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0E1B2C;color:#FFFFFF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:24px;">
  <div style="max-width:420px;width:100%;background:#16253A;border:1px solid rgba(255,255,255,0.12);border-radius:24px;padding:28px;text-align:center;">
    <div style="width:48px;height:48px;border-radius:14px;background:#FFFFFF;color:#0E1B2C;font-weight:900;font-size:22px;display:inline-flex;align-items:center;justify-content:center;margin-bottom:14px;">N</div>
    <h1 style="margin:0 0 8px;font-size:22px;">Join Nomadix Squad Trip</h1>
    <p style="margin:0 0 18px;font-size:13px;color:#CBD5E1;line-height:1.5;">
      Invite Code: <strong style="color:#34D399;font-family:monospace;font-size:15px;">${safeCode}</strong><br/>
      Your join request will be sent to the trip owner for approval.
    </p>
    <div style="display:flex;flex-direction:column;gap:10px;">
      <a href="${mobileDeepLink}" style="display:block;padding:13px 16px;border-radius:14px;background:#0B7A75;color:#FFFFFF;font-weight:800;font-size:14px;text-decoration:none;">Open in Nomadix App</a>
      <a href="${webJoinUrl}" style="display:block;padding:13px 16px;border-radius:14px;background:#FFFFFF;color:#0E1B2C;font-weight:800;font-size:14px;text-decoration:none;">Continue on Nomadix Web</a>
    </div>
  </div>
</body>
</html>`);
});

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
app.use('/api/v1/bookings', userBookingRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.post('/api/v1/webhooks/duffel', (req, res, next) =>
  userBookingController.handleDuffelWebhook(req, res, next)
);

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
    ...(err.data ? { data: err.data } : {}),
  });
});

module.exports = app;
