import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redis } from '../db/redis.js';

export const configureSecurityMiddlewares = (app: any) => {
  // Helmet
  app.use(helmet());

  // CORS
  const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:5173'];
  app.use(cors({
    origin: allowedOrigins,
    credentials: true,
  }));

  // Rate Limiting global avec Redis
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 100, // 100 requêtes par fenêtre par IP
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: new RedisStore({
      // @ts-expect-error - Mismatch mineur ioredis / rate-limit-redis
      sendCommand: (...args: string[]) => redis.call(...args),
    }),
  });

  app.use(limiter);
};
