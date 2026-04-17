import { redis } from '../db/redis.js';
import { generateUniqueRoomCode, getRoom, saveRoom, refreshRoomTTL } from './RoomManager.js';
import { LotoState, LotoStatus, LotoPlayer, LotoMode, LOTO_MAX_NUMBERS, LOTO_GRID_SIZE } from '@tesla-game/shared';

// Type interne conservé dans Redis
export interface LotoRoomData {
  code: string;
  hostId: string;
  status: LotoStatus;
  mode: LotoMode;
  speedIntervalMs?: number;
  players: LotoPlayer[];
  spectators: LotoPlayer[];
  drawnNumbers: number[];
  availableNumbers: number[];
  maxPlayers: number;
}

/** Génère une grille aléatoire de 15 numéros triés (de 1 à 90) */
export const generateLotoGrid = (): number[] => {
  const nums = new Set<number>();
  while (nums.size < LOTO_GRID_SIZE) {
    nums.add(Math.floor(Math.random() * LOTO_MAX_NUMBERS) + 1);
  }
  return Array.from(nums).sort((a, b) => a - b);
};

export const buildPublicState = (room: LotoRoomData): LotoState => {
  const state: LotoState = {
    roomCode: room.code,
    status: room.status,
    mode: room.mode,
    hostId: room.hostId,
    players: room.players,
    spectatorCount: room.spectators ? room.spectators.length : 0,
    drawnNumbers: room.drawnNumbers,
    lastDrawnNumber: room.drawnNumbers.length > 0 ? room.drawnNumbers[room.drawnNumbers.length - 1]! : null,
  };
  if (room.speedIntervalMs !== undefined) {
    state.speedIntervalMs = room.speedIntervalMs;
  }
  return state;
};

export const createLotoRoom = async (
  hostId: string,
  username: string,
  options: { mode?: LotoMode; maxPlayers?: number; speedInterval?: number } = {},
): Promise<LotoRoomData> => {
  const code = await generateUniqueRoomCode();

  // On pré-remplit la liste des numéros disponibles de 1 à 90
  const availableNumbers: number[] = Array.from({ length: LOTO_MAX_NUMBERS }, (_, i) => i + 1);

  const room: LotoRoomData = {
    code,
    hostId,
    status: 'WAITING',
    mode: options.mode ?? 'MANUAL',
    players: [{
      userId: hostId,
      username,
      grid: generateLotoGrid(),
      score: 0,
      isConnected: true,
    }],
    spectators: [],
    drawnNumbers: [],
    availableNumbers,
    maxPlayers: options.maxPlayers ?? 8,
  };

  if (options.mode === 'SPEED') {
    room.speedIntervalMs = options.speedInterval ?? 3000;
  }

  await saveRoom(code, room);
  return room;
};

export const joinLotoRoom = async (
  code: string,
  userId: string,
  username: string,
): Promise<{ room: LotoRoomData; role: 'PLAYER' | 'SPECTATOR' } | null> => {
  const room = await getRoom<LotoRoomData>(code);
  if (!room) return null;
  if (!room.spectators) room.spectators = [];

  const existingPlayerIndex = room.players.findIndex((p) => p.userId === userId);
  if (existingPlayerIndex !== -1) {
    room.players[existingPlayerIndex]!.isConnected = true;
    await saveRoom(code, room);
    return { room, role: 'PLAYER' };
  }

  const existingSpectatorIndex = room.spectators.findIndex((p) => p.userId === userId);
  if (existingSpectatorIndex !== -1) {
    return { room, role: 'SPECTATOR' };
  }

  if (room.status === 'WAITING') {
    if (room.players.length >= room.maxPlayers) return null;
    room.players.push({
      userId,
      username,
      grid: generateLotoGrid(),
      score: 0,
      isConnected: true,
    });
    await saveRoom(code, room);
    return { room, role: 'PLAYER' };
  } else {
    // Join as spectator
    room.spectators.push({
      userId,
      username,
      grid: [], // Empty grid for spec
      score: 0,
      isConnected: true,
    });
    await saveRoom(code, room);
    return { room, role: 'SPECTATOR' };
  }
};

export const drawLotoNumber = async (code: string): Promise<{ number: number | null; room: LotoRoomData | null }> => {
  const lockKey = `lock:loto:draw:${code}`;
  const lock = await redis.set(lockKey, 'LOCKED', 'EX', 2, 'NX');
  if (!lock) return { number: null, room: null };

  try {
    const room = await getRoom<LotoRoomData>(code);
    if (!room || room.status !== 'PLAYING') return { number: null, room: null };

    if (room.availableNumbers.length === 0) return { number: null, room };

    const randomIndex = Math.floor(Math.random() * room.availableNumbers.length);
    const drawnNumber = room.availableNumbers.splice(randomIndex, 1)[0]!;

    room.drawnNumbers.push(drawnNumber);

    await saveRoom(code, room);
    await refreshRoomTTL(code);
    
    return { number: drawnNumber, room };
  } finally {
    await redis.del(lockKey);
  }
};

export const checkLotoBingo = async (code: string, userId: string): Promise<{ bingo: boolean; room: LotoRoomData | null }> => {
  const room = await getRoom<LotoRoomData>(code);
  if (!room || room.status !== 'PLAYING') return { bingo: false, room: null };

  const player = room.players.find(p => p.userId === userId);
  if (!player) return { bingo: false, room };

  // Un bingo est valide si TOUS les numéros de sa grille ont bien été tirés
  const hasBingo = player.grid.every(num => room.drawnNumbers.includes(num));

  if (hasBingo) {
    room.status = 'GAME_OVER';
    player.score = 100; // 100 points pour le vainqueur
    await saveRoom(code, room);
  }

  return { bingo: hasBingo, room };
};

export const markPlayerDisconnected = async (
  code: string,
  userId: string,
): Promise<void> => {
  const room = await getRoom<LotoRoomData>(code);
  if (!room) return;
  const player = room.players.find((p) => p.userId === userId);
  if (player) {
    player.isConnected = false;
    await saveRoom(code, room);
  }
};
