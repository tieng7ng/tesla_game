import { create } from 'zustand';
import type { PenduState, PenduRoundEndEvent, PenduGameOverEvent } from '@tesla-game/shared';
import { getSocket } from '../socket/socket';

interface PenduStoreState {
  roomCode: string | null;
  role: 'PLAYER' | 'SPECTATOR' | null;
  gameState: PenduState | null;
  lastGuess: { letter: string; correct: boolean } | null;
  roundEnd: PenduRoundEndEvent | null;
  gameOver: PenduGameOverEvent | null;
  isConnecting: boolean;
  error: string | null;

  // Actions
  createRoom: (options?: { maxPlayers?: number; rounds?: number }) => void;
  joinRoom: (code: string) => void;
  startGame: () => void;
  guessLetter: (letter: string) => void;
  leaveRoom: () => void;
  listenToEvents: () => void;
  clearRoundEnd: () => void;
  clearGameOver: () => void;
  clearError: () => void;
}

export const usePenduStore = create<PenduStoreState>()((set, get) => ({
  roomCode: null,
  role: null,
  gameState: null,
  lastGuess: null,
  roundEnd: null,
  gameOver: null,
  isConnecting: false,
  error: null,

  createRoom: (options = {}) => {
    const socket = getSocket();
    set({ isConnecting: true, error: null });
    socket.emit('pendu:create', options);
  },

  joinRoom: (code: string) => {
    const socket = getSocket();
    set({ isConnecting: true, error: null });
    socket.emit('pendu:join', { code: code.toUpperCase() });
  },

  startGame: () => {
    const socket = getSocket();
    const { roomCode } = get();
    if (!roomCode) return;
    socket.emit('pendu:start', { code: roomCode });
  },

  guessLetter: (letter: string) => {
    const socket = getSocket();
    const { roomCode } = get();
    if (!roomCode) return;
    socket.emit('pendu:guess', { code: roomCode, letter: letter.toUpperCase() });
  },

  leaveRoom: () => {
    set({ roomCode: null, role: null, gameState: null, lastGuess: null, roundEnd: null, gameOver: null });
  },

  listenToEvents: () => {
    const socket = getSocket();

    const processEvent = (cb: () => void) => {
      const { role } = get();
      if (role === 'SPECTATOR') setTimeout(cb, 3000);
      else cb();
    };

    // Supprime les anciens listeners avant de les réenregistrer (évite les doublons)
    socket.off('pendu:created');
    socket.off('pendu:joined');
    socket.off('pendu:state');
    socket.off('pendu:guess_result');
    socket.off('pendu:round_end');
    socket.off('pendu:game_over');
    socket.off('pendu:error');
    socket.off('pendu:player_disconnected');
    socket.off('error');

    // Room créée
    socket.on('pendu:created', ({ code, state }: { code: string; state: PenduState }) => {
      set({ roomCode: code, role: 'PLAYER', gameState: state, isConnecting: false });
    });

    // Room rejointe
    socket.on('pendu:joined', ({ code, role }: { code: string; role: 'PLAYER' | 'SPECTATOR' }) => {
      set({ roomCode: code, role, isConnecting: false });
    });

    // Mise à jour d'état (broadcast)
    socket.on('pendu:state', ({ state }: { state: PenduState }) => {
      processEvent(() => set({ gameState: state, isConnecting: false }));
    });

    // Résultat d'une tentative de lettre
    socket.on('pendu:guess_result', ({ letter, correct, state }: { letter: string; correct: boolean; state: PenduState }) => {
      processEvent(() => set({ gameState: state, lastGuess: { letter, correct } }));
    });

    // Fin de round
    socket.on('pendu:round_end', (event: PenduRoundEndEvent) => {
      processEvent(() => set({ roundEnd: event, gameState: event.state }));
    });

    // Fin de partie
    socket.on('pendu:game_over', (event: PenduGameOverEvent) => {
      processEvent(() => set({ gameOver: event, gameState: event.state }));
    });

    // Erreur serveur Pendu
    socket.on('pendu:error', ({ message }: { message: string }) => {
      set({ error: message, isConnecting: false });
    });

    // Erreurs globales (rate-limit, auth, network)
    socket.on('error', (err: any) => {
      set({ error: err.message || 'Erreur serveur', isConnecting: false });
    });

    // Joueur déconnecté
    socket.on('pendu:player_disconnected', ({ userId }: { userId: string }) => {
      const { gameState } = get();
      if (!gameState) return;
      set({
        gameState: {
          ...gameState,
          players: gameState.players.map((p) =>
            p.userId === userId ? { ...p, isConnected: false } : p
          ),
        },
      });
    });
  },

  clearRoundEnd: () => set({ roundEnd: null }),
  clearGameOver: () => set({ gameOver: null }),
  clearError: () => set({ error: null }),
}));
