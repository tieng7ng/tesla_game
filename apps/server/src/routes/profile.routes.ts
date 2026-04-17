import { Router, type Router as RouterType } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAuth, type AuthRequest } from '../middlewares/auth.js';

const router: RouterType = Router();
const prisma = new PrismaClient();

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.userId;

    // Fetch user basic info
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, createdAt: true },
    });

    if (!user) {
      res.status(404).json({ error: 'Utilisateur introuvable' });
      return;
    }

    // Fetch all scores for this user
    const scores = await prisma.score.findMany({
      where: { userId },
      orderBy: { playedAt: 'desc' },
      include: {
        room: {
          select: { code: true, game: true, mode: true }
        }
      }
    });

    // Compute basic stats
    const totalGames = scores.length;
    const wins = scores.filter(s => s.result === 'WIN').length;
    const losses = scores.filter(s => s.result === 'LOSE').length;
    const draws = scores.filter(s => s.result === 'DRAW').length;
    
    const totalPoints = scores.reduce((acc, curr) => acc + curr.points, 0);
    const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;

    // Aggregate stats by game type
    const statsByGame = {
      PENDU: { played: 0, wins: 0, points: 0 },
      LOTO: { played: 0, wins: 0, points: 0 },
      BATAILLE_NAVALE: { played: 0, wins: 0, points: 0 }
    };

    scores.forEach((s) => {
      statsByGame[s.game].played++;
      if (s.result === 'WIN') statsByGame[s.game].wins++;
      statsByGame[s.game].points += s.points;
    });

    // Format the history for the frontend (Limit to 10 for performance)
    const history = scores.slice(0, 10).map((s) => ({
      id: s.id,
      game: s.game,
      result: s.result,
      points: s.points,
      playedAt: s.playedAt,
      roomCode: s.room?.code || 'N/A',
      mode: s.room?.mode || 'N/A'
    }));

    res.json({
      username: user.username,
      createdAt: user.createdAt,
      stats: {
        totalPoints,
        totalGames,
        wins,
        losses,
        draws,
        winRate,
        byGame: statsByGame
      },
      history
    });
  } catch (error) {
    console.error('[Profile API]', error);
    res.status(500).json({ error: 'Erreur lors de la récupération du profil' });
  }
});

export default router;
