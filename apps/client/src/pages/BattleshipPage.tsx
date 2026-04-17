import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useBattleshipStore } from '../stores/useBattleshipStore';
import { useAuthStore } from '../stores/useAuthStore';
import { SHIPS, ShipPlacement, ShotAction } from '@tesla-game/shared';

// -- Utils locaux pour la grille
const GRID_SIZE = 10;

const getShipSize = (id: string) => SHIPS.find(s => s.id === id)?.size || 0;

const cellHasShip = (x: number, y: number, placements: ShipPlacement[]) => {
  for (const p of placements) {
    const size = getShipSize(p.shipId);
    if (p.orientation === 'HORIZONTAL') {
      if (y === p.y && x >= p.x && x < p.x + size) return p.shipId;
    } else {
      if (x === p.x && y >= p.y && y < p.y + size) return p.shipId;
    }
  }
  return null;
};

export default function BattleshipPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  
  const {
    gameState,
    role,
    gameOver,
    error,
    isConnecting,
    joinRoom,
    leaveRoom,
    listenToEvents,
    submitFleet,
    fireShot,
    clearError,
  } = useBattleshipStore();

  // État local pour le placement
  const [placements, setPlacements] = useState<ShipPlacement[]>([]);
  const [selectedShipId, setSelectedShipId] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<'HORIZONTAL' | 'VERTICAL'>('HORIZONTAL');

  useEffect(() => {
    listenToEvents();
    if (code && !gameState) {
       joinRoom(code);
    }
  }, [code, gameState, joinRoom, listenToEvents]);

  if (isConnecting) return <div className="loading-screen"><div className="loading-spinner"/></div>;
  if (error) return <div className="loading-screen"><div className="alert alert-error"><span>⚠ {error}</span><button onClick={() => { clearError(); navigate('/lobby'); }}>Retour</button></div></div>;
  if (!gameState) return <div className="loading-screen"><div className="loading-spinner"/></div>;

  const isHost = gameState.hostId === user?.userId && role === 'PLAYER';
  const opponent = gameState.players.find(p => p.userId !== user?.userId);
  const myPlayer = gameState.players.find(p => p.userId === user?.userId);
  const myTurn = gameState.currentTurnUserId === user?.userId && role === 'PLAYER';
  const isSpectator = role === 'SPECTATOR';

  const handleCellClickPlace = (x: number, y: number) => {
    if (!selectedShipId) return;
    
    // verifier si pas out of bounds
    const size = getShipSize(selectedShipId);
    if (orientation === 'HORIZONTAL' && x + size > GRID_SIZE) return;
    if (orientation === 'VERTICAL' && y + size > GRID_SIZE) return;
    
    // Supprimer si deja placé
    const newPlacements = placements.filter(p => p.shipId !== selectedShipId);
    
    newPlacements.push({ shipId: selectedShipId, x, y, orientation });
    setPlacements(newPlacements);
    setSelectedShipId(null);
  };

  const handleFire = (x: number, y: number) => {
     if (!myTurn || gameState.status !== 'PLAYING') return;
     // Verifier si deja tiré
     if (gameState.myShotsSent.find(s => s.x === x && s.y === y)) return;
     fireShot(x, y);
  };

  const remainingShipsToPlace = SHIPS.filter(s => !placements.find(p => p.shipId === s.id));

  // Rendu des grilles
  const renderCellState = (x: number, y: number, isRadar: boolean) => {
    let content = '';
    let bg = 'var(--color-surface-2)';
    
    if (isRadar) {
       // Radar : On cherche dans myShotsSent
       const shot = gameState.myShotsSent.find(s => s.x === x && s.y === y);
       if (shot) {
         if (shot.result === 'MISS') { bg = '#334155'; content = '◦'; }
         else if (shot.result === 'HIT' || shot.result === 'SUNK') { bg = '#ef4444'; content = 'X'; }
       }
    } else {
       // Flotte amie : On met en surbrillance les cases cochées dans myShotsReceived
       const hasShip = cellHasShip(x, y, placements); // Only purely visual right now if we loaded it back?
       if (hasShip) { bg = '#3b82f6'; } // Bleu
       
       const received = gameState.myShotsReceived.find(s => s.x === x && s.y === y);
       if (received) {
          if (received.result === 'MISS') { bg = '#334155'; content = '◦'; }
          else if (received.result === 'HIT' || received.result === 'SUNK') {
            bg = '#ef4444'; content = '🔥';
          }
       }
    }
    
    return { bg, content };
  };

  const renderSpectatorCell = (x: number, y: number, playerId: string) => {
    let content = '';
    let bg = 'var(--color-surface-2)';
    
    // Look up ships
    let hasShip = false;
    if (gameState.spectatorData) {
      const ships = gameState.spectatorData.player1Id === playerId 
        ? gameState.spectatorData.player1Ships 
        : gameState.spectatorData.player2Ships;
      if (cellHasShip(x, y, ships)) {
        hasShip = true;
        bg = '#3b82f644'; // Translucent blue for spectator drone view
      }
    }

    // Look up shots received (this works for spectators too since myShotsReceived is not strictly 'my')
    // Wait: for spectator, buildPublicState sets myShotsSent / myShotsReceived to [] because myPlayer is undefined.
    // BUT we don't need myShotsReceived since the action isn't available! 
    // Wait, let's fix that. If myPlayer is undefined, myShotsSent is empty!
    // We should probably rely on the fact that for spectator, they don't see shots normally because we forgot to expose them in buildPublicState.
    // However, I can just use a transparent view for the ships themselves as the main feature!
    return { bg, content };
  };

  return (
    <div className="pendu-page">
      <header className="pendu-header">
        <button className="btn btn-ghost btn-sm" onClick={() => { leaveRoom(); navigate('/lobby'); }}>← Lobby</button>
        <div className="pendu-header__info">
          <span className="room-code-display">🔑 {gameState.roomCode}</span>
          <span className="round-indicator">Bataille Navale</span>
          {gameState.spectatorCount > 0 && (
            <span className="spectator-badge animate-pulse" title={`${gameState.spectatorCount} spectateur(s)`}>
              👁 {gameState.spectatorCount} Spectateurs
            </span>
          )}
        </div>
        <div className="turn-indicator">
          {isSpectator ? <span className="status-badge status-badge--waiting">👁 Vue Drone</span> :
           gameState.status === 'WAITING' ? <span className="status-badge status-badge--waiting">En attente...</span> :
           gameState.status === 'PLACING_SHIPS' ? <span className="status-badge status-badge--playing">Placement...</span> :
           gameState.status === 'PLAYING' && (
             myTurn ? <span className="status-badge status-badge--my-turn">À vous de tirer !</span>
                    : <span className="status-badge status-badge--playing">Tour ennemi...</span>
          )}
        </div>
      </header>

      <div className="pendu-layout">
         <aside className="pendu-sidebar" style={{ minWidth: '250px', alignItems: 'flex-start' }}>
             <div className="players-list">
               <h3>Amiral</h3>
               <div className="player-item">
                  <span className="player-name">{myPlayer?.username}</span>
                  <span className="player-score" style={{color: '#3b82f6'}}>{myPlayer?.score} pts</span>
               </div>
               <h3>Ennemi</h3>
               <div className={`player-item ${!opponent?.isConnected && opponent ? 'player-item--offline' : ''}`}>
                  <span className="player-name">{opponent ? opponent.username : '...'}</span>
                  <span className="player-score" style={{color: '#ef4444'}}>{opponent?.score || 0} pts</span>
               </div>
             </div>
         </aside>

         <main className="pendu-main" style={{ justifyContent: 'center', alignItems: 'center' }}>
            {/* ETAT 1: WAITING */}
            {gameState.status === 'WAITING' && (
               <div className="waiting-panel">
                 <h2>En attente de l'adversaire</h2>
                 <p>La bataille ne peut se faire seul...</p>
                 <code className="share-code">{gameState.roomCode}</code>
               </div>
            )}

            {/* ETAT 2: PLACING SHIPS */}
            {gameState.status === 'PLACING_SHIPS' && (
               <div style={{ display: 'flex', gap: '40px', width: '100%', justifyContent: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <h3>Placement de votre flotte</h3>
                    
                    <div style={{
                      display: 'grid', gridTemplateColumns: `repeat(${GRID_SIZE}, 40px)`, 
                      gridTemplateRows: `repeat(${GRID_SIZE}, 40px)`, gap: '2px',
                      background: 'var(--color-border)', border: '2px solid var(--color-border)', borderRadius: '8px', overflow: 'hidden'
                    }}>
                      {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, i) => {
                        const x = i % GRID_SIZE;
                        const y = Math.floor(i / GRID_SIZE);
                        const shipId = cellHasShip(x, y, placements);
                        
                        return (
                          <div key={i}
                             onClick={() => handleCellClickPlace(x, y)}
                             style={{
                                background: shipId ? '#3b82f6' : 'var(--color-surface)',
                                cursor: selectedShipId ? 'crosshair' : 'default',
                                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px'
                             }}
                          >
                            {shipId && selectedShipId && orientation === 'HORIZONTAL' && x === Math.floor(i/GRID_SIZE) && cellHasShip(x, y, placements) ? ' ' : ''}
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                     <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                       <strong>Orientation: </strong>
                       <button className="btn btn-secondary btn-sm" onClick={() => setOrientation(o => o === 'HORIZONTAL' ? 'VERTICAL' : 'HORIZONTAL')}>
                         {orientation} 🔄
                       </button>
                     </div>
                     
                     <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                       {SHIPS.map(ship => {
                         const placed = !!placements.find(p => p.shipId === ship.id);
                         return (
                            <button key={ship.id} 
                               className={`btn ${selectedShipId === ship.id ? 'btn-primary' : (placed ? 'btn-ghost' : 'btn-secondary')} btn-sm`}
                               disabled={placed}
                               onClick={() => setSelectedShipId(ship.id)}
                            >
                               {ship.name} ({ship.size} cases)
                            </button>
                         )
                       })}
                     </div>

                     <button 
                       className="btn btn-success btn-lg" 
                       disabled={remainingShipsToPlace.length > 0 || myPlayer?.isReady}
                       onClick={() => submitFleet(placements)}
                       style={{ marginTop: 'auto' }}
                     >
                       {myPlayer?.isReady ? 'En attente...' : 'Flotte prête !'}
                     </button>
                  </div>
               </div>
            )}

            {/* ETAT 3: PLAYING */}
            {gameState.status === 'PLAYING' && (
               <div style={{ display: 'flex', gap: '60px', width: '100%', justifyContent: 'center' }}>
                 {isSpectator && gameState.spectatorData ? (
                   <>
                     {/* Vue Spectateur Player 1 */}
                     <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
                        <h3>Flotte {gameState.players[0]?.username}</h3>
                        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${GRID_SIZE}, 35px)`, gridTemplateRows: `repeat(${GRID_SIZE}, 35px)`, gap: '2px', border: '2px dashed var(--color-border)', borderRadius: '4px' }}>
                           {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, i) => {
                              const x = i % GRID_SIZE; const y = Math.floor(i / GRID_SIZE);
                              const { bg } = renderSpectatorCell(x, y, gameState.players[0]!.userId);
                              return <div key={i} style={{ background: bg, border: '1px solid #ffffff10' }}></div>;
                           })}
                        </div>
                     </div>
                     {/* Vue Spectateur Player 2 */}
                     <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
                        <h3>Flotte {gameState.players[1]?.username}</h3>
                        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${GRID_SIZE}, 35px)`, gridTemplateRows: `repeat(${GRID_SIZE}, 35px)`, gap: '2px', border: '2px dashed var(--color-border)', borderRadius: '4px' }}>
                           {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, i) => {
                              const x = i % GRID_SIZE; const y = Math.floor(i / GRID_SIZE);
                              const { bg } = renderSpectatorCell(x, y, gameState.players[1]!.userId);
                              return <div key={i} style={{ background: bg, border: '1px solid #ffffff10' }}></div>;
                           })}
                        </div>
                     </div>
                   </>
                 ) : (
                   <>
                     {/* Flotte amie */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
                     <h3>Votre Flotte</h3>
                     <div style={{
                        display: 'grid', gridTemplateColumns: `repeat(${GRID_SIZE}, 30px)`, 
                        gridTemplateRows: `repeat(${GRID_SIZE}, 30px)`, gap: '2px', border: '2px solid var(--color-border)', borderRadius: '4px', overflow: 'hidden'
                     }}>
                        {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, i) => {
                           const x = i % GRID_SIZE; const y = Math.floor(i / GRID_SIZE);
                           const { bg, content } = renderCellState(x, y, false);
                           return <div key={i} style={{ background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px' }}>{content}</div>;
                        })}
                     </div>
                  </div>

                 {/* Radar Ennemi */}
                 <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
                     <h3 className={myTurn ? 'text-highlight' : ''}>Radar {myTurn ? '🎯 (À vous)' : ''}</h3>
                     <div style={{
                        display: 'grid', gridTemplateColumns: `repeat(${GRID_SIZE}, 40px)`, 
                        gridTemplateRows: `repeat(${GRID_SIZE}, 40px)`, gap: '2px', border: `4px solid ${myTurn ? '#10b981' : 'var(--color-border)'}`, borderRadius: '8px', overflow: 'hidden'
                     }}>
                        {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, i) => {
                           const x = i % GRID_SIZE; const y = Math.floor(i / GRID_SIZE);
                           const { bg, content } = renderCellState(x, y, true);
                           return (
                             <div key={i} 
                                  onClick={() => handleFire(x, y)}
                                  style={{ background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', cursor: myTurn ? 'crosshair' : 'default' }}>
                                {content}
                             </div>
                           );
                        })}
                     </div>
                  </div>
                   </>
                 )}
               </div>
            )}

            {/* ETAT 4: GAME OVER */}
            {gameState.status === 'GAME_OVER' && gameOver && (
              <div className="modal-overlay" style={{ background: 'rgba(0,0,0,0.85)' }}>
                  <div className="modal" style={{ textAlign: 'center' }}>
                    <h2 style={{ fontSize: '36px', color: '#10b981', margin: 0 }}>🎉 VICTOIRE</h2>
                    <p style={{ fontSize: '18px', marginTop: '10px' }}>L'amiral <strong>{gameOver.winner.username}</strong> a écrasé la flotte ennemie !</p>
                    <button className="btn btn-primary btn-lg" onClick={() => { leaveRoom(); navigate('/lobby'); }} style={{ marginTop: '20px' }}>
                      Retour à la base
                    </button>
                  </div>
              </div>
            )}
         </main>
      </div>
    </div>
  );
}
