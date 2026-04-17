import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./RoomManager.js', () => ({
  getRoom: vi.fn(),
  saveRoom: vi.fn().mockResolvedValue(undefined),
  refreshRoomTTL: vi.fn().mockResolvedValue(undefined),
  generateUniqueRoomCode: vi.fn().mockResolvedValue('ABCD'),
}));

import { buildPublicState, fireShot } from './BatailleNavaleRoom.js';
import type { BatailleRoomData } from './BatailleNavaleRoom.js';
import { getRoom, saveRoom, refreshRoomTTL } from './RoomManager.js';
import type { ShipPlacement, ShotAction } from '@tesla-game/shared';

// ─────────────────────────────────────────────────────────────────────────────
// buildPublicState
// ─────────────────────────────────────────────────────────────────────────────
describe('buildPublicState', () => {
  it('masque les navires et les tirs de l\'adversaire pour un joueur', () => {
    const room = makeRoom();
    const state = buildPublicState(room, 'p1');
    // Le joueur ne voit que ses propres tirs
    expect(state.myShotsSent).toEqual([]);
    expect(state.myShotsReceived).toEqual([]);
    // Les données spectateur ne sont PAS exposées aux joueurs
    expect(state.spectatorData).toBeUndefined();
  });

  it('expose le bon userId dans currentTurnUserId pendant la phase PLAYING', () => {
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    const state = buildPublicState(room, 'p1');
    expect(state.currentTurnUserId).toBe('p1');
  });

  it('expose currentTurnUserId=null hors de la phase PLAYING', () => {
    const room = makeRoom({ status: 'PLACING_SHIPS' });
    const state = buildPublicState(room, 'p1');
    expect(state.currentTurnUserId).toBeNull();
  });

  it('inclut le bon nombre de spectateurs', () => {
    const room = makeRoom();
    room.spectators = [{ userId: 's1', username: 'Spec', isReady: true, score: 0, isConnected: true }];
    const state = buildPublicState(room, 'p1');
    expect(state.spectatorCount).toBe(1);
  });

  it('expose spectatorData uniquement pour un observateur pendant la partie', () => {
    const room = makeRoom({ status: 'PLAYING' });
    // userId inconnu → identifié comme spectateur
    const state = buildPublicState(room, 'spectateur');
    expect(state.spectatorData).toBeDefined();
    expect(state.spectatorData?.player1Id).toBe('p1');
    expect(state.spectatorData?.player2Id).toBe('p2');
  });

  it('ne donne pas spectatorData au spectateur si la room est en WAITING', () => {
    const room = makeRoom({ status: 'WAITING' });
    const state = buildPublicState(room, 'spectateur');
    expect(state.spectatorData).toBeUndefined();
  });

  it('retourne les tirs envoyés et reçus du joueur courant', () => {
    const shot: ShotAction = { x: 3, y: 4, result: 'MISS' };
    const room = makeRoom({ status: 'PLAYING' });
    room.players[0]!.shotsSent = [shot];
    room.players[0]!.shotsReceived = [shot];

    const state = buildPublicState(room, 'p1');
    expect(state.myShotsSent).toEqual([shot]);
    expect(state.myShotsReceived).toEqual([shot]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// fireShot
// ─────────────────────────────────────────────────────────────────────────────
describe('fireShot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveRoom).mockResolvedValue(undefined);
    vi.mocked(refreshRoomTTL).mockResolvedValue(undefined);
  });

  it('retourne success=false si la room est introuvable', async () => {
    vi.mocked(getRoom).mockResolvedValue(null);
    const result = await fireShot('CODE', 'p1', 0, 0);
    expect(result.success).toBe(false);
    expect(result.room).toBeNull();
  });

  it('retourne success=false si la room n\'est pas en phase PLAYING', async () => {
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ status: 'PLACING_SHIPS' }));
    const result = await fireShot('CODE', 'p1', 0, 0);
    expect(result.success).toBe(false);
  });

  it('retourne success=false si ce n\'est pas le tour du tireur', async () => {
    // currentTurnIndex=0 → c'est le tour de p1, mais on envoie p2
    vi.mocked(getRoom).mockResolvedValue(makeRoom({ status: 'PLAYING', currentTurnIndex: 0 }));
    const result = await fireShot('CODE', 'p2', 0, 0);
    expect(result.success).toBe(false);
  });

  it('retourne success=false si la case a déjà été tirée', async () => {
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    room.players[0]!.shotsSent = [{ x: 3, y: 3, result: 'MISS' }];
    vi.mocked(getRoom).mockResolvedValue(room);
    const result = await fireShot('CODE', 'p1', 3, 3);
    expect(result.success).toBe(false);
  });

  it('retourne result=MISS quand le tir ne touche aucun navire', async () => {
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    // p2 a un destroyer en (0,0)-(1,0) → tirer en (5,5) → MISS
    vi.mocked(getRoom).mockResolvedValue(room);
    const result = await fireShot('CODE', 'p1', 5, 5);
    expect(result.success).toBe(true);
    expect(result.action?.result).toBe('MISS');
  });

  it('change le tour après un MISS', async () => {
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    vi.mocked(getRoom).mockResolvedValue(room);
    const result = await fireShot('CODE', 'p1', 5, 5);
    expect(result.success).toBe(true);
    expect(result.room?.currentTurnIndex).toBe(1); // tour passé à p2
  });

  it('retourne result=HIT quand le tir touche un navire sans le couler', async () => {
    // Le destroyer de p2 est en (0,0)-(1,0) : toucher (0,0) → HIT (pas encore coulé)
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    vi.mocked(getRoom).mockResolvedValue(room);
    const result = await fireShot('CODE', 'p1', 0, 0);
    expect(result.success).toBe(true);
    expect(result.action?.result).toBe('HIT');
  });

  it('ne change pas le tour après un HIT (le joueur rejoue)', async () => {
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    vi.mocked(getRoom).mockResolvedValue(room);
    const result = await fireShot('CODE', 'p1', 0, 0);
    expect(result.room?.currentTurnIndex).toBe(0); // tour inchangé
  });

  it('retourne result=SUNK quand toutes les cases du navire sont touchées', async () => {
    // Le destroyer de p2 est en (0,0)-(1,0) : taille 2
    // On simule (0,0) déjà touché via shotsReceived, puis on tire en (1,0)
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    room.players[1]!.shotsReceived = [{ x: 0, y: 0, result: 'HIT' }];
    vi.mocked(getRoom).mockResolvedValue(room);
    const result = await fireShot('CODE', 'p1', 1, 0);
    expect(result.action?.result).toBe('SUNK');
    expect(result.action?.sunkShipId).toBe('destroyer');
  });

  it('détecte la victoire quand le compteur de hits atteint 17 (totalité de la flotte)', async () => {
    // La condition de victoire compare totalShipHits >= SHIPS.reduce(sum+size, 0) = 17.
    // On pré-remplit 16 hits existants (positions fictives), puis on tire sur (0,0) qui
    // touche le destroyer → result=HIT, total=17 → gameOver=true.
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    const preHits: ShotAction[] = Array.from({ length: 16 }, (_, i) => ({
      x: i % 10,
      y: Math.floor(i / 10) + 5, // lignes 5-6, hors des navires déclarés → pas de conflit
      result: 'HIT' as const,
    }));
    room.players[1]!.shotsReceived = preHits;
    vi.mocked(getRoom).mockResolvedValue(room);

    const result = await fireShot('CODE', 'p1', 0, 0); // touche le destroyer → HIT → total=17
    expect(result.gameOver).toBe(true);
    expect(result.room?.status).toBe('GAME_OVER');
  });

  it('sauvegarde la room et rafraîchit le TTL après un tir valide', async () => {
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    vi.mocked(getRoom).mockResolvedValue(room);
    await fireShot('CODE', 'p1', 5, 5);
    expect(saveRoom).toHaveBeenCalledOnce();
    expect(refreshRoomTTL).toHaveBeenCalledOnce();
  });

  it('ajoute le tir dans shotsSent du tireur et shotsReceived de la cible', async () => {
    const room = makeRoom({ status: 'PLAYING', currentTurnIndex: 0 });
    vi.mocked(getRoom).mockResolvedValue(room);
    const result = await fireShot('CODE', 'p1', 5, 5);
    const updatedRoom = result.room!;
    expect(updatedRoom.players[0]!.shotsSent).toHaveLength(1);
    expect(updatedRoom.players[1]!.shotsReceived).toHaveLength(1);
    expect(updatedRoom.players[0]!.shotsSent[0]).toMatchObject({ x: 5, y: 5 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Flotte minimale pour p2 : un destroyer en (0,0)→(1,0) */
const P2_SHIPS: ShipPlacement[] = [
  { shipId: 'destroyer', x: 0, y: 0, orientation: 'HORIZONTAL' },
];

function makeRoom(overrides: {
  status?: BatailleRoomData['status'];
  currentTurnIndex?: number;
} = {}): BatailleRoomData {
  return {
    code: 'CODE',
    hostId: 'p1',
    status: overrides.status ?? 'PLAYING',
    currentTurnIndex: overrides.currentTurnIndex ?? 0,
    spectators: [],
    players: [
      {
        userId: 'p1',
        username: 'Alice',
        isReady: true,
        score: 0,
        isConnected: true,
        ships: [],
        shotsSent: [],
        shotsReceived: [],
      },
      {
        userId: 'p2',
        username: 'Bob',
        isReady: true,
        score: 0,
        isConnected: true,
        ships: P2_SHIPS,
        shotsSent: [],
        shotsReceived: [],
      },
    ],
  };
}
