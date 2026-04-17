import { Server } from 'socket.io';
import { AuthSocket } from '../middlewares/socket-auth.js';
import { checkSocketRateLimit } from '../rate-limit.js';
import {
  createPenduRoom,
  joinPenduRoom,
  startPenduRoom,
  handlePenduGuess,
  buildPublicState,
  markPlayerDisconnected,
} from '../../rooms/PenduRoom.js';
import { penduGuessSchema, createPenduRoomSchema, joinRoomSchema, PenduPlayer } from '@tesla-game/shared';
import { GameType, GameMode, Result } from '@prisma/client';
import { saveGameScores } from '../../services/score.service.js';

/**
 * Enregistre tous les handlers Socket.io du jeu Pendu sur un socket connecté.
 */
export const registerPenduHandlers = (io: Server, socket: AuthSocket): void => {
  const user = socket.user!;

  // ── pendu:create ──────────────────────────────────────────────────────────
  socket.on('pendu:create', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'pendu:create', 3, 30))) return;

    const parsed = createPenduRoomSchema.safeParse(payload ?? {});
    if (!parsed.success) {
      socket.emit('pendu:error', { message: 'Options invalides', details: parsed.error.issues });
      return;
    }

    const room = await createPenduRoom(user.userId, user.username, {
      totalRounds: parsed.data.rounds,
      maxPlayers: parsed.data.maxPlayers,
    });

    await socket.join(room.code);
    socket.emit('pendu:created', { code: room.code, state: buildPublicState(room as any) });
  });

  // ── pendu:join ────────────────────────────────────────────────────────────
  socket.on('pendu:join', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'pendu:join', 5, 10))) return;

    const parsed = joinRoomSchema.safeParse(payload);
    if (!parsed.success) {
      socket.emit('pendu:error', { message: 'Code de room invalide' });
      return;
    }

    const result = await joinPenduRoom(parsed.data.code, user.userId, user.username);
    if (!result) {
      socket.emit('pendu:error', { message: 'Room introuvable ou erreur de connexion' });
      return;
    }

    const { room, role } = result;

    await socket.join(room.code);
    // Notifie tous les joueurs de la room
    io.to(room.code).emit('pendu:state', { state: buildPublicState(room as any) });
    socket.emit('pendu:joined', { code: room.code, role });
  });

  // ── pendu:start ───────────────────────────────────────────────────────────
  socket.on('pendu:start', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'pendu:start', 3, 10))) return;

    const { code } = (payload ?? {}) as { code?: string };
    if (!code) {
      socket.emit('pendu:error', { message: 'Code de room manquant' });
      return;
    }

    const room = await startPenduRoom(code.toUpperCase(), user.userId);
    if (!room) {
      socket.emit('pendu:error', { message: 'Impossible de démarrer la partie' });
      return;
    }

    io.to(code.toUpperCase()).emit('pendu:state', { state: buildPublicState(room as any) });
  });

  // ── pendu:guess ───────────────────────────────────────────────────────────
  socket.on('pendu:guess', async (payload: unknown) => {
    if (!(await checkSocketRateLimit(socket, 'pendu:guess', 15, 10))) return;

    const { code, ...rest } = (payload ?? {}) as { code?: string; letter?: string };
    if (!code) {
      socket.emit('pendu:error', { message: 'Code de room manquant' });
      return;
    }

    const parsed = penduGuessSchema.safeParse(rest);
    if (!parsed.success) {
      socket.emit('pendu:error', { message: 'Lettre invalide', details: parsed.error.issues });
      return;
    }

    const result = await handlePenduGuess(code.toUpperCase(), user.userId, parsed.data.letter);
    if (!result) {
      socket.emit('pendu:error', { message: 'Action non autorisée ou partie terminée' });
      return;
    }

    // Diffuse l'état mis à jour à tous les joueurs de la room
    io.to(code.toUpperCase()).emit('pendu:guess_result', {
      letter: parsed.data.letter,
      correct: result.correct,
      state: buildPublicState(result.room as any),
    });

    // Fin de round
    if (result.roundEnd) {
      io.to(code.toUpperCase()).emit('pendu:round_end', result.roundEnd);
    }

    // Fin de partie
    if (result.gameOver) {
      io.to(code.toUpperCase()).emit('pendu:game_over', result.gameOver);

      // Sauvegarde asynchrone des scores en base de données
      const rankings = result.gameOver.rankings as PenduPlayer[];
      if (rankings.length > 0) {
        const topScore = rankings[0]!.score;
        saveGameScores({
          code: result.room.code,
          game: GameType.PENDU,
          mode: GameMode.COOP,
          hostId: result.room.hostId,
          players: rankings.map(p => ({
            userId: p.userId,
            score: p.score,
            result: p.score === topScore && topScore > 0 ? Result.WIN : Result.LOSE
          }))
        }).catch(err => console.error("Erreur saveGameScores:", err));
      }
    }
  });

  // ── Gestion déconnexion ───────────────────────────────────────────────────
  socket.on('disconnect', async () => {
    // On parcourt toutes les rooms rejointes par ce socket
    for (const room of socket.rooms) {
      if (room !== socket.id) {
        await markPlayerDisconnected(room, user.userId);
        socket.to(room).emit('pendu:player_disconnected', { userId: user.userId });
      }
    }
  });
};
