import { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { redis } from '../db/redis.js';
import { socketAuthMiddleware, AuthSocket } from './middlewares/socket-auth.js';
import { registerPenduHandlers } from './handlers/pendu.handler.js';
import { registerLotoHandlers } from './handlers/loto.handler.js';
import { registerBattleshipHandlers } from './handlers/battleship.handler.js';

export let io: Server;

export const initializeSocket = (httpServer: HttpServer) => {
  const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:5173'];

  // 1. Initialisation Socket.io avec options de sécurité
  io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true
    }
  });

  // 2. Configuration temps-réel via Redis Pub/Sub
  const pubClient = redis.duplicate();
  const subClient = redis.duplicate();
  io.adapter(createAdapter(pubClient, subClient));

  // 3. Application du Middleware d'Authentification
  io.use(socketAuthMiddleware as any);

  // 4. Mapping événementiel centralisé
  io.on('connection', (socket: AuthSocket) => {
    console.log(`🔌 Client WS connecté : ${socket.id} (User: ${socket.user?.username})`);

    // Enregistrement des handlers par jeu
    registerPenduHandlers(io, socket);
    registerLotoHandlers(io, socket);
    registerBattleshipHandlers(io, socket);

    socket.on('disconnect', () => {
      console.log(`🔌 Client WS déconnecté : ${socket.id}`);
    });
  });

  return io;
};
