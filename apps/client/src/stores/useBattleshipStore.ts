import { create } from 'zustand';
import type { BatailleState, BatailleGameOverEvent, BatailleShotEvent, ShipPlacement } from '@tesla-game/shared';
import { getSocket } from '../socket/socket';

interface BattleshipStoreState {
  roomCode: string | null;
  role: 'PLAYER' | 'SPECTATOR' | null;
  gameState: BatailleState | null;
  gameOver: BatailleGameOverEvent | null;
  isConnecting: boolean;
  error: string | null;

  createRoom: () => void;
  joinRoom: (code: string) => void;
  submitFleet: (placements: ShipPlacement[]) => void;
  fireShot: (x: number, y: number) => void;
  leaveRoom: () => void;
  clearError: () => void;
  listenToEvents: () => void;
}

export const useBattleshipStore = create<BattleshipStoreState>()((set, get) => ({
  roomCode: null,
  role: null,
  gameState: null,
  gameOver: null,
  isConnecting: false,
  error: null,

  createRoom: () => {
    const socket = getSocket();
    set({ isConnecting: true, error: null });
    socket.emit('battleship:create');
  },

  joinRoom: (code: string) => {
    const socket = getSocket();
    set({ isConnecting: true, error: null });
    socket.emit('battleship:join', { code: code.toUpperCase() });
  },

  submitFleet: (placements: ShipPlacement[]) => {
    const { roomCode } = get();
    if (!roomCode) return;
    getSocket().emit('battleship:submit_fleet', { code: roomCode, placements });
  },

  fireShot: (x: number, y: number) => {
    const { roomCode } = get();
    if (!roomCode) return;
    getSocket().emit('battleship:fire', { code: roomCode, x, y });
  },

  leaveRoom: () => {
    set({ roomCode: null, role: null, gameState: null, gameOver: null, error: null });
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

    socket.off('battleship:created');
    socket.off('battleship:joined');
    socket.off('battleship:state');
    socket.off('battleship:shot_result');
    socket.off('battleship:game_over');
    socket.off('battleship:error');
    socket.off('battleship:player_disconnected');

    socket.on('battleship:created', ({ code, state }: { code: string; state: BatailleState }) => {
      set({ roomCode: code, role: 'PLAYER', gameState: state, isConnecting: false });
    });

    socket.on('battleship:joined', ({ code, role }: { code: string; role: 'PLAYER' | 'SPECTATOR' }) => {
      set({ roomCode: code, role, isConnecting: false });
    });

    socket.on('battleship:state', ({ state }: { state: BatailleState }) => {
      processEvent(() => set({ gameState: state, isConnecting: false }));
    });

    socket.on('battleship:shot_result', (event: BatailleShotEvent) => {
      processEvent(() => set({ gameState: event.state }), event.emittedAt);
    });

    socket.on('battleship:game_over', (event: BatailleGameOverEvent) => {
      processEvent(() => set({ gameOver: event, gameState: event.state }), event.emittedAt);
    });

    socket.on('battleship:error', ({ message }: { message: string }) => {
      set({ error: message, isConnecting: false });
    });

    socket.on('battleship:player_disconnected', ({ userId }: { userId: string }) => {
      const { gameState } = get();
      if (!gameState) return;
      const updatedPlayers = gameState.players.map((p) =>
        p.userId === userId ? { ...p, isConnected: false } : p
      );
      set({ gameState: { ...gameState, players: updatedPlayers } });
    });
  },
}));
