import { Redis } from 'ioredis';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

export const redis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: null,
});

redis.on('error', (err) => console.error('Erreur Redis :', err));
redis.on('connect', () => console.log('✅ Connecté à Redis'));
