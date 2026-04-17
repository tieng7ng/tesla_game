import { Server } from 'socket.io';
import { AuthSocket } from '../middlewares/socket-auth.js';
import { checkSocketRateLimit } from '../rate-limit.js';
import {
  createBatailleRoom,
  joinBatailleRoom,
  submitFleet,
  fireShot,
  buildPublicState,
  markPlayerDisconnected,
  BatailleRoomData
} from '../../rooms/BatailleNavaleRoom.js';
import { getRoom } from '../../rooms/RoomManager.js';
import { createBatailleRoomSchema, joinRoomSchema, submitFleetSchema, fireShotSchema, BatailleShotEvent, BatailleGameOverEvent } from '@tesla-game/shared';
import { GameType, GameMode, Result } from '@prisma/client';
import { saveGameScores } from '../../services/score.service.js';

export const registerBattleshipHandlers = (io: Server, socket: AuthSocket): void => {
  const user = socket.user!;

  // Utilitaire : Envoi ciblé pour ne pas divulguer la flotte (chaque joueur reçoit SON myShots)
  const emitStateToPlayers = (room: BatailleRoomData) => {
    for (const player of room.players) {
      // Find the specific socket ID for this user if possible? 
      // Si on utilise io.to(code), tout le monde reçoit le payload.
      // Mais dans Socket.io, le client a rejoint la room en utilisant son `socket.id`.
      // Nous voulons que buildPublicState masque l'info ! 
      // Le buildPublicState prend userId !!! Donc on envoie individuellement.
    }
  };
  
  // Utilitaire amélioré pour envoyer le state public ciblé
  const broadcastCustomState = async (room: BatailleRoomData) => {
    // Dans socket.io, pour itérer sur les sockets d'une room :
    const sockets = await io.in(room.code).fetchSockets();
    for (const s of sockets) {
      if (s.data && s.data.userId) { // Supposons qu'on l'a mis ou on compare avec `user.userId`
         s.emit('battleship:state', { state: buildPublicState(room, s.data.userId) });
      } else {
        // Fallback: on broadcast avec le socket interne
         s.emit('battleship:state', { state: buildPublicState(room, (s as any).user?.userId || '') });
      }
    }
  };

  // On injecte le userId dans data pour y accéder depuis fetchSockets() !
  socket.data.userId = user.userId;

  socket.on('battleship:create', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'battleship:create', 3, 30))) return;
    
    // Always 2 players in options
    const room = await createBatailleRoom(user.userId, user.username);
    await socket.join(room.code);
    socket.emit('battleship:created', { code: room.code, state: buildPublicState(room, user.userId) });
  });

  socket.on('battleship:join', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'battleship:join', 5, 10))) return;

    const parsed = joinRoomSchema.safeParse(payload);
    if (!parsed.success) {
      socket.emit('battleship:error', { message: 'Code invalide' });
      return;
    }

    const result = await joinBatailleRoom(parsed.data.code.toUpperCase(), user.userId, user.username);
    if (!result) {
      socket.emit('battleship:error', { message: 'Room introuvable ou pleine' });
      return;
    }

    const { room, role } = result;

    await socket.join(room.code);
    await broadcastCustomState(room);
    socket.emit('battleship:joined', { code: room.code, role });
  });

  socket.on('battleship:submit_fleet', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'battleship:submit', 3, 10))) return;

    const { code, placements } = (payload ?? {}) as any;
    if (!code) return;

    const parsed = submitFleetSchema.safeParse({ placements });
    if (!parsed.success) {
      socket.emit('battleship:error', { message: 'Configuration de la flotte invalide', details: parsed.error.issues });
      return;
    }

    const { success, error, room } = await submitFleet(code.toUpperCase(), user.userId, parsed.data.placements);
    if (!success) {
      socket.emit('battleship:error', { message: error || 'Erreur inconnue lors du placement' });
      return;
    }

    await broadcastCustomState(room!);
  });

  socket.on('battleship:fire', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'battleship:fire', 10, 10))) return;

    const { code, ...rest } = (payload ?? {}) as any;
    if (!code) return;

    const parsed = fireShotSchema.safeParse(rest);
    if (!parsed.success) {
      socket.emit('battleship:error', { message: 'Coordonnées invalides', details: parsed.error.issues });
      return;
    }

    const { success, action, gameOver, room } = await fireShot(code.toUpperCase(), user.userId, parsed.data.x, parsed.data.y);
    if (!success || !action || !room) {
       // Silencieux, souvent c'est juste que c'est pas son tour.
       return;
    }

    // Le tir est validé. On le notifie à tout le monde.
    // On notifie la vue ciblée :
    const sockets = await io.in(room.code).fetchSockets();
    for (const s of sockets) {
      const observerId = s.data.userId || (s as any).user?.userId || '';
      const customState = buildPublicState(room, observerId);
      
      const now = Date.now();
      const shotEvent: BatailleShotEvent = {
        shooterId: user.userId,
        action,
        nextTurnUserId: customState.currentTurnUserId,
        state: customState,
        emittedAt: now,
      };

      s.emit('battleship:shot_result', shotEvent);

      if (gameOver) {
        const winner = room.players.find(p => p.userId === user.userId)!;
        const gameOverEvent: BatailleGameOverEvent = {
          winner: { ...winner },
          state: customState,
          emittedAt: now,
        };
        s.emit('battleship:game_over', gameOverEvent);
      }
    }

    if (gameOver) {
       saveGameScores({
          code: room.code,
          game: GameType.BATAILLE_NAVALE,
          mode: GameMode.COMPETITIVE,
          hostId: room.hostId,
          players: room.players.map(p => ({
            userId: p.userId,
            score: p.score,
            result: p.userId === user.userId ? Result.WIN : Result.LOSE
          }))
        }).catch(err => console.error("Erreur saveGameScores:", err));
    }

  });

  socket.on('disconnect', async () => {
    for (const room of socket.rooms) {
      if (room !== socket.id) {
        await markPlayerDisconnected(room, user.userId);
        io.to(room).emit('battleship:player_disconnected', { userId: user.userId });
      }
    }
  });

};
