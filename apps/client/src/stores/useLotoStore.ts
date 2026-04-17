import { create } from 'zustand';
import type { LotoState, LotoGameOverEvent, LotoDrawEvent, LotoMode } from '@tesla-game/shared';
import { getSocket } from '../socket/socket';

interface LotoStoreState {
  roomCode: string | null;
  role: 'PLAYER' | 'SPECTATOR' | null;
  gameState: LotoState | null;
  gameOver: LotoGameOverEvent | null;
  /** Numéros cochés manuellement par le joueur — état purement local, jamais envoyé au serveur */
  markedNumbers: number[];
  isConnecting: boolean;
  error: string | null;

  createRoom: (options?: { maxPlayers?: number; mode?: LotoMode; speedInterval?: number }) => void;
  joinRoom: (code: string) => void;
  startGame: () => void;
  drawNumber: () => void;
  /**
   * Coche ou décoche un numéro sur le carton du joueur.
   * Le cochage n'est autorisé que si le numéro a bien été tiré (drawnNumbers).
   * Aucun événement socket n'est émis — la validation reste côté serveur au moment du bingo.
   */
  markNumber: (number: number) => void;
  callBingo: () => void;
  leaveRoom: () => void;
  clearError: () => void;
  listenToEvents: () => void;
}

export const useLotoStore = create<LotoStoreState>()((set, get) => ({
  roomCode: null,
  role: null,
  gameState: null,
  gameOver: null,
  markedNumbers: [],
  isConnecting: false,
  error: null,

  createRoom: (options = {}) => {
    const socket = getSocket();
    set({ isConnecting: true, error: null });
    socket.emit('loto:create', options);
  },

  joinRoom: (code: string) => {
    const socket = getSocket();
    set({ isConnecting: true, error: null });
    socket.emit('loto:join', { code: code.toUpperCase() });
  },

  startGame: () => {
    const { roomCode } = get();
    if (!roomCode) return;
    getSocket().emit('loto:start', { code: roomCode });
  },

  drawNumber: () => {
    const { roomCode } = get();
    if (!roomCode) return;
    getSocket().emit('loto:draw', { code: roomCode });
  },

  markNumber: (number: number) => {
    const { gameState, markedNumbers } = get();
    if (!gameState) return;
    // Interdit de cocher un numéro qui n'a pas encore été tiré
    if (!gameState.drawnNumbers.includes(number)) return;
    // Toggle : coche si absent, décoche si déjà présent
    const updated = markedNumbers.includes(number)
      ? markedNumbers.filter((n) => n !== number)
      : [...markedNumbers, number];
    set({ markedNumbers: updated });
  },

  callBingo: () => {
    const { roomCode } = get();
    if (!roomCode) return;
    getSocket().emit('loto:bingo', { code: roomCode });
  },

  leaveRoom: () => {
    set({ roomCode: null, role: null, gameState: null, gameOver: null, markedNumbers: [], error: null });
  },

  clearError: () => set({ error: null }),

  listenToEvents: () => {
    const socket = getSocket();

    const SPECTATOR_DELAY = 3000;
    const processEvent = (cb: () => void, emittedAt?: number) => {
      const { role } = get();
      if (role === 'SPECTATOR') {
        const elapsed = emittedAt ? Date.now() - emittedAt : 0;
        const delay = Math.max(0, SPECTATOR_DELAY - elapsed);
        setTimeout(cb, delay);
      } else {
        cb();
      }
    };

    // Clean up
    socket.off('loto:created');
    socket.off('loto:joined');
    socket.off('loto:state');
    socket.off('loto:draw');
    socket.off('loto:game_over');
    socket.off('loto:error');
    socket.off('loto:player_disconnected');

    // Events
    socket.on('loto:created', ({ code, state }: { code: string; state: LotoState }) => {
      set({ roomCode: code, role: 'PLAYER', gameState: state, isConnecting: false });
    });

    socket.on('loto:joined', ({ code, role }: { code: string; role: 'PLAYER' | 'SPECTATOR' }) => {
      set({ roomCode: code, role, isConnecting: false });
    });

    socket.on('loto:state', ({ state }: { state: LotoState }) => {
      processEvent(() => set({ gameState: state, isConnecting: false }));
    });

    socket.on('loto:draw', (event: LotoDrawEvent) => {
      processEvent(() => set({ gameState: event.state }), event.emittedAt);
    });

    socket.on('loto:game_over', (event: LotoGameOverEvent) => {
      processEvent(() => set({ gameOver: event, gameState: event.state }), event.emittedAt);
    });

    socket.on('loto:error', ({ message }: { message: string }) => {
      set({ error: message, isConnecting: false });
    });

    socket.on('loto:player_disconnected', ({ userId }: { userId: string }) => {
      const { gameState } = get();
      if (!gameState) return;
      const updatedPlayers = gameState.players.map((p) =>
        p.userId === userId ? { ...p, isConnected: false } : p
      );
      set({ gameState: { ...gameState, players: updatedPlayers } });
    });
  },
}));
