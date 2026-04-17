import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useLotoStore } from '../stores/useLotoStore';
import { useAuthStore } from '../stores/useAuthStore';

export default function LotoPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  
  const {
    gameState,
    role,
    gameOver,
    markedNumbers,
    error,
    isConnecting,
    joinRoom,
    leaveRoom,
    listenToEvents,
    startGame,
    drawNumber,
    markNumber,
    callBingo,
    clearError,
  } = useLotoStore();

  useEffect(() => {
    listenToEvents();
    if (code && !gameState) {
      joinRoom(code);
    }
  }, [code, gameState, joinRoom, listenToEvents]);

  if (isConnecting) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <p>Connexion à la partie de Loto…</p>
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
        <p>En attente des données de Loto…</p>
      </div>
    );
  }

  const isHost = gameState.hostId === user?.userId && role === 'PLAYER';
  const isWaiting = gameState.status === 'WAITING';
  const isPlaying = gameState.status === 'PLAYING';
  const isSpectator = role === 'SPECTATOR';
  
  const myPlayerInfo = gameState.players.find(p => p.userId === user?.userId);
  const myGrid = myPlayerInfo?.grid || [];

  // Le bingo n'est activable que si le joueur a manuellement coché tous ses numéros.
  // Le serveur revalide indépendamment (grid vs drawnNumbers) — le cochage est purement UX.
  const hasValidBingo = myGrid.length > 0 && myGrid.every(num => markedNumbers.includes(num)) && !isSpectator;

  return (
    <div className="pendu-page"> {/* Reuse same base layout classes as Pendu */}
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
            Loto {gameState.mode === 'SPEED' ? '⚡ (Speed)' : '✋ (Manuel)'}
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
          ) : (
            <span className="status-badge status-badge--my-turn">Tirage en cours</span>
          )}
        </div>
      </header>

      <div className="pendu-layout">
        {/* ── Colonne gauche : joueurs ── */}
        <aside className="pendu-sidebar">
          <div className="players-list" style={{ marginTop: 0 }}>
            <h3>Joueurs ({gameState.players.length}/{gameState.mode === 'SPEED' ? '∞' : 'Max'})</h3>
            {gameState.players.map((player) => {
               const isMe = player.userId === user?.userId;
               // Pour le joueur local : on affiche ses cases manuellement cochées.
               // Pour les autres : on affiche les numéros tirés présents sur leur grille
               // (information publique — on ne connaît pas leur cochage local).
               const displayCount = isMe
                 ? markedNumbers.filter(n => player.grid.includes(n)).length
                 : player.grid.filter(n => gameState.drawnNumbers.includes(n)).length;
               return (
                <div
                  key={player.userId}
                  className={`player-item ${!player.isConnected ? 'player-item--offline' : ''}`}
                >
                  <span className="player-name">
                    {player.userId === gameState.hostId ? '👑 ' : ''}
                    {player.username}
                    {isMe ? ' (vous)' : ''}
                    {!player.isConnected && ' (hors ligne)'}
                  </span>
                  <span className="player-score" style={{ color: displayCount === 15 ? '#22c55e' : 'inherit' }}>
                    {displayCount}/15{!isMe && ' 🎲'}
                  </span>
                </div>
              );
            })}
          </div>
          
          {isPlaying && (
             <div style={{ marginTop: 'auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <button 
                  className={`btn btn-lg btn-full ${hasValidBingo ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ padding: '20px', fontSize: '24px', fontWeight: 900, 
                           background: hasValidBingo ? 'linear-gradient(135deg, #10b981, #34d399)' : undefined,
                           color: hasValidBingo ? 'white' : undefined,
                           boxShadow: hasValidBingo ? '0 0 30px rgba(16, 185, 129, 0.5)' : undefined
                        }}
                  onClick={callBingo}
                  disabled={!hasValidBingo}
                >
                  BINGO !
                </button>
             </div>
          )}
        </aside>

        {/* ── Zone centrale : tirages et grille ── */}
        <main className="pendu-main" style={{ justifyContent: 'flex-start', paddingTop: '40px' }}>
          
          {isWaiting && isHost && (
            <div className="waiting-panel">
              <h2>Mode {gameState.mode}</h2>
              <p>En attente de joueurs (Min. 2)</p>
              <button
                id="btn-start-game"
                className="btn btn-success btn-lg"
                onClick={startGame}
                disabled={gameState.players.length < 2}
              >
                🚀 Démarrer le tirage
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
              <p>En attente que l'hôte démarre le tirage…</p>
            </div>
          )}

          {(isPlaying || gameState.status === 'GAME_OVER') && (
            <>
              {/* Dernier numéro tiré */}
              <div style={{ textAlign: 'center', marginBottom: '20px' }}>
                <h3 style={{ fontSize: '18px', color: 'var(--color-text-muted)', marginBottom: '10px' }}>
                  {gameState.status === 'GAME_OVER' ? 'Dernier numéro' : 'Numéro tiré'}
                </h3>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  width: '120px', height: '120px', borderRadius: '50%',
                  background: 'var(--color-brand-dim)', border: '4px solid var(--color-brand)',
                  fontSize: '64px', fontWeight: 800, color: 'var(--color-brand-light)',
                  boxShadow: 'var(--shadow-glow)', transition: 'all 0.3s ease'
                }}>
                  {gameState.lastDrawnNumber ?? '?'}
                </div>
              </div>

              {/* Action manuel pour l'hôte */}
              {isPlaying && isHost && gameState.mode === 'MANUAL' && (
                <button className="btn btn-primary btn-lg" onClick={drawNumber} style={{ marginBottom: '20px' }}>
                  🎲 Tirer un numéro
                </button>
              )}

              {/* Grille du joueur */}
              {myPlayerInfo && !isSpectator && myGrid.length > 0 && (
                <div style={{
                  background: 'var(--color-surface)', border: '2px solid var(--color-border)',
                  borderRadius: 'var(--radius-lg)', padding: '24px', width: '100%', maxWidth: '600px',
                  display: 'flex', flexDirection: 'column', gap: '16px'
                }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>Votre Grille ({myPlayerInfo.username})</h3>
                  <div style={{
                    display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '12px',
                  }}>
                    {myGrid.map(num => {
                      const isDrawn = gameState.drawnNumbers.includes(num);
                      const isMarked = markedNumbers.includes(num);
                      // Tiré et coché par le joueur
                      const styleMarked = {
                        background: '#22c55e33',
                        border: '2px solid #22c55e',
                        color: '#22c55e',
                        cursor: 'pointer',
                      };
                      // Tiré mais pas encore coché — invite à cliquer
                      const styleDrawn = {
                        background: 'var(--color-brand-dim)',
                        border: '2px solid var(--color-brand)',
                        color: 'var(--color-brand-light)',
                        cursor: 'pointer',
                        animation: 'pulse 1.5s ease-in-out infinite',
                      };
                      // Non encore tiré — inactif
                      const styleIdle = {
                        background: 'var(--color-surface-2)',
                        border: '2px solid var(--color-border)',
                        color: 'var(--color-text-muted)',
                        cursor: 'default',
                        opacity: 0.6,
                      };
                      const cellStyle = isMarked ? styleMarked : isDrawn ? styleDrawn : styleIdle;
                      return (
                        <button
                          key={num}
                          onClick={() => markNumber(num)}
                          disabled={!isDrawn}
                          title={isMarked ? 'Coché' : isDrawn ? 'Cliquez pour cocher' : 'Pas encore tiré'}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            height: '56px', borderRadius: 'var(--radius-sm)',
                            fontSize: '22px', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace',
                            transition: 'all 0.2s ease',
                            position: 'relative',
                            ...cellStyle,
                          }}
                        >
                          {num}
                          {isMarked && (
                            <span style={{
                              position: 'absolute', top: '2px', right: '4px',
                              fontSize: '10px', color: '#22c55e', fontWeight: 900,
                            }}>✓</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Message pour le spectateur au lieu de la grille */}
              {isSpectator && isPlaying && (
                 <div style={{
                  background: 'var(--color-surface)', border: '2px dashed var(--color-border)',
                  borderRadius: 'var(--radius-lg)', padding: '24px', width: '100%', maxWidth: '600px',
                  display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center', justifyContent: 'center'
                }}>
                  <h3 style={{ fontSize: '18px', color: 'var(--color-text-muted)' }}>Vous observez la partie...</h3>
                  <p style={{ color: 'var(--color-text-muted)', fontSize: '14px' }}>Surveillez les cartons des joueurs dans la barre de gauche.</p>
                </div>
              )}

              {/* Bouton pour révéler les tirages précédents si besoin */}
              <div style={{ marginTop: '24px', maxWidth: '600px', width: '100%' }}>
                <h4 style={{ fontSize: '14px', color: 'var(--color-text-muted)', marginBottom: '8px' }}>
                  Historique des tirages ({gameState.drawnNumbers.length})
                </h4>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {gameState.drawnNumbers.map(n => (
                     <div key={n} style={{
                        width: '32px', height: '32px', borderRadius: '50%',
                        background: 'var(--color-surface-2)', border: '1px solid var(--color-border)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '12px', fontWeight: 700, fontFamily: 'JetBrains Mono'
                     }}>
                       {n}
                     </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {gameState.status === 'GAME_OVER' && gameOver && (
            <div className="modal-overlay" style={{ background: 'rgba(0,0,0,0.85)' }}>
               <div className="modal">
                 <h2 style={{ fontSize: '36px', color: '#10b981', margin: 0 }}>🎉 BINGO !</h2>
                 <p style={{ fontSize: '18px', marginTop: '10px' }}>
                   <strong>{gameOver.winner.username}</strong> a remporté la partie !
                 </p>
                 <button className="btn btn-primary btn-lg" onClick={() => { leaveRoom(); navigate('/lobby'); }} style={{ marginTop: '20px' }}>
                   Retour au lobby
                 </button>
               </div>
            </div>
          )}

        </main>
      </div>
    </div>
  );
}
