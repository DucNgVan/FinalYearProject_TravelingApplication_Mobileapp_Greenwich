const http = require('http');
const app = require('./app');
const databaseManager = require('./db/connection');
const { attachChatSocket, closeChatSocket } = require('./realtime/chat.socket');
const PORT = process.env.PORT || 5001;

async function startServer() {
  try {
    console.log('⏳ Connecting to Polyglot Persistence Engines (PostgreSQL, MongoDB, Redis)...');
    await databaseManager.initDatabaseConnections();
    console.log('✅ All Databases Connected & Wired to Repositories!');
  } catch (err) {
    console.warn('⚠️ Warning: Database connection failed, running in Dual-Mode / In-Memory Fallback:', err.message);
  }

  const httpServer = http.createServer(app);
  attachChatSocket(httpServer);

  const server = httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Nomadix Server (REST + Socket.IO Real-Time Chat) running on http://0.0.0.0:${PORT}`);
  });

  const shutdown = async () => {
    console.log('\n🛑 Gracefully shutting down Nomadix server...');
    closeChatSocket();
    server.close(async () => {
      await databaseManager.closeDatabaseConnections();
      console.log('🔒 Closed all database connections. Exiting.');
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer();
