import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { config } from './config/index.js';
import apiRouter from './routes/index.js';
import { errorHandler } from './middleware/errorHandler.js';
import { sendError, sendSuccess } from './utils/response.js';
import { dbStore } from './data/dbStore.js';

const app = express();
app.set('trust proxy', 1);

const allowedOrigins = config.corsOrigin
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// Security headers
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  next();
});

// Simple sliding-window rate limiter for public auth endpoints
const authHits = new Map<string, number[]>();
function authRateLimit(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 120;
  const timestamps = (authHits.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    return sendError(res, 'Too many authentication attempts. Please wait a minute and try again.', 429);
  }
  timestamps.push(now);
  authHits.set(key, timestamps);
  return next();
}

// CORS & Body Parsers
app.use(
  cors({
    origin: allowedOrigins.length <= 1 ? allowedOrigins[0] || 'http://localhost:5173' : allowedOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Health Check
app.get('/api/health', async (_req, res) => {
  await dbStore.initStore();
  return sendSuccess(
    res,
    {
      status: 'online',
      system: 'SPAR Promo Approval System API',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      environment: config.nodeEnv,
      persistence: process.env.STORE_PERSIST === 'false' ? 'memory' : 'snapshot',
      counts: {
        departments: dbStore.departments.length,
        users: dbStore.users.length,
        products: dbStore.products.length,
        promoLists: dbStore.promoLists.length,
      },
    },
    'SPAR API is healthy'
  );
});

app.use('/api/auth/login', authRateLimit);
app.use('/api/auth/forgot-password', authRateLimit);

// Mount API routes
app.use('/api', apiRouter);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl} - Route not found`,
  });
});

// Central Error Handler
app.use(errorHandler);

export default app;
