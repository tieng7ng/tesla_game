import { redis } from '../db/redis.js';

const ROOM_TTL_SECONDS = 7200; // 2h

/**
 * Génère un code de room unique de 6 caractères alphanumériques majuscules.
 * Vérifie l'unicité dans Redis avant de retourner.
 */
export const generateUniqueRoomCode = async (): Promise<string> => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Pas O/0/1/I pour éviter confusion
  let code: string;
  let exists: number;

  do {
    code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    exists = await redis.exists(`room:${code}`);
  } while (exists > 0);

  return code;
};

/**
 * Interface de base représentant une room stockée dans Redis.
 * Chaque jeu étend cette interface avec son propre état.
 */
export interface BaseRoom {
  code: string;
  game: 'PENDU' | 'LOTO' | 'BATAILLE_NAVALE';
  hostId: string;
  status: 'WAITING' | 'PLAYING' | 'FINISHED';
  createdAt: string;
}

/** Sauvegarde l'état d'une room dans Redis avec TTL */
export const saveRoom = async (code: string, data: object): Promise<void> => {
  await redis.set(`room:${code}`, JSON.stringify(data), 'EX', ROOM_TTL_SECONDS);
};

/** Récupère l'état d'une room depuis Redis */
export const getRoom = async <T = Record<string, unknown>>(code: string): Promise<T | null> => {
  const raw = await redis.get(`room:${code}`);
  if (!raw) return null;
  return JSON.parse(raw) as T;
};

/** Supprime une room de Redis */
export const deleteRoom = async (code: string): Promise<void> => {
  await redis.del(`room:${code}`);
};

/** Renouvelle le TTL d'une room active (à appeler à chaque événement) */
export const refreshRoomTTL = async (code: string): Promise<void> => {
  await redis.expire(`room:${code}`, ROOM_TTL_SECONDS);
};
