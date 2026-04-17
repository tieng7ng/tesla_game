import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { usePenduStore } from '../stores/usePenduStore';
import { useAuthStore } from '../stores/useAuthStore';

// ── Composant Pendule SVG animé ───────────────────────────────────────────────
function HangmanSVG({ mistakes, maxMistakes }: { mistakes: number; maxMistakes: number }) {
  const ratio = mistakes / maxMistakes;
  return (
    <svg viewBox="0 0 200 220" className="hangman-svg" aria-label={`${mistakes} fautes sur ${maxMistakes}`}>
      {/* Structure */}
      <line x1="20" y1="210" x2="180" y2="210" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <line x1="60" y1="210" x2="60" y2="10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <line x1="60" y1="10" x2="130" y2="10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <line x1="130" y1="10" x2="130" y2="40" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      {/* Corps (apparaît progressivement) */}
      {mistakes >= 1 && <circle cx="130" cy="58" r="18" stroke="currentColor" strokeWidth="3" fill="none" className="hangman-part" />}
      {mistakes >= 2 && <line x1="130" y1="76" x2="130" y2="140" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="hangman-part" />}
      {mistakes >= 3 && <line x1="130" y1="90" x2="105" y2="120" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="hangman-part" />}
      {mistakes >= 4 && <line x1="130" y1="90" x2="155" y2="120" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="hangman-part" />}
      {mistakes >= 5 && <line x1="130" y1="140" x2="110" y2="175" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="hangman-part" />}
      {mistakes >= 6 && <line x1="130" y1="140" x2="150" y2="175" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="hangman-part" />}
      {/* Barre de progression */}
      <rect x="20" y="215" width="160" height="4" rx="2" fill="#ffffff20" />
      <rect x="20" y="215" width={160 * ratio} height="4" rx="2" fill={ratio >= 1 ? '#ef4444' : ratio >= 0.6 ? '#f59e0b' : '#22c55e'} />
    </svg>
  );
}

// ── Clavier virtuel ───────────────────────────────────────────────────────────
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function Keyboard({
  guessedLetters,
  wrongLetters,
  onGuess,
  disabled,
}: {
  guessedLetters: string[];
  wrongLetters: string[];
  onGuess: (letter: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="keyboard" aria-label="Clavier de jeu">
      {ALPHABET.map((letter) => {
        const isGuessed = guessedLetters.includes(letter);
        const isWrong = wrongLetters.includes(letter);
        return (
          <button
            key={letter}
            id={`key-${letter}`}
            className={`key ${isWrong ? 'key--wrong' : ''} ${isGuessed && !isWrong ? 'key--correct' : ''}`}
            onClick={() => onGuess(letter)}
            disabled={disabled || isGuessed}
            aria-label={`Lettre ${letter}`}
            aria-pressed={isGuessed}
          >
            {letter}
          </button>
        );
      })}
    </div>
  );
}

// ── Page principale ───────────────────────────────────────────────────────────
export default function PenduPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const {
    gameState,
    role,
    roundEnd,
    gameOver,
    lastGuess,
    error,
    isConnecting,
    guessLetter,
    startGame,
    joinRoom,
    leaveRoom,
    listenToEvents,
    clearRoundEnd,
    clearGameOver,
    clearError,
  } = usePenduStore();

  // Enregistre les listeners une seule fois
  useEffect(() => {
    listenToEvents();
    if (code && !gameState) {
      joinRoom(code);
    }
  }, [code, gameState, joinRoom, listenToEvents]);

  const isMyTurn = gameState?.currentTurnUserId === user?.userId && role === 'PLAYER';
  const isHost = gameState?.hostId === user?.userId && role === 'PLAYER';
  const isWaiting = gameState?.status === 'WAITING';
  const isPlaying = gameState?.status === 'PLAYING';
  const isSpectator = role === 'SPECTATOR';

  // ── Round end modal ──
  const [showRoundModal, setShowRoundModal] = useState(false);
  useEffect(() => {
    if (roundEnd) setShowRoundModal(true);
  }, [roundEnd]);

  const handleCloseRound = () => {
    setShowRoundModal(false);
    clearRoundEnd();
  };

  if (isConnecting) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <p>Connexion à la partie…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="loading-screen">
        <div className="alert alert-error">
          <span>⚠ {error}</span>
          <button onClick={() => { clearError(); navigate('/lobby'); }}>Retour au lobby</button>
        </div>
      </div>
    );
  }

  if (!gameState) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <p>En attente des données de jeu…</p>
      </div>
    );
  }

  return (
    <div className="pendu-page">
      {/* ── Header ── */}
      <header className="pendu-header">
        <button className="btn btn-ghost btn-sm" onClick={() => { leaveRoom(); navigate('/lobby'); }}>
          ← Lobby
        </button>
        <div className="pendu-header__info">
          <span className="room-code-display" data-testid="room-code">
            🔑 {gameState.roomCode}
          </span>
          <span className="round-indicator">
            Round {gameState.currentRound}/{gameState.totalRounds}
          </span>
          {gameState.spectatorCount > 0 && (
            <span className="spectator-badge animate-pulse" title={`${gameState.spectatorCount} spectateur(s)`}>
              👁 {gameState.spectatorCount} Spectateurs
            </span>
          )}
        </div>
        <div className="turn-indicator">
          {isSpectator ? (
            <span className="status-badge status-badge--waiting">👁 Vue Spectateur</span>
          ) : isWaiting ? (
            <span className="status-badge status-badge--waiting">En attente de joueurs</span>
          ) : isMyTurn ? (
            <span className="status-badge status-badge--my-turn">🎯 Votre tour !</span>
          ) : (
            <span className="status-badge status-badge--waiting">
              Tour de {gameState.players.find((p) => p.userId === gameState.currentTurnUserId)?.username ?? '…'}
            </span>
          )}
        </div>
      </header>

      <div className="pendu-layout">
        {/* ── Colonne gauche : pendule + joueurs ── */}
        <aside className="pendu-sidebar">
          <HangmanSVG
            mistakes={gameState.wrongLetters.length}
            maxMistakes={gameState.maxMistakes}
          />
          <div className="mistake-count">
            {gameState.wrongLetters.length} / {gameState.maxMistakes} fautes
          </div>

          {/* Lettres incorrectes */}
          {gameState.wrongLetters.length > 0 && (
            <div className="wrong-letters">
              {gameState.wrongLetters.map((l) => (
                <span key={l} className="wrong-letter">{l}</span>
              ))}
            </div>
          )}

          {/* Joueurs */}
          <div className="players-list">
            <h3>Joueurs</h3>
            {gameState.players.map((player) => (
              <div
                key={player.userId}
                className={`player-item ${player.userId === gameState.currentTurnUserId ? 'player-item--active' : ''} ${!player.isConnected ? 'player-item--offline' : ''}`}
              >
                <span className="player-name">
                  {player.userId === gameState.hostId ? '👑 ' : ''}
                  {player.username}
                  {!player.isConnected && ' (hors ligne)'}
                </span>
                <span className="player-score">{player.score} pts</span>
              </div>
            ))}
          </div>
        </aside>

        {/* ── Zone centrale : mot + clavier ── */}
        <main className="pendu-main">
          {/* Mot masqué */}
          <div className="word-display" data-testid="game-mask" aria-label="Mot à deviner">
            {gameState.maskedWord.split(' ').map((char, i) => (
              <span
                key={i}
                className={`word-char ${char !== '_' ? 'word-char--revealed' : ''}`}
              >
                {char === '_' ? '\_' : char}
              </span>
            ))}
          </div>

          {/* Feedback dernière lettre */}
          {lastGuess && (
            <div className={`guess-feedback ${lastGuess.correct ? 'guess-feedback--correct' : 'guess-feedback--wrong'}`}>
              {lastGuess.correct ? `✓ "${lastGuess.letter}" trouvée !` : `✗ "${lastGuess.letter}" n'est pas dans le mot`}
            </div>
          )}

          {/* Clavier / Actions */}
          {isWaiting && isHost && (
            <div className="waiting-panel">
              <p>En attente de joueurs ({gameState.players.length}/{gameState.players.length + 1} min. 2)</p>
              <button
                id="btn-start-game"
                className="btn btn-success btn-lg"
                onClick={startGame}
                disabled={gameState.players.length < 2}
              >
                🚀 Démarrer la partie
              </button>
              <div className="share-info">
                <p>Partagez le code :</p>
                <code className="share-code">{gameState.roomCode}</code>
              </div>
            </div>
          )}

          {isWaiting && !isHost && (
            <div className="waiting-panel">
              <div className="loading-spinner" />
              <p>En attente que l'hôte démarre la partie…</p>
            </div>
          )}

          {isPlaying && (
            <Keyboard
              guessedLetters={gameState.guessedLetters}
              wrongLetters={gameState.wrongLetters}
              onGuess={guessLetter}
              disabled={!isMyTurn || isSpectator}
            />
          )}

          {gameState.status === 'GAME_OVER' && (
            <div className="game-over-panel">
              <h2>🏆 Partie terminée !</h2>
              <div className="rankings">
                {gameOver?.rankings.map((player, i) => (
                  <div key={player.userId} className={`ranking-item ranking-item--${i + 1}`}>
                    <span className="rank-number">#{i + 1}</span>
                    <span className="rank-name">{player.username}</span>
                    <span className="rank-score">{player.score} pts</span>
                  </div>
                ))}
              </div>
              <button className="btn btn-primary" onClick={() => { leaveRoom(); navigate('/lobby'); }}>
                Retour au lobby
              </button>
            </div>
          )}
        </main>
      </div>

      {/* ── Modal fin de round ── */}
      {showRoundModal && roundEnd && (
        <div className="modal-overlay" onClick={handleCloseRound}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{roundEnd.winner ? '🎉 Round gagné !' : '💀 Round perdu…'}</h2>
            <p>
              Le mot était : <strong className="reveal-word">{roundEnd.word}</strong>
            </p>
            {roundEnd.winner && (
              <p>
                Bravo <strong>{roundEnd.winner.username}</strong> !
              </p>
            )}
            <button id="btn-next-round" className="btn btn-primary" onClick={handleCloseRound}>
              Continuer →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
