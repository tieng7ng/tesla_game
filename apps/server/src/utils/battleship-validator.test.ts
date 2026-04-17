import { describe, it, expect } from 'vitest';
import { getShipCoordinates, validateFleet } from './battleship-validator.js';
import type { ShipPlacement } from '@tesla-game/shared';

// ─────────────────────────────────────────────────────────────────────────────
// getShipCoordinates
// ─────────────────────────────────────────────────────────────────────────────
describe('getShipCoordinates', () => {
  it('retourne les coordonnées horizontales correctes', () => {
    const p: ShipPlacement = { shipId: 'destroyer', x: 2, y: 3, orientation: 'HORIZONTAL' };
    expect(getShipCoordinates(p, 2)).toEqual([
      { x: 2, y: 3 },
      { x: 3, y: 3 },
    ]);
  });

  it('retourne les coordonnées verticales correctes', () => {
    const p: ShipPlacement = { shipId: 'destroyer', x: 2, y: 3, orientation: 'VERTICAL' };
    expect(getShipCoordinates(p, 2)).toEqual([
      { x: 2, y: 3 },
      { x: 2, y: 4 },
    ]);
  });

  it('retourne une seule case pour un navire de taille 1', () => {
    const p: ShipPlacement = { shipId: 'destroyer', x: 5, y: 7, orientation: 'HORIZONTAL' };
    expect(getShipCoordinates(p, 1)).toEqual([{ x: 5, y: 7 }]);
  });

  it('couvre toutes les cases du porte-avions horizontal (taille 5)', () => {
    const p: ShipPlacement = { shipId: 'carrier', x: 0, y: 0, orientation: 'HORIZONTAL' };
    expect(getShipCoordinates(p, 5)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
      { x: 4, y: 0 },
    ]);
  });

  it('couvre toutes les cases du porte-avions vertical (taille 5)', () => {
    const p: ShipPlacement = { shipId: 'carrier', x: 4, y: 0, orientation: 'VERTICAL' };
    expect(getShipCoordinates(p, 5)).toEqual([
      { x: 4, y: 0 },
      { x: 4, y: 1 },
      { x: 4, y: 2 },
      { x: 4, y: 3 },
      { x: 4, y: 4 },
    ]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// validateFleet
// ─────────────────────────────────────────────────────────────────────────────

/** Flotte valide de référence — tous les navires bien séparés */
const VALID_FLEET: ShipPlacement[] = [
  { shipId: 'carrier',    x: 0, y: 0, orientation: 'HORIZONTAL' }, // taille 5 → (0-4, 0)
  { shipId: 'battleship', x: 0, y: 1, orientation: 'HORIZONTAL' }, // taille 4 → (0-3, 1)
  { shipId: 'cruiser',    x: 0, y: 2, orientation: 'HORIZONTAL' }, // taille 3 → (0-2, 2)
  { shipId: 'submarine',  x: 0, y: 3, orientation: 'HORIZONTAL' }, // taille 3 → (0-2, 3)
  { shipId: 'destroyer',  x: 0, y: 4, orientation: 'HORIZONTAL' }, // taille 2 → (0-1, 4)
];

describe('validateFleet', () => {
  it('accepte une flotte entièrement valide', () => {
    expect(validateFleet(VALID_FLEET)).toEqual({ valid: true });
  });

  it('rejette une flotte avec un nombre incorrect de navires', () => {
    const { valid, error } = validateFleet(VALID_FLEET.slice(0, 3));
    expect(valid).toBe(false);
    expect(error).toBeDefined();
  });

  it('rejette une flotte avec un navire en doublon', () => {
    // carrier apparaît deux fois, destroyer absent → Set.size=4 ≠ 5
    const withDuplicate: ShipPlacement[] = [
      { shipId: 'carrier',    x: 0, y: 0, orientation: 'HORIZONTAL' },
      { shipId: 'carrier',    x: 0, y: 9, orientation: 'HORIZONTAL' }, // doublon
      { shipId: 'battleship', x: 0, y: 1, orientation: 'HORIZONTAL' },
      { shipId: 'cruiser',    x: 0, y: 2, orientation: 'HORIZONTAL' },
      { shipId: 'submarine',  x: 0, y: 3, orientation: 'HORIZONTAL' },
    ];
    const { valid, error } = validateFleet(withDuplicate);
    expect(valid).toBe(false);
    expect(error).toMatch(/doublon|manquant/i);
  });

  it('rejette un navire inconnu', () => {
    const withUnknown: ShipPlacement[] = [
      ...VALID_FLEET.slice(1),
      { shipId: 'unknown_ship', x: 0, y: 9, orientation: 'HORIZONTAL' },
    ];
    const { valid, error } = validateFleet(withUnknown);
    expect(valid).toBe(false);
    expect(error).toBeDefined();
  });

  it('rejette un navire dépassant la grille en horizontal (x + size > 10)', () => {
    const outOfBounds: ShipPlacement[] = [
      ...VALID_FLEET.slice(1),
      { shipId: 'carrier', x: 7, y: 0, orientation: 'HORIZONTAL' }, // 7 + 5 = 12 > 10
    ];
    const { valid, error } = validateFleet(outOfBounds);
    expect(valid).toBe(false);
    expect(error).toMatch(/dépasse/i);
  });

  it('rejette un navire dépassant la grille en vertical (y + size > 10)', () => {
    const outOfBounds: ShipPlacement[] = [
      ...VALID_FLEET.slice(1),
      { shipId: 'carrier', x: 0, y: 7, orientation: 'VERTICAL' }, // 7 + 5 = 12 > 10
    ];
    const { valid, error } = validateFleet(outOfBounds);
    expect(valid).toBe(false);
    expect(error).toMatch(/dépasse/i);
  });

  it('rejette un navire avec une coordonnée négative', () => {
    const negative: ShipPlacement[] = [
      ...VALID_FLEET.slice(1),
      { shipId: 'carrier', x: -1, y: 0, orientation: 'HORIZONTAL' },
    ];
    const { valid, error } = validateFleet(negative);
    expect(valid).toBe(false);
    expect(error).toBeDefined();
  });

  it('rejette deux navires qui se chevauchent', () => {
    const overlapping: ShipPlacement[] = [
      { shipId: 'carrier',    x: 0, y: 0, orientation: 'HORIZONTAL' }, // (0-4, 0)
      { shipId: 'battleship', x: 2, y: 0, orientation: 'HORIZONTAL' }, // (2-5, 0) → collision en (2,0)
      { shipId: 'cruiser',    x: 0, y: 2, orientation: 'HORIZONTAL' },
      { shipId: 'submarine',  x: 0, y: 3, orientation: 'HORIZONTAL' },
      { shipId: 'destroyer',  x: 0, y: 4, orientation: 'HORIZONTAL' },
    ];
    const { valid, error } = validateFleet(overlapping);
    expect(valid).toBe(false);
    expect(error).toMatch(/collision/i);
  });

  it('accepte des navires placés exactement bord à bord (sans se toucher)', () => {
    const adjacent: ShipPlacement[] = [
      { shipId: 'carrier',    x: 0, y: 0, orientation: 'HORIZONTAL' }, // (0-4, 0)
      { shipId: 'battleship', x: 5, y: 0, orientation: 'HORIZONTAL' }, // (5-8, 0) — juste après
      { shipId: 'cruiser',    x: 0, y: 1, orientation: 'HORIZONTAL' },
      { shipId: 'submarine',  x: 0, y: 2, orientation: 'HORIZONTAL' },
      { shipId: 'destroyer',  x: 0, y: 3, orientation: 'HORIZONTAL' },
    ];
    expect(validateFleet(adjacent)).toEqual({ valid: true });
  });
});
