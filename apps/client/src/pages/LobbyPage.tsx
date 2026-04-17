import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { usePenduStore } from '../stores/usePenduStore';
import { useLotoStore } from '../stores/useLotoStore';
import { useBattleshipStore } from '../stores/useBattleshipStore';

export default function LobbyPage() {
  const { user, logout } = useAuthStore();
  
  const pendu = usePenduStore();
  const loto = useLotoStore();
  const battleship = useBattleshipStore();

  const [joinCode, setJoinCode] = useState('');
  const [activeTab, setActiveTab] = useState<'create' | 'join'>('create');
  const [selectedGame, setSelectedGame] = useState<'PENDU' | 'LOTO' | 'BATAILLE_NAVALE'>('PENDU');

  // Pendu options
  const [rounds, setRounds] = useState(3);
  const [maxPlayers, setMaxPlayers] = useState(4);

  // Loto options
  const [lotoMode, setLotoMode] = useState<'MANUAL' | 'SPEED'>('MANUAL');
  const [lotoMaxPlayers, setLotoMaxPlayers] = useState(8);
  const [lotoSpeed, setLotoSpeed] = useState(3000);

  const isConnecting = pendu.isConnecting || loto.isConnecting || battleship.isConnecting;
  const error = pendu.error || loto.error || battleship.error;
  const clearError = () => { pendu.clearError(); loto.clearError(); battleship.clearError(); };

  const navigate = useNavigate();

  // Enregistre les listeners socket dès l'arrivée sur le lobby
  useEffect(() => {
    pendu.listenToEvents();
    loto.listenToEvents();
    battleship.listenToEvents();
  }, []);

  // Redirige vers la partie dès qu'un roomCode est disponible
  useEffect(() => {
    if (pendu.roomCode) navigate(`/pendu/${pendu.roomCode}`);
  }, [pendu.roomCode, navigate]);

  useEffect(() => {
    if (loto.roomCode) navigate(`/loto/${loto.roomCode}`);
  }, [loto.roomCode, navigate]);

  useEffect(() => {
    if (battleship.roomCode) navigate(`/battleship/${battleship.roomCode}`);
  }, [battleship.roomCode, navigate]);

  const handleCreate = () => {
    if (selectedGame === 'PENDU') {
      pendu.createRoom({ rounds, maxPlayers });
    } else if (selectedGame === 'LOTO') {
      loto.createRoom({ mode: lotoMode, maxPlayers: lotoMaxPlayers, speedInterval: lotoSpeed });
    } else if (selectedGame === 'BATAILLE_NAVALE') {
      battleship.createRoom(); // Pas d'options pour l'instant (toujours 2 joueurs)
    }
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (joinCode.trim().length === 6) {
      if (selectedGame === 'PENDU') pendu.joinRoom(joinCode.trim());
      else if (selectedGame === 'LOTO') loto.joinRoom(joinCode.trim());
      else if (selectedGame === 'BATAILLE_NAVALE') battleship.joinRoom(joinCode.trim());
    }
  };

  const handleLogout = () => {
    // disconnectSocket() est appelé dans useAuthStore.logout()
    logout();
    navigate('/login');
  };

  return (
    <div className="lobby-page">
      {/* ── Header ── */}
      <header className="lobby-header">
        <div className="lobby-logo">
          <span className="logo-icon">⚡</span>
          <span>Tesla Game</span>
        </div>
        <div className="lobby-user" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <span className="user-badge" style={{ cursor: 'pointer', background: 'var(--color-surface)', padding: '6px 12px', borderRadius: '16px', border: '1px solid var(--color-border)' }} onClick={() => navigate('/profile')} title="Voir profil">
            👤 {user?.username}
          </span>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/profile')}>
            Historique
          </button>
          <button className="btn btn-ghost btn-sm" onClick={handleLogout}>
            Déconnexion
          </button>
        </div>
      </header>

      {/* ── Hero ── */}
      <div className="lobby-hero">
        <h2>Choisissez votre jeu</h2>
        <p>Jouez en temps réel avec vos amis</p>
      </div>

      {/* ── Game Cards ── */}
      <div className="game-cards">
        <div 
          className={`game-card ${selectedGame === 'PENDU' ? 'game-card--active' : ''}`}
          onClick={() => setSelectedGame('PENDU')}
          style={{ cursor: 'pointer' }}
        >
          <div className="game-card__icon">🎯</div>
          <div className="game-card__info">
            <h3>Le Pendu</h3>
            <p>Devinez le mot lettre par lettre</p>
            <span className="badge badge--available">Disponible</span>
          </div>
        </div>
        
        <div 
          className={`game-card ${selectedGame === 'LOTO' ? 'game-card--active' : ''}`}
          onClick={() => setSelectedGame('LOTO')}
          style={{ cursor: 'pointer' }}
        >
          <div className="game-card__icon">🎱</div>
          <div className="game-card__info">
            <h3>Loto</h3>
            <p>Tirage en mode speed ou manuel</p>
            <span className="badge badge--available">Disponible</span>
          </div>
        </div>
        
        <div 
          className={`game-card ${selectedGame === 'BATAILLE_NAVALE' ? 'game-card--active' : ''}`}
          onClick={() => setSelectedGame('BATAILLE_NAVALE')}
          style={{ cursor: 'pointer' }}
        >
          <div className="game-card__icon">🚢</div>
          <div className="game-card__info">
            <h3>Bataille Navale</h3>
            <p>Coulez les flottes ennemies</p>
            <span className="badge badge--available">Disponible</span>
          </div>
        </div>
      </div>

      {/* ── Room Panel ── */}
      <div className="room-panel">
        <div className="room-tabs">
          <button
            id="tab-create"
            className={`room-tab ${activeTab === 'create' ? 'room-tab--active' : ''}`}
            onClick={() => setActiveTab('create')}
          >
            ✚ Créer une room
          </button>
          <button
            id="tab-join"
            className={`room-tab ${activeTab === 'join' ? 'room-tab--active' : ''}`}
            onClick={() => setActiveTab('join')}
          >
            🔗 Rejoindre
          </button>
        </div>

        {error && (
          <div className="alert alert-error" onClick={clearError}>
            <span>⚠ {error}</span>
            <button className="alert-close">✕</button>
          </div>
        )}

        {activeTab === 'create' && selectedGame === 'PENDU' && (
          <div className="room-form" id="panel-create-pendu">
            <div className="options-row">
              <div className="option-group">
                <label htmlFor="opt-rounds">Rounds</label>
                <select
                  id="opt-rounds"
                  value={rounds}
                  onChange={(e) => setRounds(Number(e.target.value))}
                >
                  {[1, 2, 3, 5, 7, 10].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
              <div className="option-group">
                <label htmlFor="opt-players">Joueurs max</label>
                <select
                  id="opt-players"
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                >
                  {[2, 3, 4, 6, 8].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
            </div>
            <button
              id="btn-create-room"
              className="btn btn-primary btn-full"
              onClick={handleCreate}
              disabled={isConnecting}
            >
              {isConnecting ? <span className="spinner" /> : '🚀 Créer la partie Pendu'}
            </button>
          </div>
        )}

        {activeTab === 'create' && selectedGame === 'LOTO' && (
          <div className="room-form" id="panel-create-loto">
            <div className="options-row">
              <div className="option-group">
                <label htmlFor="loto-mode">Mode</label>
                <select
                  id="loto-mode"
                  value={lotoMode}
                  onChange={(e) => setLotoMode(e.target.value as 'MANUAL' | 'SPEED')}
                >
                  <option value="MANUAL">Manuel (Clic Hôte)</option>
                  <option value="SPEED">Speed (Auto)</option>
                </select>
              </div>
              <div className="option-group">
                <label htmlFor="loto-players">Joueurs max</label>
                <select
                  id="loto-players"
                  value={lotoMaxPlayers}
                  onChange={(e) => setLotoMaxPlayers(Number(e.target.value))}
                >
                  {[2, 4, 6, 8, 10, 20].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
            </div>
            
            {lotoMode === 'SPEED' && (
              <div className="options-row" style={{ marginTop: '4px' }}>
                <div className="option-group">
                  <label htmlFor="loto-speed">Intervalle (Auto)</label>
                  <select
                    id="loto-speed"
                    value={lotoSpeed}
                    onChange={(e) => setLotoSpeed(Number(e.target.value))}
                  >
                    <option value={2000}>Extrême (2s)</option>
                    <option value={3000}>Rapide (3s)</option>
                    <option value={5000}>Normal (5s)</option>
                    <option value={10000}>Détendu (10s)</option>
                  </select>
                </div>
              </div>
            )}

            <button
              id="btn-create-loto"
              className="btn btn-primary btn-full"
              onClick={handleCreate}
              disabled={isConnecting}
            >
              {isConnecting ? <span className="spinner" /> : '🚀 Créer la partie Loto'}
            </button>
          </div>
        )}

        {activeTab === 'create' && selectedGame === 'BATAILLE_NAVALE' && (
          <div className="room-form" id="panel-create-bataille">
            <p style={{ margin: '0 0 20px', color: 'var(--color-text-muted)', fontSize: '14px', textAlign: 'center' }}>
              Bataille navale classique à 2 joueurs. Placez vos navires et devinez la position de la flotte adverse.
            </p>
            <button
              id="btn-create-bataille"
              className="btn btn-primary btn-full"
              onClick={handleCreate}
              disabled={isConnecting}
            >
              {isConnecting ? <span className="spinner" /> : '🚀 Déployer la flotte'}
            </button>
          </div>
        )}

        {activeTab === 'join' && (
          <form className="room-form" onSubmit={handleJoin} id="panel-join">
            <div className="form-group">
              <label htmlFor="join-code">Code de la room</label>
              <input
                id="join-code"
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ex: AB12CD"
                maxLength={6}
                pattern="[A-Z0-9]{6}"
                required
                className="input-code"
              />
            </div>
            <button
              id="btn-join-room"
              type="submit"
              className="btn btn-secondary btn-full"
              disabled={isConnecting || joinCode.length !== 6}
            >
              {isConnecting ? <span className="spinner" /> : '🔗 Rejoindre la partie'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
