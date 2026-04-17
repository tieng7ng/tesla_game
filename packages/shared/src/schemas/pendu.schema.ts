import { z } from 'zod';

// ── Événements Client → Serveur ──────────────────────────────────────────────

/** Événement émis par un client pour deviner une lettre */
export const penduGuessSchema = z.object({
  letter: z.string().length(1, 'Une seule lettre').toUpperCase(),
});
export type PenduGuessEvent = z.infer<typeof penduGuessSchema>;

/** Création d'une room Pendu */
export const createPenduRoomSchema = z.object({
  maxPlayers: z.number().int().min(2).max(8).default(4),
  rounds: z.number().int().min(1).max(10).default(3),
});
export type CreatePenduRoomInput = z.infer<typeof createPenduRoomSchema>;

/** Rejoindre une room par code */
export const joinRoomSchema = z.object({
  code: z.string().length(6, 'Le code doit faire 6 caractères').toUpperCase(),
});
export type JoinRoomInput = z.infer<typeof joinRoomSchema>;

// ── État de la partie ─────────────────────────────────────────────────────────

/** Le statut d'une room Pendu */
export type PenduStatus = 'WAITING' | 'PLAYING' | 'ROUND_END' | 'GAME_OVER';

/** Joueur dans la room */
export interface PenduPlayer {
  userId: string;
  username: string;
  score: number;
  isConnected: boolean;
}

/** État complet d'une partie Pendu (partagé client/serveur) */
export interface PenduState {
  roomCode: string;
  status: PenduStatus;
  players: PenduPlayer[];
  spectatorCount: number;
  hostId: string;
  /** Affichage masqué du mot : ex. "_ é _ _ _ _" */
  maskedWord: string;
  /** Lettres déjà jouées (toutes), pour afficher sur le clavier */
  guessedLetters: string[];
  /** Lettres incorrectes uniquement (compte les fautes) */
  wrongLetters: string[];
  /** Nombre max de fautes autorisées (ex. 6 pour un pendu classique) */
  maxMistakes: number;
  /** Round en cours (1-indexed) */
  currentRound: number;
  totalRounds: number;
  /** userId du joueur dont c'est le tour (null si spectateur/fin) */
  currentTurnUserId: string | null;
  /** timestamp UTC de fin de tour (pour l'anti-AFK, optionnel) */
  turnDeadline?: string;
}

// ── Événements Serveur → Client ───────────────────────────────────────────────

export interface PenduStateEvent {
  state: PenduState;
}

export interface PenduGuessResultEvent {
  letter: string;
  correct: boolean;
  state: PenduState;
}

export interface PenduRoundEndEvent {
  winner: PenduPlayer | null; // null = personne (max fautes atteint)
  word: string;               // Révèle le mot à la fin du round
  state: PenduState;
}

export interface PenduGameOverEvent {
  rankings: PenduPlayer[]; // Trié par score décroissant
  state: PenduState;
}
