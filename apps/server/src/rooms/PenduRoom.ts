import {
  PenduState,
  PenduStatus,
  PenduPlayer,
  PenduRoundEndEvent,
  PenduGameOverEvent,
} from '@tesla-game/shared';
import { saveRoom, getRoom, generateUniqueRoomCode, refreshRoomTTL } from './RoomManager.js';

// ── Banque de mots par défaut (à enrichir ou externaliser) ───────────────────
const WORD_BANK = [
  'JAVASCRIPT', 'TYPESCRIPT', 'PROGRAMMATION', 'ORDINATEUR', 'INTELLIGENCE',
  'ALGORITHME', 'ARCHITECTURE', 'RESEAU', 'SERVEUR', 'NAVIGATEUR',
  'BIBLIOTHÈQUE', 'COMPOSANT', 'VARIABLE', 'FONCTION', 'INTERFACE',
  'ABSTRACTION', 'HERITAGE', 'POLYMORPHISME', 'ENCAPSULATION', 'ITERATION',
];

const MAX_MISTAKES = 6;

/** Retourne un mot aléatoire de la banque */
const pickWord = (): string => WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)]!;

/** Construit la version masquée du mot : "J _ _ _ _" */
const buildMaskedWord = (word: string, guessedLetters: string[]): string =>
  word
    .split('')
    .map((letter) => (guessedLetters.includes(letter) ? letter : '_'))
    .join(' ');

/** Vérifie si le mot est entièrement découvert */
const isWordComplete = (word: string, guessedLetters: string[]): boolean =>
  word.split('').every((l) => guessedLetters.includes(l));

// ── Interface état interne (stockée dans Redis) ───────────────────────────────
interface PenduRoomData {
  code: string;
  hostId: string;
  status: PenduStatus;
  players: PenduPlayer[];
  spectators: PenduPlayer[];
  currentWord: string;        // Mot secret (jamais envoyé au client sauf fin de round)
  guessedLetters: string[];
  wrongLetters: string[];
  currentRound: number;
  totalRounds: number;
  maxPlayers: number;
  currentTurnIndex: number;   // Index dans players[] pour le joueur actif
  turnDeadline?: string;
}

type PenduRoomKey = string; // = code de la room

// ── Fonctions publiques ───────────────────────────────────────────────────────

/**
 * Crée une nouvelle room Pendu, la stocke dans Redis, retourne l'état initial.
 */
export const createPenduRoom = async (
  hostId: string,
  username: string,
  options: { totalRounds?: number; maxPlayers?: number } = {},
): Promise<PenduRoomData> => {
  const code = await generateUniqueRoomCode();
  const word = pickWord();

  const room: PenduRoomData = {
    code,
    hostId,
    status: 'WAITING',
    players: [{ userId: hostId, username, score: 0, isConnected: true }],
    spectators: [],
    currentWord: word,
    guessedLetters: [],
    wrongLetters: [],
    currentRound: 1,
    totalRounds: options.totalRounds ?? 3,
    maxPlayers: options.maxPlayers ?? 4,
    currentTurnIndex: 0,
  };

  await saveRoom(code, room);
  return room;
};

/**
 * Ajoute un joueur à une room existante.
 * S'il est WAITING, il rejoint `players`.
 * S'il est PLAYING, il rejoint `spectators`.
 */
export const joinPenduRoom = async (
  code: PenduRoomKey,
  userId: string,
  username: string,
): Promise<{ room: PenduRoomData; role: 'PLAYER' | 'SPECTATOR' } | null> => {
  const room = await getRoom<PenduRoomData>(code);
  if (!room) return null;
  if (!room.spectators) room.spectators = []; // Retro-compatibility

  // Évite les doublons (reconnexion)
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
    room.players.push({ userId, username, score: 0, isConnected: true });
    await saveRoom(code, room);
    return { room, role: 'PLAYER' };
  } else {
    // Already playing or finished -> join as spectator
    room.spectators.push({ userId, username, score: 0, isConnected: true });
    await saveRoom(code, room);
    return { room, role: 'SPECTATOR' };
  }
};

/**
 * L'hôte démarre la partie.
 */
export const startPenduRoom = async (
  code: PenduRoomKey,
  requesterId: string,
): Promise<PenduRoomData | null> => {
  const room = await getRoom<PenduRoomData>(code);
  if (!room || room.hostId !== requesterId || room.status !== 'WAITING') return null;
  if (room.players.length < 2) return null;

  room.status = 'PLAYING';
  room.currentWord = pickWord();
  room.guessedLetters = [];
  room.wrongLetters = [];
  room.currentRound = 1;
  room.currentTurnIndex = 0;

  await saveRoom(code, room);
  return room;
};

/**
 * Traite une tentative de lettre.
 * Retourne l'état mis à jour + un éventuel événement de fin de round/partie.
 */
export interface PenduGuessResult {
  correct: boolean;
  room: PenduRoomData;
  roundEnd?: PenduRoundEndEvent;
  gameOver?: PenduGameOverEvent;
}

export const handlePenduGuess = async (
  code: PenduRoomKey,
  userId: string,
  letter: string,
): Promise<PenduGuessResult | null> => {
  const room = await getRoom<PenduRoomData>(code);
  if (!room || room.status !== 'PLAYING') return null;

  // Vérifier que c'est bien le tour de ce joueur
  const currentPlayer = room.players[room.currentTurnIndex];
  if (!currentPlayer || currentPlayer.userId !== userId) return null;

  const upperLetter = letter.toUpperCase();

  // Ignorer les lettres déjà jouées (sans pénalité)
  if (room.guessedLetters.includes(upperLetter)) {
    return { correct: false, room };
  }

  room.guessedLetters.push(upperLetter);

  const isCorrect = room.currentWord.includes(upperLetter);
  if (!isCorrect) {
    room.wrongLetters.push(upperLetter);
  } else {
    // Bonne lettre : +10 points pour le joueur actif
    currentPlayer.score += 10;
  }

  let roundEnd: PenduRoundEndEvent | undefined;
  let gameOver: PenduGameOverEvent | undefined;

  const wordComplete = isWordComplete(room.currentWord, room.guessedLetters);
  const tooManyMistakes = room.wrongLetters.length >= MAX_MISTAKES;

  if (wordComplete || tooManyMistakes) {
    // ─ Fin du round ─
    const winner = wordComplete ? { ...currentPlayer } : null;
    if (wordComplete) {
      // Bonus pour avoir complété le mot
      currentPlayer.score += 50;
    }

    const publicState = buildPublicState(room);
    roundEnd = {
      winner,
      word: room.currentWord,
      state: { ...publicState, status: 'ROUND_END' },
    };

    if (room.currentRound >= room.totalRounds) {
      // ─ Fin de partie ─
      room.status = 'GAME_OVER';
      const rankings = [...room.players].sort((a, b) => b.score - a.score);
      gameOver = {
        rankings,
        state: { ...publicState, status: 'GAME_OVER', players: rankings },
      };
    } else {
      // ─ Prochain round ─
      room.currentRound++;
      room.currentWord = pickWord();
      room.guessedLetters = [];
      room.wrongLetters = [];
      room.status = 'PLAYING';
      room.currentTurnIndex = 0;
    }
  } else {
    // Passer au joueur suivant (seulement si mauvaise réponse)
    if (!isCorrect) {
      room.currentTurnIndex = (room.currentTurnIndex + 1) % room.players.length;
    }
  }

  await saveRoom(code, room);
  await refreshRoomTTL(code);

  const res: any = { correct: isCorrect, room };
  if (roundEnd) res.roundEnd = roundEnd;
  if (gameOver) res.gameOver = gameOver;
  return res;
};

/** Marque un joueur comme déconnecté */
export const markPlayerDisconnected = async (
  code: PenduRoomKey,
  userId: string,
): Promise<void> => {
  const room = await getRoom<PenduRoomData>(code);
  if (!room) return;
  const player = room.players.find((p) => p.userId === userId);
  if (player) {
    player.isConnected = false;
    await saveRoom(code, room);
  }
};

/**
 * Construit l'état PUBLIC (sans le mot secret) à envoyer aux clients.
 */
export const buildPublicState = (room: PenduRoomData): PenduState => {
  const state: PenduState = {
    roomCode: room.code,
    status: room.status,
    hostId: room.hostId,
    players: room.players,
    spectatorCount: room.spectators ? room.spectators.length : 0,
    guessedLetters: room.guessedLetters,
    wrongLetters: room.wrongLetters,
    maxMistakes: 6, // MAX_MISTAKES
    currentRound: room.currentRound,
    totalRounds: room.totalRounds,
    currentTurnUserId: room.players[room.currentTurnIndex]?.userId ?? null,
    maskedWord: buildMaskedWord(room.currentWord, room.guessedLetters),
  };
  if (room.turnDeadline) {
    state.turnDeadline = room.turnDeadline;
  }
  return state;
};
