import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './stores/useAuthStore';
import { getSocket } from './socket/socket';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import LobbyPage from './pages/LobbyPage';
import PenduPage from './pages/PenduPage';
import LotoPage from './pages/LotoPage';
import BattleshipPage from './pages/BattleshipPage';
import ProfilePage from './pages/ProfilePage';

/** Guard qui redirige vers /login si non authentifié */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore();

  useEffect(() => {
    // Si le token est encore en localStorage (rechargement de page sans nouveau login),
    // démarre le socket immédiatement pour que la connexion soit prête avant le lobby.
    if (user) getSocket();
  }, [user]);

  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Racine → lobby ou login selon l'état d'auth */}
        <Route path="/" element={<Navigate to="/lobby" replace />} />

        {/* Routes publiques */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* Routes protégées */}
        <Route
          path="/lobby"
          element={
            <RequireAuth>
              <LobbyPage />
            </RequireAuth>
          }
        />
        <Route
          path="/pendu/:code"
          element={
            <RequireAuth>
              <PenduPage />
            </RequireAuth>
          }
        />
        <Route
          path="/loto/:code"
          element={
            <RequireAuth>
              <LotoPage />
            </RequireAuth>
          }
        />
        <Route
          path="/battleship/:code"
          element={
            <RequireAuth>
              <BattleshipPage />
            </RequireAuth>
          }
        />
        <Route
          path="/profile"
          element={
            <RequireAuth>
              <ProfilePage />
            </RequireAuth>
          }
        />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
