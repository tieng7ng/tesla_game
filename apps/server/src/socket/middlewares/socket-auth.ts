import { Socket } from 'socket.io';
import { verifyAccessToken, JwtPayload } from '../../utils/jwt.js';

export interface AuthSocket extends Socket {
  user?: JwtPayload;
}

export const socketAuthMiddleware = (socket: AuthSocket, next: (err?: Error) => void) => {
  const token = socket.handshake.auth.token || socket.handshake.query.token;

  if (!token) {
    return next(new Error('Authentification requise pour le WebSocket'));
  }

  try {
    const decoded = verifyAccessToken(token);
    socket.user = decoded;
    next();
  } catch (error) {
    next(new Error('Token invalide ou expiré'));
  }
};
