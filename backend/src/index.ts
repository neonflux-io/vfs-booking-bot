import 'dotenv/config';
import fs from 'fs/promises';
import http from 'http';
import { env } from '@config/env';
import { connectDatabase, disconnectDatabase } from '@config/database';
import { connectRedis, disconnectRedis } from '@config/redis';
import { createApp } from './app';
import { initWebSocket } from '@modules/websocket/ws.server';
import { startBookingWorker, stopBookingWorker } from '@modules/booking/booking.worker';
import { startTelegramBot } from '@modules/notifications/telegram.bot';


async function bootstrap() {
  await fs.mkdir(env.SESSION_DIR, { recursive: true });

  // Connect to dependencies
  await connectDatabase();
  console.info('✅ Database connected');

  await connectRedis();
  console.info('✅ Redis connected');

  const app = createApp();
  const server = http.createServer(app);

  // WebSocket
  initWebSocket(server);
  console.info('✅ WebSocket server initialized');

  // Start BullMQ booking worker
  startBookingWorker();
  console.info('✅ Booking worker started');

  server.listen(env.PORT, '0.0.0.0', () => {
    console.info(`✅ Server running on http://0.0.0.0:${env.PORT} [${env.NODE_ENV}]`);
    // 🕒 Telegram Bot — temporarily disabled (no network access to api.telegram.org)
    // startTelegramBot().catch(err => {
    //   console.error('❌ Background Telegram bot error:', err.message);
    // });
  });

  // ── Graceful shutdown ────────────────────────────────────────────────────
  async function shutdown(signal: string) {
    console.info(`\n${signal} received — shutting down gracefully…`);
    await stopBookingWorker();
    server.close(async () => {
      await disconnectDatabase();
      await disconnectRedis();
      console.info('Shutdown complete');
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason: any) => {
  console.error('Unhandled promise rejection (non-fatal):', reason?.message ?? reason);
});
