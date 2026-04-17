import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authApi } from '../api/auth.api';
import { getSocket, disconnectSocket } from '../socket/socket';

interface AuthUser {
  userId: string;
  username: string;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isLoading: boolean;
  error: string | null;

  // Actions
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string) => Promise<void>;
  logout: () => void;
  refreshAccessToken: () => Promise<boolean>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isLoading: false,
      error: null,

      login: async (email, password) => {
        set({ isLoading: true, error: null });
        try {
          const tokens = await authApi.login({ email, password });
          // Décode le payload basique du JWT (userId + username)
          const payload = JSON.parse(atob(tokens.accessToken.split('.')[1]!)) as AuthUser;
          set({
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            user: { userId: payload.userId, username: payload.username },
            isLoading: false,
          });
          // Démarre la connexion WebSocket immédiatement après le login,
          // avant même que l'utilisateur arrive sur le lobby.
          // Avec transports:['websocket'], l'upgrade est terminé en ~50ms.
          getSocket();
        } catch (err) {
          set({ error: (err as Error).message, isLoading: false });
        }
      },

      register: async (email, username, password) => {
        set({ isLoading: true, error: null });
        try {
          await authApi.register({ email, username, password });
          // Auto-login après inscription
          await get().login(email, password);
        } catch (err) {
          set({ error: (err as Error).message, isLoading: false });
        }
      },

      logout: () => {
        disconnectSocket();
        set({ user: null, accessToken: null, refreshToken: null, error: null });
      },

      refreshAccessToken: async () => {
        const { refreshToken } = get();
        if (!refreshToken) return false;
        try {
          const tokens = await authApi.refresh(refreshToken);
          const payload = JSON.parse(atob(tokens.accessToken.split('.')[1]!)) as AuthUser;
          set({
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            user: { userId: payload.userId, username: payload.username },
          });
          return true;
        } catch {
          get().logout();
          return false;
        }
      },

      clearError: () => set({ error: null }),
    }),
    {
      name: 'tesla-game-auth',
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
      }),
    },
  ),
);
