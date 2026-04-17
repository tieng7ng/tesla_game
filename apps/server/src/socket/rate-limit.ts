import { redis } from '../db/redis.js';
import { AuthSocket } from './middlewares/socket-auth.js';

/**
 * Rate-limiter pour les événements Socket.io.
 * Utilise Redis INCR + EXPIRE pour limiter N appels par fenêtre temporelle.
 *
 * @param socket    - Socket authentifié
 * @param eventName - Nom de l'événement à limiter
 * @param limit     - Nombre max d'appels autorisés dans la fenêtre
 * @param windowSec - Durée de la fenêtre en secondes
 * @returns true si la requête est autorisée, false si rejetée (spam)
 */
export const checkSocketRateLimit = async (
  socket: AuthSocket,
  eventName: string,
  limit = 10,
  windowSec = 10,
): Promise<boolean> => {
  if (!socket.user) return false;

  const key = `rl:socket:${socket.user.userId}:${eventName}`;

  // Pipeline : INCR + EXPIRE en un seul round-trip Redis (au lieu de 2 séquentiels)
  const results = await redis.pipeline().incr(key).expire(key, windowSec).exec();
  const current = (results?.[0]?.[1] ?? 0) as number;

  if (current > limit) {
    socket.emit('error', {
      code: 'RATE_LIMITED',
      message: `Trop de requêtes sur l'événement "${eventName}". Réessayez dans ${windowSec}s.`,
    });
    return false;
  }

  return true;
};
