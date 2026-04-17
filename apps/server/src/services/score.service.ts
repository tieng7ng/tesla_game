import { PrismaClient, GameType, GameMode, Result, RoomStatus } from '@prisma/client';

const prisma = new PrismaClient();

export interface PlayerScoreData {
  userId: string;
  result: Result;
  score: number;
}

export const saveGameScores = async (data: {
  code: string;
  game: GameType;
  mode: GameMode;
  hostId: string;
  players: PlayerScoreData[];
}): Promise<void> => {
  try {
    // Transaction pour assurer l'intégrité de toutes les écritures
    await prisma.$transaction(async (tx) => {
      // Upsert de la GameRoom
      const room = await tx.gameRoom.upsert({
        where: { code: data.code },
        update: {
          status: RoomStatus.FINISHED,
          finishedAt: new Date(),
        },
        create: {
          code: data.code,
          game: data.game,
          mode: data.mode,
          status: RoomStatus.FINISHED,
          hostId: data.hostId,
          finishedAt: new Date(),
        },
      });

      // Upsert RoomPlayers et creation de Score pour chaque joueur
      for (const p of data.players) {
        await tx.roomPlayer.upsert({
          where: {
            roomId_userId: {
              roomId: room.id,
              userId: p.userId,
            },
          },
          update: { result: p.result },
          create: {
            roomId: room.id,
            userId: p.userId,
            result: p.result,
          },
        });

        await tx.score.create({
          data: {
            userId: p.userId,
            roomId: room.id,
            game: data.game,
            result: p.result,
            points: p.score,
          },
        });
      }
    });
    console.log(`[Scores] Enregistrement BDD réussi pour la room ${data.code} (${data.game})`);
  } catch (err) {
    console.error(`[Scores] Erreur de sauvegarde en BDD pour la room ${data.code}:`, err);
  }
};
