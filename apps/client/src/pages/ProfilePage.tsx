import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { profileApi, ProfileData } from '../api/profile.api';
import { useAuthStore } from '../stores/useAuthStore';

export default function ProfilePage() {
  const navigate = useNavigate();
  const { accessToken } = useAuthStore();
  
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    setLoading(true);
    profileApi.getProfile(accessToken)
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, [accessToken]);

  if (loading) {
    return (
      <div className="auth-page">
        <div className="loading-spinner" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="auth-page">
        <div className="alert alert-error">
          <span>⚠ {error || 'Erreur inconnue'}</span>
          <button onClick={() => navigate('/lobby')}>Retour Hub</button>
        </div>
      </div>
    );
  }

  const { stats, history, username, createdAt } = data;

  return (
    <div className="lobby-page" style={{ maxWidth: '900px', padding: '40px 24px' }}>
      <header className="lobby-header" style={{ marginBottom: '40px' }}>
        <div className="lobby-logo">
          <span className="logo-icon">👤</span>
          <div>
            <h1>Dossier Pilote</h1>
            <p className="auth-subtitle">{username} - Enregistré le {new Date(createdAt).toLocaleDateString()}</p>
          </div>
        </div>
        <button className="btn btn-secondary" onClick={() => navigate('/lobby')}>
          ← Retour au Hub
        </button>
      </header>

      {/* Statistiques globales */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '24px', marginBottom: '40px' }}>
        <div style={{ background: 'var(--color-surface)', padding: '24px', borderRadius: '16px', border: '1px solid var(--color-border)', textAlign: 'center' }}>
          <h3 style={{ color: 'var(--color-text-muted)', fontSize: '14px', marginBottom: '8px' }}>SCORE TOTAL</h3>
          <div style={{ fontSize: '36px', fontWeight: 900, color: 'var(--color-brand)' }}>{stats.totalPoints}</div>
        </div>
        <div style={{ background: 'var(--color-surface)', padding: '24px', borderRadius: '16px', border: '1px solid var(--color-border)', textAlign: 'center' }}>
          <h3 style={{ color: 'var(--color-text-muted)', fontSize: '14px', marginBottom: '8px' }}>WIN RATE</h3>
          <div style={{ fontSize: '36px', fontWeight: 900, color: stats.winRate > 50 ? '#10b981' : 'var(--color-text)' }}>{stats.winRate}%</div>
        </div>
        <div style={{ background: 'var(--color-surface)', padding: '24px', borderRadius: '16px', border: '1px solid var(--color-border)', textAlign: 'center' }}>
          <h3 style={{ color: 'var(--color-text-muted)', fontSize: '14px', marginBottom: '8px' }}>PARTIES JOUÉES</h3>
          <div style={{ fontSize: '36px', fontWeight: 900, color: 'var(--color-text)' }}>{stats.totalGames}</div>
          <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '8px' }}>
            <span style={{color: '#10b981'}}>{stats.wins}V</span> - {stats.draws}N - <span style={{color: '#ef4444'}}>{stats.losses}D</span>
          </div>
        </div>
      </div>

      {/* Activité par module */}
      <h2 style={{ fontSize: '18px', fontWeight: 800, textTransform: 'uppercase', marginBottom: '20px', letterSpacing: '0.1em' }}>Activité par module</h2>
      <div style={{ display: 'flex', gap: '24px', marginBottom: '40px', flexWrap: 'wrap' }}>
        {[
          { name: 'Pendu', icon: '📝', data: stats.byGame.PENDU },
          { name: 'Loto', icon: '🎲', data: stats.byGame.LOTO },
          { name: 'Bataille Nav.', icon: '⚓', data: stats.byGame.BATAILLE_NAVALE },
        ].map(game => (
          <div key={game.name} style={{ flex: 1, minWidth: '200px', background: 'var(--color-surface-2)', padding: '16px', borderRadius: '12px', border: '1px solid var(--color-border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <span style={{ fontSize: '24px' }}>{game.icon}</span>
              <span style={{ fontWeight: 700, fontSize: '14px' }}>{game.name}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--color-text-muted)', marginBottom: '4px' }}>
               <span>Parties:</span> <span>{game.data.played}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--color-text-muted)', marginBottom: '4px' }}>
               <span>Victoires:</span> <span style={{color: game.data.wins > 0 ? '#10b981' : ''}}>{game.data.wins}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--color-text-muted)'}}>
               <span>Points RNG:</span> <span style={{fontWeight: 700, color: 'var(--color-brand-light)'}}>{game.data.points}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Historique récent */}
      <h2 style={{ fontSize: '18px', fontWeight: 800, textTransform: 'uppercase', marginBottom: '20px', letterSpacing: '0.1em' }}>Historique de Combat</h2>
      {history.length === 0 ? (
        <p style={{ color: 'var(--color-text-muted)', fontStyle: 'italic' }}>Aucune partie enregistrée.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {history.map((record) => {
            const isWin = record.result === 'WIN';
            const isDraw = record.result === 'DRAW';
            let icon = '🎮';
            if (record.game === 'PENDU') icon = '📝';
            if (record.game === 'LOTO') icon = '🎲';
            if (record.game === 'BATAILLE_NAVALE') icon = '⚓';

            return (
              <div key={record.id} style={{ 
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                background: 'var(--color-surface)', padding: '16px', borderRadius: '12px',
                border: '1px solid', borderColor: isWin ? '#10b98133' : (isDraw ? 'var(--color-border)' : '#ef444433'),
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  <div style={{ fontSize: '24px', opacity: 0.8 }}>{icon}</div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '15px' }}>{record.game.replace('_', ' ')}</div>
                    <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                      Room {record.roomCode} • Mode {record.mode} • {new Date(record.playedAt).toLocaleString()}
                    </div>
                  </div>
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', textAlign: 'right' }}>
                  <div style={{ 
                    padding: '4px 10px', borderRadius: '4px', fontSize: '12px', fontWeight: 800,
                    background: isWin ? '#10b98122' : (isDraw ? 'var(--color-surface-2)' : '#ef444422'),
                    color: isWin ? '#10b981' : (isDraw ? 'currentColor' : '#ef4444')
                  }}>
                    {record.result}
                  </div>
                  <div style={{ fontSize: '16px', fontWeight: 900, width: '60px', color: record.points > 0 ? '#10b981' : 'inherit' }}>
                    {record.points > 0 ? `+${record.points}` : record.points}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
