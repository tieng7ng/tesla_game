import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mock Redis AVANT l'import du module testé ────────────────────────────────
const execMock = vi.fn();
const pipelineMock = {
  incr: vi.fn().mockReturnThis(),
  expire: vi.fn().mockReturnThis(),
  exec: execMock,
};

vi.mock('../db/redis.js', () => ({
  redis: {
    pipeline: vi.fn(() => pipelineMock),
  },
}));

import { checkSocketRateLimit } from './rate-limit.js';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Crée un socket mock minimal attendu par checkSocketRateLimit */
function makeSocket(userId?: string) {
  return {
    user: userId ? { userId, username: 'Tester' } : undefined,
    emit: vi.fn(),
  } as any;
}

/** Configure execMock pour simuler un compteur Redis à la valeur `count` */
function setRedisCount(count: number) {
  execMock.mockResolvedValue([[null, count], [null, 1]]);
}

// ─────────────────────────────────────────────────────────────────────────────
// checkSocketRateLimit
// ─────────────────────────────────────────────────────────────────────────────
describe('checkSocketRateLimit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pipelineMock.incr.mockReturnThis();
    pipelineMock.expire.mockReturnThis();
  });

  it('retourne false immédiatement si socket.user est absent', async () => {
    const socket = makeSocket(); // pas de user
    const result = await checkSocketRateLimit(socket, 'test:event', 5, 10);
    expect(result).toBe(false);
    expect(pipelineMock.incr).not.toHaveBeenCalled();
  });

  it('retourne true si le compteur est en-dessous de la limite', async () => {
    setRedisCount(3); // limite = 5
    const socket = makeSocket('user1');
    const result = await checkSocketRateLimit(socket, 'loto:draw', 5, 10);
    expect(result).toBe(true);
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it('retourne true si le compteur est exactement égal à la limite', async () => {
    setRedisCount(5); // limite = 5, current=5, condition > 5 est fausse
    const socket = makeSocket('user1');
    const result = await checkSocketRateLimit(socket, 'loto:draw', 5, 10);
    expect(result).toBe(true);
  });

  it('retourne false et émet une erreur quand la limite est dépassée', async () => {
    setRedisCount(6); // limite = 5, current=6 > 5
    const socket = makeSocket('user1');
    const result = await checkSocketRateLimit(socket, 'loto:draw', 5, 10);
    expect(result).toBe(false);
    expect(socket.emit).toHaveBeenCalledOnce();
    expect(socket.emit).toHaveBeenCalledWith('error', expect.objectContaining({
      code: 'RATE_LIMITED',
    }));
  });

  it('inclut le nom de l\'événement dans le message d\'erreur', async () => {
    setRedisCount(99);
    const socket = makeSocket('user1');
    await checkSocketRateLimit(socket, 'battleship:fire', 10, 10);
    const emitCall = socket.emit.mock.calls[0];
    expect(emitCall[1].message).toContain('battleship:fire');
  });

  it('utilise la bonne clé Redis (userId + eventName)', async () => {
    setRedisCount(1);
    const socket = makeSocket('abc123');
    await checkSocketRateLimit(socket, 'pendu:guess', 10, 30);
    expect(pipelineMock.incr).toHaveBeenCalledWith('rl:socket:abc123:pendu:guess');
  });

  it('applique la fenêtre temporelle correcte (windowSec)', async () => {
    setRedisCount(1);
    const socket = makeSocket('user1');
    await checkSocketRateLimit(socket, 'loto:draw', 10, 60);
    expect(pipelineMock.expire).toHaveBeenCalledWith(expect.any(String), 60);
  });

  it('retourne true avec la limite et la fenêtre par défaut (10/10s)', async () => {
    setRedisCount(1);
    const socket = makeSocket('user1');
    const result = await checkSocketRateLimit(socket, 'some:event');
    expect(result).toBe(true);
  });
});
