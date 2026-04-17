import { z } from 'zod';

export type BatailleStatus = 'WAITING' | 'PLACING_SHIPS' | 'PLAYING' | 'GAME_OVER';

export interface ShipDesign {
  id: string;
  name: string;
  size: number;
}

export const SHIPS: ShipDesign[] = [
  { id: 'carrier', name: 'Porte-avions', size: 5 },
  { id: 'battleship', name: 'Croiseur', size: 4 },
  { id: 'cruiser', name: 'Contre-torpilleur', size: 3 },
  { id: 'submarine', name: 'Sous-marin', size: 3 },
  { id: 'destroyer', name: 'Torpilleur', size: 2 },
];

export type Orientation = 'HORIZONTAL' | 'VERTICAL';

export interface ShipPlacement {
  shipId: string;
  x: number; // 0-9
  y: number; // 0-9
  orientation: Orientation;
}

export type ShotResult = 'MISS' | 'HIT' | 'SUNK' | 'ALREADY_SHOT';

export interface ShotAction {
  x: number;
  y: number;
  result: ShotResult;
  sunkShipId?: string; // If SUNK
}

export interface BataillePlayer {
  userId: string;
  username: string;
  isReady: boolean;
  score: number;
  isConnected: boolean;
  // Note: placements and remaining ships are NOT sent to the other player! 
  // Public state only gets hits/misses radar
}

// Internal server-side state adds private data
export interface BataillePlayerPrivate extends BataillePlayer {
  ships: ShipPlacement[];
  shotsSent: ShotAction[];     // Tirs que le joueur a envoyés
  shotsReceived: ShotAction[]; // Tirs que le joueur a reçus (la vue ennemie)
}

export interface BatailleState {
  roomCode: string;
  status: BatailleStatus;
  hostId: string;
  currentTurnUserId: string | null;
  players: BataillePlayer[];
  spectatorCount: number;
  // Actions du joueur courant connecté (sécurisé)
  myShotsSent: ShotAction[];
  myShotsReceived: ShotAction[];
  // Données exclusives au mode Spectateur (grilles complètes des 2 joueurs)
  spectatorData?: {
    player1Id: string;
    player1Ships: ShipPlacement[];
    player2Id: string;
    player2Ships: ShipPlacement[];
  };
}

export const createBatailleRoomSchema = z.object({
  // Always 2 players
});

export const shipPlacementSchema = z.object({
  shipId: z.string(),
  x: z.number().int().min(0).max(9),
  y: z.number().int().min(0).max(9),
  orientation: z.enum(['HORIZONTAL', 'VERTICAL'])
});

export const submitFleetSchema = z.object({
  placements: z.array(shipPlacementSchema).length(SHIPS.length)
});

export const fireShotSchema = z.object({
  x: z.number().int().min(0).max(9),
  y: z.number().int().min(0).max(9)
});

export interface BatailleShotEvent {
  shooterId: string;
  action: ShotAction;
  nextTurnUserId: string | null;
  state: BatailleState;
  emittedAt?: number;
}

export interface BatailleGameOverEvent {
  winner: BataillePlayer;
  state: BatailleState;
  emittedAt?: number;
}
