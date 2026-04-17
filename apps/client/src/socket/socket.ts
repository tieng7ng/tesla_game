import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '../stores/useAuthStore';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL ?? 'http://localhost:3001';

let socket: Socket | null = null;

/**
 * Retourne l'instance Socket.io (singleton).
 * Une seule instance est créée pour toute la session — même si elle est
 * encore en cours de connexion. Socket.io bufferise les emit() jusqu'à
 * l'établissement de la connexion.
 * NE PAS tester socket.connected ici : créer un second socket casse les
 * listeners enregistrés sur le premier (race condition lobby → createRoom).
 */
export const getSocket = (): Socket => {
  if (socket) return socket;

  const { accessToken } = useAuthStore.getState();

  socket = io(SOCKET_URL, {
    auth: { token: accessToken },
    // Connexion directe en WebSocket — pas de polling HTTP intermédiaire.
    // Le polling (3-4 round-trips HTTP) ajoutait 200-500ms avant le premier emit.
    transports: ['websocket'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
  });

  socket.on('connect', () => {
    console.log('🔌 Socket connecté :', socket?.id);
  });

  socket.on('connect_error', async (err) => {
    console.error('❌ Erreur connexion socket :', err.message);

    if (err.message === 'Token invalide ou expiré') {
      const { refreshAccessToken } = useAuthStore.getState();
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        // Reconnecte avec le nouveau token
        const { accessToken } = useAuthStore.getState();
        socket!.auth = { token: accessToken };
        socket!.connect();
      }
      // Si refreshed === false : refreshAccessToken() a appelé logout()
      // → RequireAuth redirige automatiquement vers /login
    }
  });

  socket.on('disconnect', (reason) => {
    console.warn('🔌 Socket déconnecté :', reason);
  });

  return socket;
};

/** Déconnecte et réinitialise le socket (à appeler au logout) */
export const disconnectSocket = (): void => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
