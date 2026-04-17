const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export type GameType = 'PENDU' | 'LOTO' | 'BATAILLE_NAVALE';
export type GameResult = 'WIN' | 'LOSE' | 'DRAW';

export interface ProfileHistoryItem {
  id: string;
  game: GameType;
  result: GameResult;
  points: number;
  playedAt: string;
  roomCode: string;
  mode: string;
}

export interface ProfileStats {
  totalPoints: number;
  totalGames: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  byGame: {
    PENDU: { played: number; wins: number; points: number };
    LOTO: { played: number; wins: number; points: number };
    BATAILLE_NAVALE: { played: number; wins: number; points: number };
  };
}

export interface ProfileData {
  username: string;
  createdAt: string;
  stats: ProfileStats;
  history: ProfileHistoryItem[];
}

const handleResponse = async <T>(res: Response): Promise<T> => {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Erreur HTTP ${res.status}`);
  }
  return (await res.json()) as T;
};

export const profileApi = {
  getProfile: (accessToken: string): Promise<ProfileData> =>
    fetch(`${API_BASE}/api/profile/me`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }).then(res => handleResponse<ProfileData>(res)),
};
