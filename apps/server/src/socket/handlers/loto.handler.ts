import { Server } from 'socket.io';
import { AuthSocket } from '../middlewares/socket-auth.js';
import { checkSocketRateLimit } from '../rate-limit.js';
import {
  createLotoRoom,
  joinLotoRoom,
  buildPublicState,
  markPlayerDisconnected,
  drawLotoNumber,
  checkLotoBingo,
  LotoRoomData,
} from '../../rooms/LotoRoom.js';
import { getRoom, saveRoom } from '../../rooms/RoomManager.js';
import { createLotoRoomSchema, joinRoomSchema, LotoGameOverEvent } from '@tesla-game/shared';
import { GameType, GameMode, Result } from '@prisma/client';
import { saveGameScores } from '../../services/score.service.js';

// Stockage des intervalles pour le mode SPEED
const lotoIntervals = new Map<string, NodeJS.Timeout>();

export const registerLotoHandlers = (io: Server, socket: AuthSocket): void => {
  const user = socket.user!;

  // Fonction utilitaire pour diffuser l'état de la room
  const broadcastState = (room: LotoRoomData) => {
    io.to(room.code).emit('loto:state', { state: buildPublicState(room) });
  };

  const clearRoomInterval = (code: string) => {
    if (lotoIntervals.has(code)) {
      clearInterval(lotoIntervals.get(code)!);
      lotoIntervals.delete(code);
    }
  };

  // ── loto:create ───────────────────────────────────────────────────────────
  socket.on('loto:create', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'loto:create', 3, 30))) return;

    const parsed = createLotoRoomSchema.safeParse(payload ?? {});
    if (!parsed.success) {
      socket.emit('loto:error', { message: 'Options invalides', details: parsed.error.issues });
      return;
    }

    const options: any = { maxPlayers: parsed.data.maxPlayers, mode: parsed.data.mode };
    if (parsed.data.speedInterval !== undefined) options.speedInterval = parsed.data.speedInterval;

    const room = await createLotoRoom(user.userId, user.username, options);
    await socket.join(room.code);
    socket.emit('loto:created', { code: room.code, state: buildPublicState(room) });
  });

  // ── loto:join ─────────────────────────────────────────────────────────────
  socket.on('loto:join', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'loto:join', 5, 10))) return;

    const parsed = joinRoomSchema.safeParse(payload);
    if (!parsed.success) {
      socket.emit('loto:error', { message: 'Code invalide' });
      return;
    }

    const result = await joinLotoRoom(parsed.data.code.toUpperCase(), user.userId, user.username);
    if (!result) {
      socket.emit('loto:error', { message: 'Room introuvable, pleine ou déjà démarrée' });
      return;
    }

    const { room, role } = result;

    await socket.join(room.code);
    broadcastState(room);
    socket.emit('loto:joined', { code: room.code, role });
  });

  // ── loto:start ────────────────────────────────────────────────────────────
  socket.on('loto:start', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'loto:start', 3, 10))) return;
    
    const { code } = (payload ?? {}) as { code?: string };
    if (!code) return;

    const room = await getRoom<LotoRoomData>(code.toUpperCase());
    if (!room || room.hostId !== user.userId || room.status !== 'WAITING') {
      socket.emit('loto:error', { message: 'Action impossible' });
      return;
    }

    room.status = 'PLAYING';
    await saveRoom(room.code, room);
    broadcastState(room);

    // Démarrage de l'intervalle si on est en mode SPEED
    if (room.mode === 'SPEED' && room.speedIntervalMs) {
      const interval = setInterval(async () => {
        const { number, room: updatedRoom } = await drawLotoNumber(room.code);
        
        if (updatedRoom) {
          io.to(room.code).emit('loto:draw', { number, drawnNumbers: updatedRoom.drawnNumbers, state: buildPublicState(updatedRoom), emittedAt: Date.now() });
        }
        
        // Si plus de numéros disponibles, arrêter l'intervalle
        if (updatedRoom && updatedRoom.availableNumbers.length === 0) {
          clearRoomInterval(room.code);
        }
      }, room.speedIntervalMs);
      
      lotoIntervals.set(room.code, interval);
    }
  });

  // ── loto:draw (Mode Manuel) ───────────────────────────────────────────────
  socket.on('loto:draw', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'loto:draw', 15, 10))) return;

    const { code } = (payload ?? {}) as { code?: string };
    if (!code) return;

    const room = await getRoom<LotoRoomData>(code.toUpperCase());
    if (!room || room.hostId !== user.userId || room.mode !== 'MANUAL') return;

    const { number, room: updatedRoom } = await drawLotoNumber(room.code);
    if (number !== null && updatedRoom) {
      io.to(room.code).emit('loto:draw', { number, drawnNumbers: updatedRoom.drawnNumbers, state: buildPublicState(updatedRoom), emittedAt: Date.now() });
    }
  });

  // ── loto:bingo ────────────────────────────────────────────────────────────
  socket.on('loto:bingo', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'loto:bingo', 3, 10))) return;

    const { code } = (payload ?? {}) as { code?: string };
    if (!code) return;

    const { bingo, room } = await checkLotoBingo(code.toUpperCase(), user.userId);
    if (!room) return;

    if (!bingo) {
      socket.emit('loto:error', { message: 'Bingo invalide ! Vous n\'avez pas tous les numéros tirés.' });
      return;
    }

    // Le Bingo est valide. Le joueur gagne et on arrête le jeu.
    clearRoomInterval(room.code);
    broadcastState(room);

    const winner = room.players.find(p => p.userId === user.userId)!;
    const gameOverEvent: LotoGameOverEvent = { winner, state: buildPublicState(room), emittedAt: Date.now() };

    io.to(room.code).emit('loto:game_over', gameOverEvent);

    // Sauvegarde en DB
    saveGameScores({
      code: room.code,
      game: GameType.LOTO,
      mode: room.mode === 'SPEED' ? GameMode.SPEED : GameMode.CLASSIQUE,
      hostId: room.hostId,
      players: room.players.map(p => ({
        userId: p.userId,
        score: p.score,
        result: p.userId === user.userId ? Result.WIN : Result.LOSE
      }))
    }).catch(err => console.error("Erreur saveGameScores:", err));
  });

  // ── loto:leave / disconnect ───────────────────────────────────────────────
  socket.on('disconnect', async () => {
    for (const room of socket.rooms) {
      if (room !== socket.id) {
        await markPlayerDisconnected(room, user.userId);
        socket.to(room).emit('loto:player_disconnected', { userId: user.userId });
        
        // Si tout le monde est déconnecté, potentiellement nettoyer l'intervalle...
        const currentRoom = await getRoom<LotoRoomData>(room);
        if (currentRoom) {
          const allOffline = currentRoom.players.every(p => !p.isConnected);
          if (allOffline) clearRoomInterval(room);
        }
      }
    }
  });
};
