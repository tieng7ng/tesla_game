import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks déclarés AVANT les imports qui les utilisent ──────────────────────
vi.mock('./RoomManager.js', () => ({
  getRoom: vi.fn(),
  saveRoom: vi.fn().mockResolvedValue(undefined),
  generateUniqueRoomCode: vi.fn().mockResolvedValue('ABCD'),
  refreshRoomTTL: vi.fn().mockResolvedValue(undefined),
}));

import { generateLotoGrid, checkLotoBingo } from './LotoRoom.js';
import type { LotoRoomData } from './LotoRoom.js';
import { getRoom, saveRoom } from './RoomManager.js';

// ─────────────────────────────────────────────────────────────────────────────
// generateLotoGrid
// ─────────────────────────────────────────────────────────────────────────────
describe('generateLotoGrid', () => {
  it('génère exactement 15 numéros', () => {
    expect(generateLotoGrid()).toHaveLength(15);
  });

  it('génère uniquement des numéros entre 1 et 90 inclus', () => {
    const grid = generateLotoGrid();
    expect(grid.every(n => n >= 1 && n <= 90)).toBe(true);
  });

  it('ne contient pas de doublons', () => {
    const grid = generateLotoGrid();
    expect(new Set(grid).size).toBe(15);
  });

  it('est trié par ordre croissant', () => {
    const grid = generateLotoGrid();
    expect(grid).toEqual([...grid].sort((a, b) => a - b));
  });

  it('produit des grilles différentes à chaque appel (aléatoire)', () => {
    // Probabilité de collision : quasi nulle sur 10 appels
    const grids = Array.from({ length: 10 }, () => generateLotoGrid().join(','));
    expect(new Set(grids).size).toBeGreaterThan(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// checkLotoBingo
// ─────────────────────────────────────────────────────────────────────────────
describe('checkLotoBingo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveRoom).mockResolvedValue(undefined);
  });

  it('retourne bingo=false si la room est introuvable', async () => {
    vi.mocked(getRoom).mockResolvedValue(null);
    const result = await checkLotoBingo('XXXX', 'user1');
    expect(result).toEqual({ bingo: false, room: null });
  });

  it('retourne bingo=false si la room n\'est pas en phase PLAYING', async () => {
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ status: 'WAITING', grid: [1], drawnNumbers: [1] }));
    const result = await checkLotoBingo('CODE', 'user1');
    expect(result).toEqual({ bingo: false, room: null });
  });

  it('retourne bingo=false si le joueur n\'est pas dans la room', async () => {
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ drawnNumbers: [1, 2, 3] }));
    const result = await checkLotoBingo('CODE', 'inconnu');
    expect(result.bingo).toBe(false);
    expect(result.room).toBeDefined();
  });

  it('retourne bingo=false si certains numéros de la grille n\'ont pas encore été tirés', async () => {
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ grid: [1, 2, 3], drawnNumbers: [1, 2] }));
    const result = await checkLotoBingo('CODE', 'user1');
    expect(result.bingo).toBe(false);
    expect(saveRoom).not.toHaveBeenCalled();
  });

  it('retourne bingo=false si aucun numéro n\'a été tiré', async () => {
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ grid: [1, 2, 3], drawnNumbers: [] }));
    const result = await checkLotoBingo('CODE', 'user1');
    expect(result.bingo).toBe(false);
  });

  it('valide le bingo quand tous les numéros de la grille sont tirés', async () => {
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ grid: [5, 12, 33], drawnNumbers: [5, 12, 33, 7, 90] }));
    const result = await checkLotoBingo('CODE', 'user1');
    expect(result.bingo).toBe(true);
  });

  it('passe la room en GAME_OVER lors d\'un bingo valide', async () => {
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ grid: [1, 2, 3], drawnNumbers: [1, 2, 3] }));
    const result = await checkLotoBingo('CODE', 'user1');
    expect(result.room?.status).toBe('GAME_OVER');
  });

  it('attribue 100 points au vainqueur lors d\'un bingo valide', async () => {
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ grid: [1, 2, 3], drawnNumbers: [1, 2, 3] }));
    const result = await checkLotoBingo('CODE', 'user1');
    const winner = result.room?.players.find(p => p.userId === 'user1');
    expect(winner?.score).toBe(100);
  });

  it('sauvegarde la room lors d\'un bingo valide', async () => {
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ grid: [1, 2, 3], drawnNumbers: [1, 2, 3] }));
    await checkLotoBingo('CODE', 'user1');
    expect(saveRoom).toHaveBeenCalledOnce();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function makeRoom(overrides: {
  grid?: number[];
  drawnNumbers?: number[];
  status?: LotoRoomData['status'];
} = {}): LotoRoomData {
  return {
    code: 'CODE',
    hostId: 'user1',
    status: overrides.status ?? 'PLAYING',
    mode: 'MANUAL',
    players: [{
      userId: 'user1',
      username: 'Alice',
      grid: overrides.grid ?? [1, 2, 3, 4, 5],
      score: 0,
      isConnected: true,
    }],
    spectators: [],
    drawnNumbers: overrides.drawnNumbers ?? [],
    availableNumbers: [],
    maxPlayers: 8,
  };
}
