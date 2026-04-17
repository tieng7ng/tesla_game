import { generateUniqueRoomCode, getRoom, saveRoom, refreshRoomTTL } from './RoomManager.js';
import { 
  BatailleState, BatailleStatus, BataillePlayer, BataillePlayerPrivate, 
  ShipPlacement, ShotAction, SHIPS 
} from '@tesla-game/shared';
import { getShipCoordinates, validateFleet } from '../utils/battleship-validator.js';

export interface BatailleRoomData {
  code: string;
  hostId: string;
  status: BatailleStatus;
  players: BataillePlayerPrivate[];
  spectators: BataillePlayer[];
  currentTurnIndex: number;
}

// Convert room state to stripped down public state
export const buildPublicState = (room: BatailleRoomData, userId: string): BatailleState => {
  const myPlayer = room.players.find(p => p.userId === userId);
  
  const state: BatailleState = {
    roomCode: room.code,
    status: room.status,
    hostId: room.hostId,
    currentTurnUserId: room.status === 'PLAYING' ? room.players[room.currentTurnIndex]?.userId ?? null : null,
    spectatorCount: room.spectators ? room.spectators.length : 0,
    players: room.players.map(p => ({
      userId: p.userId,
      username: p.username,
      isReady: p.isReady,
      score: p.score,
      isConnected: p.isConnected,
    })),
    myShotsSent: myPlayer?.shotsSent ?? [],
    myShotsReceived: myPlayer?.shotsReceived ?? [],
  };

  // Asymmetric information strictly for spectators
  if (!myPlayer && room.players.length === 2 && room.status !== 'WAITING') {
    state.spectatorData = {
      player1Id: room.players[0]!.userId,
      player1Ships: room.players[0]!.ships,
      player2Id: room.players[1]!.userId,
      player2Ships: room.players[1]!.ships,
    };
  }

  return state;
};

export const createBatailleRoom = async (
  hostId: string,
  username: string,
): Promise<BatailleRoomData> => {
  const code = await generateUniqueRoomCode();

  const room: BatailleRoomData = {
    code,
    hostId,
    status: 'WAITING',
    players: [{
      userId: hostId,
      username,
      isReady: false,
      score: 0,
      isConnected: true,
      ships: [],
      shotsSent: [],
      shotsReceived: [],
    }],
    spectators: [],
    currentTurnIndex: 0,
  };

  await saveRoom(code, room);
  return room;
};

export const joinBatailleRoom = async (
  code: string,
  userId: string,
  username: string,
): Promise<{ room: BatailleRoomData; role: 'PLAYER' | 'SPECTATOR' } | null> => {
  const room = await getRoom<BatailleRoomData>(code);
  if (!room) return null;
  if (!room.spectators) room.spectators = [];

  const existingPlayerIndex = room.players.findIndex((p) => p.userId === userId);
  if (existingPlayerIndex !== -1) {
    room.players[existingPlayerIndex]!.isConnected = true;
    await saveRoom(code, room);
    return { room, role: 'PLAYER' };
  }

  const existingSpectatorIndex = room.spectators.findIndex((p) => p.userId === userId);
  if (existingSpectatorIndex !== -1) {
    return { room, role: 'SPECTATOR' };
  }

  if (room.status === 'WAITING') {
    if (room.players.length >= 2) return null;
    room.players.push({
      userId,
      username,
      isReady: false,
      score: 0,
      isConnected: true,
      ships: [],
      shotsSent: [],
      shotsReceived: [],
    });

    if (room.players.length === 2) {
      room.status = 'PLACING_SHIPS';
    }

    await saveRoom(code, room);
    return { room, role: 'PLAYER' };
  } else {
    // Join as spectator
    room.spectators.push({
      userId,
      username,
      isReady: true,
      score: 0,
      isConnected: true,
    });
    await saveRoom(code, room);
    return { room, role: 'SPECTATOR' };
  }
};

export const submitFleet = async (
  code: string,
  userId: string,
  placements: ShipPlacement[]
): Promise<{ success: boolean; error?: string; room: BatailleRoomData | null }> => {
  const room = await getRoom<BatailleRoomData>(code);
  if (!room || room.status !== 'PLACING_SHIPS') return { success: false, error: 'Phase inattendue', room: null };

  const player = room.players.find(p => p.userId === userId);
  if (!player) return { success: false, error: 'Joueur introuvable', room };

  const { valid, error } = validateFleet(placements);
  if (!valid) {
    const res: any = { success: false, room };
    if (error) res.error = error;
    return res;
  }

  player.ships = placements;
  player.isReady = true;

  // Si tout le monde est prêt
  const allReady = room.players.every(p => p.isReady);
  if (allReady && room.players.length === 2) {
    room.status = 'PLAYING';
    // Le host commence
    room.currentTurnIndex = room.players.findIndex(p => p.userId === room.hostId);
    if (room.currentTurnIndex === -1) room.currentTurnIndex = 0;
  }

  await saveRoom(code, room);
  return { success: true, room };
};

export const fireShot = async (
  code: string,
  shooterId: string,
  x: number,
  y: number
): Promise<{ success: boolean; action?: ShotAction; gameOver?: boolean; room: BatailleRoomData | null }> => {
  const room = await getRoom<BatailleRoomData>(code);
  if (!room || room.status !== 'PLAYING') return { success: false, room: null };

  const shooterIndex = room.players.findIndex(p => p.userId === shooterId);
  if(shooterIndex !== room.currentTurnIndex) return { success: false, room }; // Not your turn

  const shooter = room.players[shooterIndex]!;
  const target = room.players.find(p => p.userId !== shooterId)!;

  // Check if already shot
  if (shooter.shotsSent.some(s => s.x === x && s.y === y)) {
    return { success: false, room }; // ALREADY_SHOT
  }

  // Hit test
  let result: ShotAction['result'] = 'MISS';
  let sunkShipId: string | undefined;

  for (const ship of target.ships) {
    const size = SHIPS.find(s => s.id === ship.shipId)?.size || 0;
    const coords = getShipCoordinates(ship, size);
    
    const hitCoords = coords.find(c => c.x === x && c.y === y);
    if (hitCoords) {
      result = 'HIT';
      shooter.score += 10;
      
      // Is sunk ? Un navire est coulé si toutes ses cases sont dans la liste des tirs reçus + ce tir actuel
      const allHits = coords.every(coord => 
        (coord.x === x && coord.y === y) || 
        target.shotsReceived.some(s => s.x === coord.x && s.y === coord.y && (s.result === 'HIT' || s.result === 'SUNK'))
      );

      if (allHits) {
        result = 'SUNK';
        sunkShipId = ship.shipId;
        shooter.score += 50; 
      }
      break;
    }
  }

  const action: ShotAction = { x, y, result };
  if (sunkShipId) action.sunkShipId = sunkShipId;
  shooter.shotsSent.push(action);
  target.shotsReceived.push(action);

  // Win check
  // Win condition: Tous les navires ennemis ont été coulés.
  // Somme des tailles de tous les navires (17) correspond au nombre total de touches ?
  let totalShipHits = 0;
  for (const hit of target.shotsReceived) {
    if (hit.result === 'HIT' || hit.result === 'SUNK') totalShipHits++;
  }
  const maxPossibleHits = SHIPS.reduce((sum, ship) => sum + ship.size, 0);
  
  const gameOver = totalShipHits >= maxPossibleHits;

  if (gameOver) {
    room.status = 'GAME_OVER';
  } else {
    // Ne change pas le tour si c'est HIT ou SUNK => On rejoue !
    if (result === 'MISS') {
       room.currentTurnIndex = (room.currentTurnIndex + 1) % 2;
    }
  }

  await saveRoom(code, room);
  await refreshRoomTTL(code);

  return { success: true, action, gameOver, room };
};

export const markPlayerDisconnected = async (code: string, userId: string) => {
  const room = await getRoom<BatailleRoomData>(code);
  if (!room) return;
  const p = room.players.find(p => p.userId === userId);
  if (p) { p.isConnected = false; await saveRoom(code, room); }
};
