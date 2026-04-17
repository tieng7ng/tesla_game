import { z } from 'zod';

export type LotoStatus = 'WAITING' | 'PLAYING' | 'GAME_OVER';
export type LotoMode = 'MANUAL' | 'SPEED';

export const LOTO_MAX_NUMBERS = 90;
export const LOTO_GRID_SIZE = 15;

export interface LotoPlayer {
  userId: string;
  username: string;
  grid: number[]; // 15 numbers
  score: number;
  isConnected: boolean;
  // checkedNumbers supprimé : le cochage est géré localement par chaque client.
  // La validation du bingo est faite côté serveur (grid vs drawnNumbers).
}

export interface LotoState {
  roomCode: string;
  status: LotoStatus;
  mode: LotoMode;
  hostId: string;
  players: LotoPlayer[];
  spectatorCount: number;
  drawnNumbers: number[]; // All numbers that have been drawn
  lastDrawnNumber: number | null;
  speedIntervalMs?: number; // Only used in SPEED mode
}

// Emitted when a new number is drawn
export interface LotoDrawEvent {
  number: number;
  drawnNumbers: number[];
  state: LotoState;
  emittedAt?: number;
}

// Emitted when someone shouts bingo
export interface LotoGameOverEvent {
  winner: LotoPlayer;
  state: LotoState;
  emittedAt?: number;
}

export const createLotoRoomSchema = z.object({
  maxPlayers: z.number().int().min(2).max(8).default(8),
  mode: z.enum(['MANUAL', 'SPEED']).default('MANUAL'),
  speedInterval: z.number().int().min(1000).max(10000).optional() // in ms
});

export const lotoMarkSchema = z.object({
  number: z.number().int().min(1).max(90)
});
