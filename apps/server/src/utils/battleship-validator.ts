import { ShipPlacement, SHIPS } from '@tesla-game/shared';

// Taille de la grille (standard)
const GRID_SIZE = 10;

/** Vérifie si un placement est valide */
export const validateFleet = (placements: ShipPlacement[]): { valid: boolean; error?: string } => {
  // 1. Vérifier si tous les bateaux requis sont présents (pas de duplication non plus)
  if (placements.length !== SHIPS.length) {
    return { valid: false, error: 'Nombre de bateaux invalide' };
  }

  const shipIds = new Set(placements.map(p => p.shipId));
  if (shipIds.size !== SHIPS.length) {
    return { valid: false, error: 'Bateaux en doublon ou manquants' };
  }

  const grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(false));

  for (const placement of placements) {
    const shipDef = SHIPS.find(s => s.id === placement.shipId);
    if (!shipDef) return { valid: false, error: `Bateau inconnu: ${placement.shipId}` };

    const { x, y, orientation } = placement;
    const { size } = shipDef;

    // 2. Out of bounds ?
    if (orientation === 'HORIZONTAL') {
      if (x < 0 || x + size > GRID_SIZE || y < 0 || y >= GRID_SIZE) {
        return { valid: false, error: `Le navire ${shipDef.name} dépasse de la grille` };
      }
    } else {
      if (x < 0 || x >= GRID_SIZE || y < 0 || y + size > GRID_SIZE) {
        return { valid: false, error: `Le navire ${shipDef.name} dépasse de la grille` };
      }
    }

    // 3. Collision ?
    for (let i = 0; i < size; i++) {
      const cx = orientation === 'HORIZONTAL' ? x + i : x;
      const cy = orientation === 'VERTICAL' ? y + i : y;

      if (grid[cy]![cx]) {
        return { valid: false, error: `Collision détectée à la case (${cx}, ${cy}) pour ${shipDef.name}` };
      }
      grid[cy]![cx] = true; // Marquer la case occupée
    }
  }

  return { valid: true };
};

export const getShipCoordinates = (placement: ShipPlacement, size: number): { x: number, y: number }[] => {
  const coords = [];
  for (let i = 0; i < size; i++) {
    coords.push({
      x: placement.orientation === 'HORIZONTAL' ? placement.x + i : placement.x,
      y: placement.orientation === 'VERTICAL' ? placement.y + i : placement.y,
    });
  }
  return coords;
};
