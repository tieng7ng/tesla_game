# Proposition d'Architecture — Application Web de Jeux

> Auteur : Architecte Fullstack Senior  
> Date : 2026-04-15  
> Jeux : Pendu · Loto · Bataille Navale

---

## 1. Stack Technologique Recommandée

### Frontend
| Couche | Technologie | Justification |
|--------|-------------|---------------|
| Framework UI | **React 18 + TypeScript** | Composants réutilisables, typage strict |
| Routing | **React Router v6** | SPA multi-pages |
| State global | **Zustand** | Léger, pas de boilerplate Redux |
| Temps réel | **Socket.io-client** | Tous les jeux multijoueurs temps réel |
| Styles | **Tailwind CSS** | Utilitaire, pas de CSS custom lourd |
| Tests | **Vitest + Testing Library** | Cohérent avec Vite |
| Build | **Vite** | HMR ultra-rapide |

### Backend
| Couche | Technologie | Justification |
|--------|-------------|---------------|
| Runtime | **Node.js 20 LTS** | Même langage full-stack |
| Framework | **Express 5** | Léger, mature |
| Temps réel | **Socket.io 4** | Tous les jeux, namespaces dédiés |
| Sessions | **express-session + Redis** | Sessions serveur (anti-triche Pendu) |
| Cache / Pub-Sub | **Redis (ioredis)** | Sessions + coordination Socket.io multi-instances |
| Validation | **Zod** | Schémas partagés front/back |
| ORM | **Prisma** | Migrations, type-safe |
| Base de données | **PostgreSQL** | Scores, historique, utilisateurs |
| Auth | **JWT + refresh token** | Stateless, scalable |
| Tests | **Jest + Supertest** | API REST + logique métier |

### Infrastructure
| Couche | Technologie |
|--------|-------------|
| Conteneurisation | Docker + Docker Compose |
| Reverse proxy | Nginx |
| CI/CD | GitHub Actions |
| Déploiement | Railway / Render (PaaS) ou VPS |

---

## 2. Structure du Projet (Monorepo)

```
tesla_game/
├── apps/
│   ├── client/                   # React + Vite
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── ui/           # Boutons, modals, etc.
│   │   │   │   ├── pendu/
│   │   │   │   ├── loto/
│   │   │   │   └── bataille-navale/
│   │   │   ├── pages/
│   │   │   │   ├── Home.tsx
│   │   │   │   ├── PenduPage.tsx
│   │   │   │   ├── LotoPage.tsx
│   │   │   │   └── BatailleNavalePage.tsx
│   │   │   ├── hooks/
│   │   │   │   ├── usePendu.ts
│   │   │   │   ├── useLoto.ts
│   │   │   │   └── useBatailleNavale.ts
│   │   │   ├── stores/           # Zustand stores
│   │   │   ├── socket/           # Initialisation Socket.io client
│   │   │   │   └── index.ts
│   │   │   └── lib/
│   │   │       └── api.ts        # Axios/fetch wrapper
│   │   └── vite.config.ts
│   │
│   └── server/                   # Express + Socket.io
│       ├── src/
│       │   ├── routes/
│       │   │   ├── auth.ts
│       │   │   ├── pendu.ts
│       │   │   └── loto.ts
│       │   ├── socket/
│       │   │   ├── index.ts      # Enregistrement des namespaces
│       │   │   ├── RoomManager.ts        # Lobby générique partagé
│       │   │   ├── pendu/
│       │   │   │   ├── PenduRoom.ts
│       │   │   │   └── events.ts
│       │   │   ├── loto/
│       │   │   │   ├── LotoRoom.ts
│       │   │   │   └── events.ts
│       │   │   └── bataille-navale/
│       │   │       ├── BatailleNavaleRoom.ts
│       │   │       ├── GameEngine.ts
│       │   │       └── events.ts
│       │   ├── services/
│       │   │   ├── PenduService.ts
│       │   │   ├── LotoService.ts
│       │   │   └── BatailleNavaleService.ts
│       │   ├── middleware/
│       │   │   ├── auth.ts
│       │   │   └── sessionGuard.ts
│       │   ├── db/
│       │   │   └── prisma.ts
│       │   └── app.ts
│       └── prisma/
│           └── schema.prisma
│
├── packages/
│   └── shared/                   # Types et schémas Zod partagés
│       ├── schemas/
│       │   ├── pendu.schema.ts
│       │   ├── loto.schema.ts
│       │   └── bataille-navale.schema.ts
│       └── types/
│           └── index.ts
│
├── docker-compose.yml
├── nginx.conf
└── package.json                  # Workspaces (pnpm)
```

---

## 3. Logique Backend — Pendu Multijoueur (Anti-Triche)

### Modes de jeu
| Mode | Joueurs | Description |
|------|---------|-------------|
| **Coopératif** | 2–6 | Tous cherchent le même mot, erreurs partagées |
| **Compétitif** | 2–6 | Chacun joue le même mot simultanément, gagne celui qui le trouve en premier avec le moins d'erreurs |
| **Tour par tour** | 2–6 | Les joueurs proposent des lettres à tour de rôle |

### Principe fondamental (inchangé)
Le mot à deviner **ne quitte jamais le serveur**. Le client ne reçoit que :
- La longueur du mot (nombre de lettres)
- Les positions des lettres déjà trouvées
- Le nombre d'erreurs (partagées en coop, individuelles en compétitif)

### Architecture Socket.io — Namespace `/pendu`

```
Namespace: /pendu
└── Room: "pendu_abc123"  (2–6 joueurs, même mot)
    ├── État partagé Redis : { word, guessed[], errors, currentTurn }
    └── État individuel Redis : { errors } (mode compétitif uniquement)
```

### Flux multijoueur (mode tour par tour)

```
Joueur 1              Serveur               Joueur 2 & 3
   |                     |                       |
   |-- create_room ------>|                       |
   |<-- room_code: ABC ---|                       |
   |                      |<-- join_room: ABC ----|
   |                      |  (jusqu'à 6 joueurs)  |
   |-- start_game ------->|                       |
   |                 Génère le mot                |
   |                 Stocke dans Redis :          |
   |                 { word: "CHATEAU",           |
   |                   roomId: "ABC",             |
   |                   guessed: [],               |
   |                   errors: 0,                 |
   |                   maxErrors: 6,              |
   |                   turnOrder: [J1, J2, J3],   |
   |                   currentTurn: 0 }           |
   |<-- game_start -------|-- game_start -------->|
   |   { mask:"_______",  |   { mask:"_______" }  |
   |     yourTurn: true } |                       |
   |                      |                       |
   |-- guess: "A" ------->|                       |
   |              Vérifie, met à jour Redis       |
   |<-- guess_result -----|-- guess_result ------>|
   |  { mask:"_A_A___",   |  { mask:"_A_A___",    |
   |    found: true,      |    found: true,        |
   |    player: "J1" }    |    nextTurn: "J2" }   |
   |                      |-- your_turn --------->|
```

### PenduRoom (état Redis partagé)

```typescript
// server/src/socket/pendu/PenduRoom.ts

interface PenduRoomState {
  roomId: string;
  word: string;           // ← JAMAIS envoyé au client
  guessed: string[];      // lettres proposées (tous modes)
  errors: number;         // erreurs partagées (coop/turn_by_turn)
  maxErrors: number;
  mode: 'coop' | 'competitive' | 'turn_by_turn';
  // [H1] players identifiés par userId (stable, issu du JWT) — socketId mis à jour à la reconnexion
  players: { userId: string; socketId: string; username: string; errors?: number; found?: boolean }[];
  turnOrder: string[];    // userIds dans l'ordre (turn_by_turn uniquement)
  currentTurnIndex: number;
  status: 'waiting' | 'playing' | 'finished';
}

export class PenduRoom {
  static async create(roomId: string, mode: PenduRoomState['mode'], hostUserId: string, hostSocketId: string) {
    const word = pickRandomWord().toUpperCase();
    const state: PenduRoomState = {
      roomId, word,
      guessed: [], errors: 0, maxErrors: 6,
      mode,
      players: [{ userId: hostUserId, socketId: hostSocketId, username: '', errors: 0 }],
      turnOrder: [hostUserId], // [H1] turnOrder stocke des userIds, pas des socketIds
      currentTurnIndex: 0,
      status: 'waiting',
    };
    await redis.set(`pendu:room:${roomId}`, JSON.stringify(state), 'EX', 3600);
    return state;
  }

  // [H1] Mise à jour du socketId actif après reconnexion
  static async updatePlayerSocket(roomId: string, userId: string, newSocketId: string) {
    const state = await PenduRoom.load(roomId);
    if (!state) return;
    const player = state.players.find(p => p.userId === userId);
    if (player) {
      player.socketId = newSocketId;
      await redis.set(`pendu:room:${roomId}`, JSON.stringify(state), 'EX', 3600);
    }
  }

  static async guess(roomId: string, userId: string, letter: string) {
    const state = await PenduRoom.load(roomId);
    if (!state) throw new Error('Room introuvable');

    // [M4] En mode compétitif, pas de tour imposé — chaque joueur joue librement et indépendamment
    // [H1] En tour par tour, vérifier via userId (stable) et non socketId
    if (state.mode === 'turn_by_turn') {
      if (state.turnOrder[state.currentTurnIndex] !== userId) {
        return { error: 'NOT_YOUR_TURN' };
      }
    }

    const L = letter.toUpperCase();

    // [M3] Retourner ALREADY_GUESSED sans consommer le tour si la lettre a déjà été proposée
    if (state.guessed.includes(L)) {
      return { error: 'ALREADY_GUESSED' };
    }

    state.guessed.push(L);
    const found = state.word.includes(L);
    if (!found) {
      // [M4] En compétitif, incrémenter uniquement l'erreur du joueur (pas de compteur global)
      if (state.mode === 'competitive') {
        const p = state.players.find(p => p.userId === userId);
        if (p) p.errors = (p.errors ?? 0) + 1;
      } else {
        state.errors++;
      }
    }

    // [M3] Avancer le tour uniquement en mode turn_by_turn (pas en compétitif ni coop)
    if (state.mode === 'turn_by_turn') {
      state.currentTurnIndex = (state.currentTurnIndex + 1) % state.turnOrder.length;
    }

    const mask = state.word.split('').map(c => state.guessed.includes(c) ? c : '_').join('');
    const won = !mask.includes('_');
    const lost = state.mode === 'competitive'
      ? state.players.every(p => (p.errors ?? 0) >= state.maxErrors)
      : state.errors >= state.maxErrors;

    if (won || lost) state.status = 'finished';

    await redis.set(`pendu:room:${roomId}`, JSON.stringify(state), 'EX', 3600);

    // [H1] Résoudre le socketId courant du prochain joueur pour le broadcast
    const nextUserId = state.turnOrder[state.currentTurnIndex];
    const nextPlayer = state.players.find(p => p.userId === nextUserId);

    return {
      mask,
      guessed: state.guessed,
      errors: state.errors,
      nextTurnUserId: nextUserId,           // stable — pour logique serveur
      nextTurnSocketId: nextPlayer?.socketId, // volatile — pour ciblage socket
      status: state.status,
      ...(state.status === 'finished' && { word: state.word }), // révélé uniquement en fin
    };
  }

  static async load(roomId: string): Promise<PenduRoomState | null> {
    const raw = await redis.get(`pendu:room:${roomId}`);
    return raw ? JSON.parse(raw) : null;
  }
}
```

### Implémentation PenduService

> **[H2] Dépréciation** : `PenduService` (REST, basé sur `req.session.id`) est **obsolète** depuis l'introduction de `PenduRoom` (Socket.io, multijoueur). Il est conservé ici à titre de référence uniquement. Pour tout nouveau développement, utiliser exclusivement `PenduRoom`. Si le mode solo est abandonné, supprimer `PenduService`, son router et la route `/api/pendu/*`.

```typescript
// server/src/services/PenduService.ts
// @deprecated — remplacé par PenduRoom (Socket.io). Ne pas utiliser pour les nouvelles fonctionnalités.

import { redis } from '../db/redis';
import { WORD_LIST } from '../data/words';

interface PenduSession {
  word: string;           // ← JAMAIS exposé au client
  guessed: string[];
  errors: number;
  maxErrors: number;
}

export class PenduService {
  private static TTL = 3600; // 1h en secondes

  static async startGame(sessionId: string): Promise<{ mask: string; maxErrors: number }> {
    const word = WORD_LIST[Math.floor(Math.random() * WORD_LIST.length)].toUpperCase();

    const session: PenduSession = {
      word,
      guessed: [],
      errors: 0,
      maxErrors: 6,
    };

    // Stockage dans Redis — TTL 1h
    await redis.set(`pendu:${sessionId}`, JSON.stringify(session), 'EX', this.TTL);

    return {
      mask: '_'.repeat(word.length),
      maxErrors: session.maxErrors,
    };
  }

  static async guess(
    sessionId: string,
    letter: string
  ): Promise<{ mask: string; errors: number; status: 'playing' | 'won' | 'lost'; word?: string }> {
    const raw = await redis.get(`pendu:${sessionId}`);
    if (!raw) throw new Error('Session expirée ou introuvable');

    const session: PenduSession = JSON.parse(raw);
    const L = letter.toUpperCase();

    if (!session.guessed.includes(L)) {
      session.guessed.push(L);
      if (!session.word.includes(L)) session.errors++;
    }

    const mask = session.word
      .split('')
      .map((c) => (session.guessed.includes(c) ? c : '_'))
      .join('');

    const won = !mask.includes('_');
    const lost = session.errors >= session.maxErrors;

    // Persiste la mise à jour
    await redis.set(`pendu:${sessionId}`, JSON.stringify(session), 'EX', this.TTL);

    // Le mot n'est révélé qu'en cas de défaite
    return {
      mask,
      errors: session.errors,
      status: won ? 'won' : lost ? 'lost' : 'playing',
      ...(lost && { word: session.word }),
    };
  }
}
```

### Route Express

```typescript
// server/src/routes/pendu.ts

import { Router } from 'express';
import { PenduService } from '../services/PenduService';
import { sessionGuard } from '../middleware/sessionGuard';

const router = Router();

router.post('/start', sessionGuard, async (req, res) => {
  const result = await PenduService.startGame(req.session.id);
  res.json(result);
});

router.post('/guess', sessionGuard, async (req, res) => {
  const { letter } = req.body; // Validé par Zod middleware
  const result = await PenduService.guess(req.session.id, letter);
  res.json(result);
});

export default router;
```

### Pourquoi cette approche est sécurisée
- Le mot est stocké dans **Redis côté serveur**, lié à un `sessionId` HTTP-only cookie
- L'utilisateur ne peut pas inspecter le réseau : aucune réponse ne contient le mot
- Le cookie de session est `httpOnly: true, sameSite: 'strict'` — non accessible via JS
- TTL Redis = expiration automatique des parties abandonnées

---

## 4. Bataille Navale — Architecture Socket.io Temps Réel

### Namespaces et Rooms

```
Socket.io Server
└── Namespace: /bataille-navale
    ├── Room: "room_abc123"  (Joueur 1 + Joueur 2)
    └── Room: "room_xyz456"  (Joueur 3 + Joueur 4)
```

### Cycle de vie d'une partie

```
Joueur 1                    Serveur                    Joueur 2
   |                           |                           |
   |-- join_lobby ------------>|                           |
   |                     Crée room_abc123                  |
   |<-- waiting_for_opponent --|                           |
   |                           |<-- join_lobby ------------|
   |                     Room complète                     |
   |<-- game_start ------------|-- game_start ------------>|
   |                           |                           |
   | [Phase placement bateaux] |                           |
   |-- place_ships ----------->|                           |
   |                           |<-- place_ships ------------|
   |                     Les deux ont placé                |
   |<-- your_turn (J1) --------|                           |
   |                           |                           |
   |-- fire { x:3, y:4 } ----->|                           |
   |                     Calcule hit/miss                  |
   |<-- fire_result { hit } ---|-- opponent_fired { 3,4 }->|
   |                           |-- your_turn (J2) -------->|
   |                           |                           |
   [... tours alternés ...]    |                           |
   |                           |                           |
   |<-- game_over (winner) ----|-- game_over (loser) ----->|
```

### Implémentation Socket.io

```typescript
// server/src/socket/bataille-navale/GameEngine.ts

export type Cell = 'empty' | 'ship' | 'hit' | 'miss';
export type Grid = Cell[][];
export type GameStatus = 'waiting' | 'placing' | 'playing' | 'finished';

interface Player {
  socketId: string;
  userId: string;
  grid: Grid;       // grille privée avec bateaux
  shots: Grid;      // grille des tirs sur l'adversaire
  ready: boolean;
}

export class BatailleNavaleGame {
  roomId: string;
  players: [Player, Player];
  currentTurnIndex: 0 | 1 = 0;
  status: GameStatus = 'placing';

  constructor(roomId: string, p1: Pick<Player, 'socketId' | 'userId'>, p2: Pick<Player, 'socketId' | 'userId'>) {
    this.roomId = roomId;
    const emptyGrid = (): Grid => Array.from({ length: 10 }, () => Array(10).fill('empty'));
    this.players = [
      { ...p1, grid: emptyGrid(), shots: emptyGrid(), ready: false },
      { ...p2, grid: emptyGrid(), shots: emptyGrid(), ready: false },
    ];
  }

  placeShips(socketId: string, grid: Grid): boolean {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || !this.validateGrid(grid)) return false;
    player.grid = grid;
    player.ready = true;
    if (this.players.every((p) => p.ready)) this.status = 'playing';
    return true;
  }

  fire(attackerSocketId: string, x: number, y: number): { result: 'hit' | 'miss' | 'invalid'; sunk?: boolean; winner?: string } {
    const attackerIdx = this.players.findIndex((p) => p.socketId === attackerSocketId);
    if (attackerIdx !== this.currentTurnIndex) return { result: 'invalid' };

    const defenderIdx = attackerIdx === 0 ? 1 : 0;
    const defender = this.players[defenderIdx];
    const attacker = this.players[attackerIdx];

    if (defender.grid[y][x] === 'ship') {
      defender.grid[y][x] = 'hit';
      attacker.shots[y][x] = 'hit';
      const sunk = this.checkSunk(defender.grid);
      const allSunk = this.countShips(defender.grid) === 0;
      if (allSunk) this.status = 'finished';
      this.currentTurnIndex = defenderIdx as 0 | 1;
      return { result: 'hit', sunk, ...(allSunk && { winner: attackerSocketId }) };
    } else {
      defender.grid[y][x] = 'miss';
      attacker.shots[y][x] = 'miss';
      this.currentTurnIndex = defenderIdx as 0 | 1;
      return { result: 'miss' };
    }
  }

  // [C2] Validation complète : formes, contiguïté, tailles attendues, pas de chevauchement
  private validateGrid(grid: Grid): boolean {
    const FLEET = [5, 4, 3, 3, 2];
    const visited = Array.from({ length: 10 }, () => Array(10).fill(false));
    const foundSizes: number[] = [];

    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        if (grid[y][x] === 'ship' && !visited[y][x]) {
          const size = this.measureShip(grid, visited, x, y);
          if (size === 0) return false; // forme invalide (diagonale, etc.)
          foundSizes.push(size);
        }
      }
    }
    return JSON.stringify(foundSizes.sort()) === JSON.stringify(FLEET.sort());
  }

  // [C2] Mesure un bateau à partir de (x,y) — retourne 0 si forme invalide
  private measureShip(grid: Grid, visited: boolean[][], x: number, y: number): number {
    // Déterminer l'orientation (horizontal ou vertical)
    const goRight = x + 1 < 10 && grid[y][x + 1] === 'ship';
    const goDown  = y + 1 < 10 && grid[y + 1][x] === 'ship';

    // Diagonale ou forme en L interdite
    if (goRight && goDown) return 0;

    let size = 0;
    if (goRight || (!goRight && !goDown)) {
      // Horizontal
      let cx = x;
      while (cx < 10 && grid[y][cx] === 'ship') {
        if (visited[y][cx]) return 0;
        visited[y][cx] = true;
        cx++; size++;
      }
    } else {
      // Vertical
      let cy = y;
      while (cy < 10 && grid[cy][x] === 'ship') {
        if (visited[cy][x]) return 0;
        visited[cy][x] = true;
        cy++; size++;
      }
    }
    return size;
  }

  private countShips(grid: Grid): number {
    return grid.flat().filter((c) => c === 'ship').length;
  }

  // [M2] Détection réelle des bateaux coulés
  private checkSunk(grid: Grid): boolean {
    // Un bateau est coulé si toutes ses cellules sont passées à 'hit'
    // On vérifie qu'aucune cellule 'ship' ne reste intacte sur la grille
    const remainingShips = grid.flat().filter((c) => c === 'ship').length;
    // Retourne true si un bateau vient d'être entièrement coulé
    // (appelé après avoir changé une cellule ship → hit)
    return remainingShips === 0 || this.hasJustSunkShip(grid);
  }

  private hasJustSunkShip(grid: Grid): boolean {
    // Parcourt la grille pour détecter un groupe de 'hit' sans 'ship' adjacent
    const visited = Array.from({ length: 10 }, () => Array(10).fill(false));
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        if (grid[y][x] === 'hit' && !visited[y][x]) {
          const group = this.floodFill(grid, visited, x, y, 'hit');
          const hasAdjacentShip = group.some(([gx, gy]) =>
            [[0,1],[0,-1],[1,0],[-1,0]].some(([dx, dy]) => {
              const nx = gx + dx, ny = gy + dy;
              return nx >= 0 && nx < 10 && ny >= 0 && ny < 10 && grid[ny][nx] === 'ship';
            })
          );
          if (!hasAdjacentShip) return true; // bateau coulé trouvé
        }
      }
    }
    return false;
  }

  private floodFill(grid: Grid, visited: boolean[][], x: number, y: number, type: Cell): [number, number][] {
    if (x < 0 || x >= 10 || y < 0 || y >= 10 || visited[y][x] || grid[y][x] !== type) return [];
    visited[y][x] = true;
    return [[x, y],
      ...this.floodFill(grid, visited, x+1, y, type),
      ...this.floodFill(grid, visited, x-1, y, type),
      ...this.floodFill(grid, visited, x, y+1, type),
      ...this.floodFill(grid, visited, x, y-1, type),
    ];
  }

  getCurrentPlayerSocketId(): string {
    return this.players[this.currentTurnIndex].socketId;
  }

  getPublicStateFor(socketId: string) {
    const myIdx = this.players.findIndex((p) => p.socketId === socketId);
    const oppIdx = myIdx === 0 ? 1 : 0;
    return {
      myShots: this.players[myIdx].shots,                    // mes tirs sur l'adversaire
      opponentShots: this.players[oppIdx].shots,             // les tirs adverses sur moi
      myGrid: this.players[myIdx].grid,                      // ma grille (avec mes bateaux)
      isMyTurn: this.currentTurnIndex === myIdx,
      status: this.status,
    };
  }
}
```

```typescript
// server/src/socket/bataille-navale/BatailleNavaleRoom.ts
// [Fix-1] État persisté dans Redis — résiste aux redémarrages et au scaling horizontal

import { redis } from '../../db/redis';
import { Grid, ShotResult, validateGrid, processShot } from './GameEngine';

interface BNPlayer {
  userId: string;
  socketId: string;   // volatile — mis à jour à la reconnexion
  username: string;
  grid: Grid;         // grille avec bateaux (privée)
  shots: ShotResult[][];  // tirs reçus par ce joueur
  shipsPlaced: boolean;
}

interface BNRoomState {
  roomId: string;
  players: [BNPlayer, BNPlayer];
  currentTurnIndex: 0 | 1;
  status: 'placement' | 'playing' | 'finished';
}

export class BatailleNavaleRoom {
  private static key(roomId: string) { return `bn:room:${roomId}`; }

  static async create(
    roomId: string,
    p1: { userId: string; socketId: string; username: string },
    p2: { userId: string; socketId: string; username: string }
  ): Promise<BNRoomState> {
    const emptyGrid: Grid = Array.from({ length: 10 }, () => Array(10).fill('empty'));
    const emptyShots: ShotResult[][] = Array.from({ length: 10 }, () => Array(10).fill('unknown'));
    const state: BNRoomState = {
      roomId,
      players: [
        { ...p1, grid: emptyGrid, shots: emptyShots, shipsPlaced: false },
        { ...p2, grid: emptyGrid, shots: emptyShots, shipsPlaced: false },
      ],
      currentTurnIndex: 0,
      status: 'placement',
    };
    await redis.set(this.key(roomId), JSON.stringify(state), 'EX', 7200);
    return state;
  }

  static async load(roomId: string): Promise<BNRoomState | null> {
    const raw = await redis.get(this.key(roomId));
    return raw ? JSON.parse(raw) : null;
  }

  static async save(roomId: string, state: BNRoomState) {
    await redis.set(this.key(roomId), JSON.stringify(state), 'EX', 7200);
  }

  static async placeShips(roomId: string, userId: string, grid: Grid): Promise<boolean> {
    const state = await this.load(roomId);
    if (!state || state.status !== 'placement') return false;
    const playerIdx = state.players.findIndex(p => p.userId === userId);
    if (playerIdx === -1) return false;
    if (!validateGrid(grid)) return false;  // validation C2 (formes + contiguïté)
    state.players[playerIdx].grid = grid;
    state.players[playerIdx].shipsPlaced = true;
    if (state.players.every(p => p.shipsPlaced)) state.status = 'playing';
    await this.save(roomId, state);
    return true;
  }

  static async updateSocket(roomId: string, userId: string, newSocketId: string) {
    const state = await this.load(roomId);
    if (!state) return;
    const p = state.players.find(p => p.userId === userId);
    if (p) { p.socketId = newSocketId; await this.save(roomId, state); }
  }

  static async remove(roomId: string) {
    await redis.del(this.key(roomId));
  }
}

// ── RoomManager : lobby en Redis ──────────────────────────────────────────
// [Fix-1] Lobby également persisté dans Redis : résiste au multi-instances

export class RoomManager {
  // Recherche d'une partie par socketId — scan Redis (acceptable car nb de parties limité)
  async getRoomBySocket(socketId: string): Promise<{ roomId: string; state: BNRoomState } | null> {
    const keys = await redis.keys('bn:room:*');
    for (const key of keys) {
      const raw = await redis.get(key);
      if (!raw) continue;
      const state: BNRoomState = JSON.parse(raw);
      if (state.players.some(p => p.socketId === socketId)) {
        return { roomId: state.roomId, state };
      }
    }
    return null;
  }

  async joinLobby(
    socketId: string, userId: string, username: string
  ): Promise<{ roomId: string } | null> {
    const waitingRaw = await redis.get('bn:lobby');

    if (!waitingRaw) {
      // Persiste le joueur en attente — TTL 5min pour éviter un lobby fantôme
      await redis.set('bn:lobby', JSON.stringify({ socketId, userId, username }), 'EX', 300);
      return null; // En attente
    }

    const waiting = JSON.parse(waitingRaw) as { socketId: string; userId: string; username: string };
    await redis.del('bn:lobby');
    const roomId = `bn_${Date.now()}`;
    await BatailleNavaleRoom.create(roomId, waiting, { socketId, userId, username });
    return { roomId };
  }
}
```

```typescript
// server/src/socket/bataille-navale/events.ts

import { Server, Socket } from 'socket.io';
import { RoomManager } from './RoomManager';

const manager = new RoomManager();

export function registerBatailleNavaleEvents(io: Server) {
  const ns = io.of('/bataille-navale');

  ns.on('connection', (socket: Socket) => {
    const userId = socket.handshake.auth.userId as string;

    // ── Rejoindre le lobby ──────────────────────────────────
    socket.on('join_lobby', () => {
      const result = manager.joinLobby(socket.id, userId);

      if (!result) {
        socket.emit('waiting_for_opponent');
        return;
      }

      const { roomId, game } = result;
      const [p1, p2] = game.players;

      // Les deux joueurs rejoignent la room Socket.io
      ns.sockets.get(p1.socketId)?.join(roomId);
      ns.sockets.get(p2.socketId)?.join(roomId);

      ns.to(roomId).emit('game_start', { roomId });
    });

    // ── Placement des bateaux ───────────────────────────────
    // [H3] Validation Zod obligatoire avant tout traitement — rejet des payloads malformés
    socket.on('place_ships', (payload: unknown) => {
      const result = PlaceShipsSchema.safeParse(payload);
      if (!result.success) {
        socket.emit('validation_error', { event: 'place_ships' });
        trackSocketAbuse(socket.id);
        return;
      }

      const entry = manager.getGameBySocket(socket.id);
      if (!entry) return;

      const { roomId, game } = entry;
      const success = game.placeShips(socket.id, result.data.grid);

      if (!success) {
        socket.emit('placement_error', { message: 'Grille invalide' });
        return;
      }

      socket.emit('placement_confirmed');

      if (game.status === 'playing') {
        const currentSocketId = game.getCurrentPlayerSocketId();
        ns.to(roomId).emit('game_ready');
        ns.sockets.get(currentSocketId)?.emit('your_turn');
      }
    });

    // ── Tir ────────────────────────────────────────────────
    socket.on('fire', ({ x, y }: { x: number; y: number }) => {
      const entry = manager.getGameBySocket(socket.id);
      if (!entry) return;

      const { roomId, game } = entry;
      const fireResult = game.fire(socket.id, x, y);

      if (fireResult.result === 'invalid') {
        socket.emit('not_your_turn');
        return;
      }

      // L'attaquant reçoit le résultat de son tir
      socket.emit('fire_result', { x, y, result: fireResult.result, sunk: fireResult.sunk });

      // Le défenseur voit où il a été touché
      const oppSocket = game.players.find((p) => p.socketId !== socket.id);
      if (oppSocket) {
        ns.sockets.get(oppSocket.socketId)?.emit('opponent_fired', { x, y, result: fireResult.result });
      }

      if (fireResult.winner) {
        ns.to(roomId).emit('game_over', { winner: fireResult.winner });
        manager.removeGame(roomId);
      } else {
        const nextSocketId = game.getCurrentPlayerSocketId();
        ns.sockets.get(nextSocketId)?.emit('your_turn');
      }
    });

    // ── Déconnexion ─────────────────────────────────────────
    socket.on('disconnect', () => {
      const entry = manager.getGameBySocket(socket.id);
      if (entry) {
        ns.to(entry.roomId).emit('opponent_disconnected');
        manager.removeGame(entry.roomId);
      }
    });
  });
}
```

```typescript
// server/src/app.ts

import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import session from 'express-session';
import RedisStore from 'connect-redis';
import { redis } from './db/redis';
import { registerBatailleNavaleEvents } from './socket/bataille-navale/events';
import penduRouter from './routes/pendu';

const app = express();
const httpServer = createServer(app);

// [H4] Utiliser corsOptions (section sécurité 12.6) — validation d'origine stricte, blocage sans origin en prod
const io = new Server(httpServer, {
  cors: corsOptions,
});

// ── Redis Adapter Socket.io ─────────────────────────────────────────────────
// [Fix-2] Sans cet adapter, un broadcast io.to(roomId).emit() ne touche que
// les clients connectés à cette instance Node.js. Avec l'adapter pub/sub Redis,
// le message est relayé automatiquement à toutes les instances du cluster.
// Dépendance : pnpm add @socket.io/redis-adapter
const pubClient = redis.duplicate();
const subClient = redis.duplicate();
await Promise.all([pubClient.connect(), subClient.connect()]);
io.adapter(createAdapter(pubClient, subClient));
// ───────────────────────────────────────────────────────────────────────────

// Sessions Redis (pour le Pendu)
app.use(session({
  store: new RedisStore({ client: redis }),
  secret: process.env.SESSION_SECRET!,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'strict', maxAge: 3600_000 },
}));

app.use(express.json());
app.use('/api/pendu', penduRouter);

// Socket.io namespaces
registerBatailleNavaleEvents(io);

httpServer.listen(3001);
```

---

## 5. Loto — Logique Serveur Multijoueur

### Modes de jeu
| Mode | Joueurs | Description |
|------|---------|-------------|
| **Classique** | 2–8 | Chacun a son carton, le premier à annoncer quine/carton plein valide côté serveur gagne |
| **Speed** | 2–8 | Tirage automatique toutes les 3 secondes, les joueurs cochent manuellement les numéros sur leur carton |
| **Tournoi** | 8–32 | ⚠️ *[F4] Non architecturé — hors scope MVP. Nécessite une gestion de bracket multi-rooms avant implémentation.* |

### Architecture Socket.io — Namespace `/loto`

```
Namespace: /loto
└── Room: "loto_xyz789"  (2–8 joueurs)
    ├── État serveur Redis :
    │   { fullDrawSequence: [42,7,19,...], ← JAMAIS envoyé
    │     drawnSoFar: [42,7],
    │     playerCards: { J1: [[3,_,17,...]], J2: ... }
    │   }
    └── Seuls les numéros tirés un par un sont broadcastés
```

### Principe anti-triche
- La **séquence complète de tirage** est générée au `start_game` et stockée dans Redis
- Le serveur ne révèle qu'**un numéro à la fois** via Socket.io
- Quand un joueur annonce une quine/carton plein, le **serveur valide** en reconstruisant son carton depuis Redis — impossible de tricher

### Flux multijoueur

```
Hôte                  Serveur                  Autres joueurs
  |                      |                           |
  |-- create_room ------->|                           |
  |<-- room_code: XYZ ----|                           |
  |                       |<-- join_room: XYZ --------|
  |-- start_game -------->|                           |
  |              Génère cartons aléatoires            |
  |              Génère séquence complète [42,7,19…]  |
  |              Stocke dans Redis (privé)            |
  |<-- your_card ---------|-- your_card ------------->|
  |   { card: [[3,_,17]] }|  { card: [[8,_,22]] }     |
  |                       |                           |
  |-- draw_next --------->|  (seul l'hôte peut tirer) |
  |              Dépile le prochain numéro (42)       |
  |<-- number_drawn: 42 --|-- number_drawn: 42 ------>|
  |                       |                           |
  |-- announce_quine ---->|  (J1 pense avoir une ligne)|
  |              Serveur reconstruit le carton J1     |
  |              Vérifie qu'une ligne est complète    |
  |<-- quine_valid: J1 ---|-- quine_valid: J1 -------->|
  |                       |                           |
```

### LotoRoom (état Redis)

```typescript
// server/src/socket/loto/LotoRoom.ts

interface PlayerCard {
  grid: (number | null)[][];  // null = case vide
  // Pas de `checked` côté serveur : le cochage est géré localement par le client.
  // La validation d'annonce (quine/carton plein) est faite côté serveur en comparant
  // le grid du joueur avec les numéros tirés (drawnSequence[:drawnIndex]).
}

interface LotoRoomState {
  roomId: string;
  hostUserId: string;    // [H1] stable — identifiant permanent issu du JWT
  hostSocketId: string;  // [H1] volatile — mis à jour à chaque reconnexion
  drawSequence: number[];  // ← JAMAIS envoyé — séquence complète tirée au sort
  drawnIndex: number;      // pointeur sur le numéro en cours
  playerCards: Record<string, PlayerCard>;
  announcements: { socketId: string; type: 'quine' | 'double_quine' | 'carton_plein' }[];
  status: 'waiting' | 'playing' | 'finished';
}

export class LotoRoom {
  static async create(roomId: string, hostUserId: string, hostSocketId: string) {
    const drawSequence = shuffle(range(1, 90)); // tirage complet, privé
    const state: LotoRoomState = {
      roomId,
      hostUserId,    // [H1] identifiant stable
      hostSocketId,  // [H1] socket courant
      drawSequence,  // stocké Redis, jamais broadcasté
      drawnIndex: 0,
      playerCards: {},
      announcements: [],
      status: 'waiting',
    };
    await redis.set(`loto:room:${roomId}`, JSON.stringify(state), 'EX', 7200);
    return state;
  }

  // [H1] Mise à jour du socketId hôte après reconnexion
  static async updateHostSocket(roomId: string, userId: string, newSocketId: string): Promise<boolean> {
    const state = await LotoRoom.load(roomId);
    if (!state || state.hostUserId !== userId) return false;
    state.hostSocketId = newSocketId;
    await redis.set(`loto:room:${roomId}`, JSON.stringify(state), 'EX', 7200);
    return true;
  }

  static async drawNext(roomId: string, userId: string) {
    // [C1] Verrou Redis — empêche deux tirages simultanés (double tap, lag réseau)
    const lockKey = `lock:loto:${roomId}`;
    const acquired = await redis.set(lockKey, '1', 'NX', 'EX', 5);
    if (!acquired) throw new Error('Tirage déjà en cours');

    try {
      const state = await LotoRoom.load(roomId);
      // [H1] Vérification par userId stable, pas par socketId
      if (!state || state.hostUserId !== userId) throw new Error('Non autorisé');
      if (state.drawnIndex >= state.drawSequence.length) throw new Error('Tirage terminé');

      const number = state.drawSequence[state.drawnIndex++];

      // Le cochage est manuel côté client — le serveur se contente de broadcaster le numéro.
      // La validation des annonces (quine/carton plein) compare le grid du joueur aux
      // numéros tirés (drawSequence[:drawnIndex]) sans dépendre d'un champ `checked`.

      await redis.set(`loto:room:${roomId}`, JSON.stringify(state), 'EX', 7200);
      return { number, drawn: state.drawnIndex };
    } finally {
      await redis.del(lockKey); // [C1] Libérer le verrou dans tous les cas
    }
  }

  // Validation serveur d'une annonce (quine, carton plein)
  static async validateAnnouncement(
    roomId: string,
    socketId: string,
    type: 'quine' | 'carton_plein'
  ): Promise<{ valid: boolean }> {
    const state = await LotoRoom.load(roomId);
    if (!state) return { valid: false };

    const card = state.playerCards[socketId];
    const drawnSet = new Set(state.drawSequence.slice(0, state.drawnIndex));

    if (type === 'quine') {
      const valid = card.grid.some(row =>
        row.filter(Boolean).every(n => drawnSet.has(n!))
      );
      if (valid) state.announcements.push({ socketId, type });
      await redis.set(`loto:room:${roomId}`, JSON.stringify(state), 'EX', 7200);
      return { valid };
    }

    if (type === 'carton_plein') {
      const valid = card.grid.flat().filter(Boolean).every(n => drawnSet.has(n!));
      if (valid) { state.status = 'finished'; state.announcements.push({ socketId, type }); }
      await redis.set(`loto:room:${roomId}`, JSON.stringify(state), 'EX', 7200);
      return { valid };
    }

    return { valid: false };
  }

  static async load(roomId: string): Promise<LotoRoomState | null> {
    const raw = await redis.get(`loto:room:${roomId}`);
    return raw ? JSON.parse(raw) : null;
  }
}
```

### Events Socket.io — `/loto`

```typescript
// server/src/socket/loto/events.ts

import { Server, Socket, Namespace } from 'socket.io';
import { LotoRoom } from './LotoRoom';

// [Fix-3] Game Loop Speed : map process-local des intervalles actifs
// La Map est locale à l'instance Node.js — c'est correct : chaque instance
// qui héberge la room gère son propre interval. Avec le Redis Adapter (Fix-2),
// un seul emit suffit pour toucher tous les clients, quelle que soit l'instance.
const speedLoops = new Map<string, NodeJS.Timeout>();

// Lance la boucle automatique de 3s côté serveur (mode Speed uniquement)
function startSpeedLoop(roomId: string, ns: Namespace) {
  if (speedLoops.has(roomId)) return; // évite les doublons
  const interval = setInterval(async () => {
    try {
      const state = await LotoRoom.load(roomId);
      if (!state || state.status !== 'playing' || state.drawnIndex >= state.drawSequence.length) {
        stopSpeedLoop(roomId); // partie terminée ou épuisée
        return;
      }
      // drawNext avec verrou Redis (C1) — userId fictif 'server' pour le mode auto
      const result = await LotoRoom.drawNextByServer(roomId);
      if (result) {
        ns.to(roomId).emit('number_drawn', { number: result.number, drawn: result.drawn });
      }
    } catch {
      // Verrou déjà acquis (très rare) — on saute ce tick, le prochain arrivera dans 3s
    }
  }, 3000);
  speedLoops.set(roomId, interval);
}

function stopSpeedLoop(roomId: string) {
  const interval = speedLoops.get(roomId);
  if (interval) { clearInterval(interval); speedLoops.delete(roomId); }
}

export function registerLotoEvents(io: Server) {
  const ns = io.of('/loto');

  ns.on('connection', (socket: Socket) => {
    const userId = socket.handshake.auth.userId as string;

    socket.on('create_room', async ({ mode }: { mode: 'classique' | 'speed' }) => {
      const roomId = `loto_${Date.now()}`;
      await socket.join(roomId);
      await LotoRoom.create(roomId, userId, socket.id, mode);
      socket.emit('room_created', { roomId });
    });

    socket.on('join_room', async ({ roomId }: { roomId: string }) => {
      const state = await LotoRoom.load(roomId);
      if (!state || state.status !== 'waiting') return socket.emit('join_error');
      await socket.join(roomId);
      await LotoRoom.addPlayer(roomId, userId, socket.id);
      ns.to(roomId).emit('player_joined', { userId });
    });

    socket.on('start_game', async ({ roomId }: { roomId: string }) => {
      const state = await LotoRoom.load(roomId);
      if (!state || state.hostUserId !== userId) return;
      const started = await LotoRoom.startGame(roomId);
      if (!started) return;

      // Distribue les cartons individuellement (sans révéler les cartons des autres)
      const freshState = await LotoRoom.load(roomId);
      if (!freshState) return;
      for (const [pid, card] of Object.entries(freshState.playerCards)) {
        const playerSocket = ns.sockets.get(pid);
        playerSocket?.emit('your_card', { card: card.grid });
      }

      // [Fix-3] Mode Speed → boucle serveur automatique, pas d'event draw_next client
      if (freshState.mode === 'speed') {
        startSpeedLoop(roomId, ns);
      } else {
        ns.to(roomId).emit('game_ready', { hostUserId: userId });
      }
    });

    // draw_next : uniquement pour le mode Classique (hôte tire manuellement)
    // En mode Speed, cet event est ignoré — c'est la boucle serveur qui tire
    socket.on('draw_next', async ({ roomId }: { roomId: string }) => {
      const state = await LotoRoom.load(roomId);
      if (!state || state.mode === 'speed') return; // [Fix-3] ignoré en Speed
      const result = await LotoRoom.drawNext(roomId, userId);
      ns.to(roomId).emit('number_drawn', { number: result.number, drawn: result.drawn });
    });

    socket.on('announce_quine', async ({ roomId }: { roomId: string }) => {
      const result = await LotoRoom.validateAnnouncement(roomId, socket.id, 'quine');
      if (result.valid) ns.to(roomId).emit('quine_valid', { userId });
      else socket.emit('announcement_rejected');
    });

    socket.on('disconnect', () => {
      // Si l'hôte se déconnecte en mode Speed, la boucle continue côté serveur —
      // les autres joueurs ne sont pas impactés.
    });
  });
}
```

> **Note [Fix-3] — `drawNextByServer`** : méthode à ajouter sur `LotoRoom`, identique à `drawNext` mais sans vérification `hostUserId` (appelée uniquement par la boucle serveur) :
> ```typescript
> static async drawNextByServer(roomId: string) {
>   const lockKey = `lock:loto:${roomId}`;
>   const acquired = await redis.set(lockKey, '1', 'NX', 'EX', 5);
>   if (!acquired) return null; // tick sauté, pas d'exception
>   try {
>     const state = await LotoRoom.load(roomId);
>     if (!state || state.drawnIndex >= state.drawSequence.length) return null;
>     const number = state.drawSequence[state.drawnIndex++];
>     // Pas de boucle de cochage automatique — le client gère son propre état de marquage.
>     await redis.set(`loto:room:${roomId}`, JSON.stringify(state), 'EX', 7200);
>     return { number, drawn: state.drawnIndex };
>   } finally {
>     await redis.del(lockKey);
>   }
> }
> ```

---

## 6. Modèle de Données (Prisma)

```prisma
model User {
  id          String       @id @default(cuid())
  email       String       @unique
  username    String
  scores      Score[]
  roomsHosted GameRoom[]   @relation("host")
  roomPlayers RoomPlayer[]
  createdAt   DateTime     @default(now())
}

// Représente une partie multijoueur (Pendu, Loto ou Bataille Navale)
model GameRoom {
  id          String       @id @default(cuid())
  code        String       @unique  // code d'invitation ex: "ABC123"
  game        GameType
  // [F1] mode typé via enum — élimine les valeurs libres et les bugs silencieux
  mode        GameMode
  status      RoomStatus   @default(WAITING)
  hostId      String
  host        User         @relation("host", fields: [hostId], references: [id])
  players     RoomPlayer[]
  scores      Score[]
  createdAt   DateTime     @default(now())
  finishedAt  DateTime?

  // [F1] Index sur status pour les requêtes "parties en cours"
  @@index([status])
}

model RoomPlayer {
  id       String   @id @default(cuid())
  roomId   String
  userId   String
  result   Result?
  // [F2] metadata : données spécifiques au jeu (mot trouvé, grille finale, numéros cochés…)
  //      Score stocke les points/classement ; RoomPlayer stocke la participation et les données brutes
  metadata Json?
  room     GameRoom @relation(fields: [roomId], references: [id])
  user     User     @relation(fields: [userId], references: [id])

  // [F1] Unicité : un joueur ne peut rejoindre la même partie qu'une fois
  @@unique([roomId, userId])
}

model Score {
  id        String   @id @default(cuid())
  userId    String
  roomId    String?
  game      GameType
  result    Result
  points    Int
  playedAt  DateTime @default(now())
  user      User     @relation(fields: [userId], references: [id])
  room      GameRoom? @relation(fields: [roomId], references: [id])

  // [F1] Index pour les classements et l'historique par joueur
  @@index([userId, playedAt])
}

enum GameType   { PENDU LOTO BATAILLE_NAVALE }
// [F1] GameMode enum — remplace le champ String libre de GameRoom.mode
enum GameMode   { COOP COMPETITIVE TURN_BY_TURN CLASSIQUE SPEED }
enum Result     { WIN LOSE DRAW }
enum RoomStatus { WAITING PLAYING FINISHED }
```

---

## 7. Décisions Architecturales Clés

| Décision | Choix | Alternative écartée | Raison |
|----------|-------|---------------------|--------|
| Anti-triche Pendu | État Redis serveur par room | JWT côté client | Le mot ne quitte jamais le serveur |
| Anti-triche Loto | Validation serveur des annonces (grid vs drawnSequence) | Client déclare lui-même | Le cochage est client-only ; le serveur valide l'annonce en recalculant depuis le grid et la séquence tirée — impossible de tricher même en cochant des cases non tirées |
| Temps réel (tous les jeux) | Socket.io namespaces dédiés | REST polling | Latence inacceptable pour le multijoueur |
| Rooms multijoueur | État 100% Redis (tous les jeux) | Map en mémoire | Résiste aux redémarrages et au scaling horizontal |
| Socket.io multi-instances | Redis Adapter pub/sub | Adapter mémoire | Broadcasts reçus par tous les clients, quelle que soit l'instance |
| Délai spectateurs | Timestamp `emittedAt` côté client | `setTimeout` serveur | Zéro closure suspendue côté serveur, délai fidèle à toute échelle |
| Game Loop Speed Loto | `setInterval` serveur (3s) | Event `draw_next` client | Immunisé aux throttles iOS/Android et aux déconnexions de l'hôte |
| Code d'invitation | Code alphanumérique 6 chars | UUID long | Plus simple à partager verbalement/mobile |
| Monorepo | pnpm workspaces | Repos séparés | Partage de types Zod front/back |
| State client | Zustand | Redux Toolkit | Moins de boilerplate pour 3 jeux |
| Validation | Zod (partagé) | Joi / Yup | Inférence TypeScript native |

---

## 8. Plan de Développement Suggéré

```
Phase 1 — Socle (1 semaine)
  ✓ Monorepo pnpm + TypeScript + ESLint/Prettier
  ✓ Docker Compose (Postgres + Redis)
  ✓ Auth JWT (register/login)
  ✓ Package shared (types + schémas Zod)

Phase 2 — Lobby partagé (3 jours)
  ✓ RoomManager générique (créer / rejoindre via code)
  ✓ Écran d'attente "salle d'attente" commun à tous les jeux
  ✓ Gestion déconnexion / reconnexion

Phase 3 — Pendu multijoueur (1,5 semaine)
  ✓ PenduRoom (modes coop, compétitif, tour par tour)
  ✓ Events Socket.io /pendu
  ✓ Composant React + hook usePendu (multi-modes)

Phase 4 — Loto multijoueur (1 semaine)
  ✓ LotoRoom + validation serveur des annonces
  ✓ Events Socket.io /loto
  ✓ Composant carton interactif + annonces temps réel

Phase 5 — Bataille Navale multijoueur (2 semaines)
  ✓ GameEngine + BatailleNavaleRoom
  ✓ Events Socket.io /bataille-navale
  ✓ Composant grille + placement tap-to-place (mobile)
  ✓ Matchmaking automatique ou code d'invitation

Phase 6 — Finition (1 semaine)
  ✓ Scores, classements et historique (Prisma)
  ✓ Responsive design + PWA
  ✓ Tests unitaires et E2E
  ✓ Déploiement

---

## 9. Propositions UX par Jeu

---

### 9.1 Pendu

#### Vision générale
Interface épurée, centrée sur le dessin du pendu et le clavier virtuel. Ambiance légèrement sombre et tendue. En multijoueur, une colonne latérale montre les adversaires en temps réel.

#### Lobby — Choix du mode

```
┌─────────────────────────────────────┐
│  PENDU — Nouvelle partie            │
│                                     │
│  Mode de jeu :                      │
│  ◉ Tour par tour   (2–6 joueurs)    │
│  ○ Coopératif      (2–6 joueurs)    │
│  ○ Compétitif      (2–6 joueurs)    │
│                                     │
│  Difficulté : [Facile▼]             │
│                                     │
│  [ Créer une room ]                 │
│  ─── ou ───                         │
│  Code d'invitation : [______] [→]   │
└─────────────────────────────────────┘
```

#### Salle d'attente (commune à tous les jeux)

```
┌─────────────────────────────────────┐
│  Room : ABC123          [Copier]    │
│  Partagez ce code à vos amis !      │
├─────────────────────────────────────┤
│  Joueurs (3/6) :                    │
│  ● Alice (vous)  — Hôte             │
│  ● Bob                              │
│  ● Carla                            │
│  ○ En attente…                      │
│  ○ En attente…                      │
│  ○ En attente…                      │
├─────────────────────────────────────┤
│  [ Lancer la partie ] (hôte seul)   │
└─────────────────────────────────────┘
```

#### Wireframe en jeu (tour par tour, 3 joueurs)

```
┌─────────────────────────────────────────────────────┐
│  PENDU · Tour par tour          🏆 Score: 320        │
├──────────────────┬──────────────────────────────────┤
│                  │   _ _ _ _ _ _ _                   │
│    ╔══╗          │                                   │
│    ║  O          │   Erreurs : ● ● ○ ○ ○ ○  (2/6)   │
│    ║ /|\         │                                   │
│    ║ / \         │   Lettres jouées : A  E  T        │
│    ╚══════       │                                   │
│                  │   Joueurs :                       │
│                  │   ▶ Alice (vous)  — VOTRE TOUR    │
│                  │     Bob           — attend        │
│                  │     Carla         — attend        │
├──────────────────┴──────────────────────────────────┤
│  A  B  C  D  E  F  G  H  I  J  K  L  M             │
│  N  O  P  Q  R  S  T  U  V  W  X  Y  Z             │
└─────────────────────────────────────────────────────┘
```

En mode **compétitif**, chaque joueur a son propre compteur d'erreurs :
```
│   Alice ●●○○○○  Bob ●○○○○○  Carla ●●●○○○            │
```

En mode **coopératif**, le pendu est unique et partagé — une erreur de n'importe qui fait avancer le dessin.

#### Détail des composants

**Dessin du pendu**
- SVG animé : chaque partie du corps apparaît avec une animation `stroke-dashoffset` (tracé progressif)
- 7 états : potence vide → tête → corps → bras gauche → bras droit → jambe gauche → jambe droite
- Couleur qui vire au rouge sur la dernière erreur
- En compétitif : un mini-pendu par joueur dans la colonne latérale

**Masque du mot**
- Espaces réguliers entre chaque lettre, police monospace
- Animation `bounce` sur les lettres trouvées + badge "proposé par Bob" en tooltip
- Les lettres s'affichent avec une animation `flip` card au moment de la révélation

**Clavier virtuel**
- Disposition AZERTY (configurable QWERTY)
- 3 états visuels par touche : disponible / trouvée (vert, + avatar du joueur qui l'a trouvée) / manquée (rouge barré)
- Grisé entièrement quand ce n'est pas votre tour (mode tour par tour)
- Utilisable au clavier physique (événement `keydown`)

**Indicateur de tour**
- Bandeau coloré "VOTRE TOUR" / "Tour de Bob…" avec avatar
- Compte à rebours de 20 secondes par tour (barre de progression)
- Si le temps expire : la lettre est passée, tour suivant

**Écran de fin multijoueur**
- Victoire : confettis + podium des joueurs (moins d'erreurs = mieux classé)
- Défaite collective : le mot se révèle + statistiques (qui a trouvé quoi)
- Bouton "Rejouer avec les mêmes" → recrée la room

#### États de l'interface

| État | Ce que voit l'utilisateur |
|------|--------------------------|
| `lobby` | Salle d'attente, liste des joueurs, code room |
| `loading` | Skeleton du clavier + spinner sur le dessin |
| `your_turn` | Clavier actif, bandeau vert "VOTRE TOUR" |
| `waiting_turn` | Clavier grisé, bandeau "Tour de Bob…" |
| `won` | Confettis + podium + bouton Rejouer |
| `lost` | Pendu complet + révélation du mot + stats |
| `opponent_disconnected` | Toast "Bob s'est déconnecté" (partie continue si ≥ 2 joueurs) |

#### Accessibilité
- `aria-label` sur chaque touche : `"Lettre B, disponible"` / `"Lettre A, trouvée par Bob"`
- `aria-live="polite"` sur le masque du mot et le bandeau de tour
- Contraste minimum AA sur tous les états de couleur

---

#### Mode Spectateur — Pendu

##### Principe et contraintes

Le mode spectateur permet d'observer une partie en cours sans y participer. Il repose sur **trois règles non négociables** :

| Règle | Raison |
|-------|--------|
| Le spectateur reçoit le **masque**, jamais le mot | Anti-triche : il ne peut pas souffler la réponse |
| Le flux spectateur est retardé de **3 secondes** | Empêche la coordination en temps réel avec un joueur |
| Le spectateur ne peut émettre **aucun événement de jeu** | Son socket est en lecture seule côté serveur |

##### Comment rejoindre en spectateur

```
┌──────────────────────────────────────┐
│  Rejoindre la room ABC123            │
│                                      │
│  Partie en cours (4 joueurs)         │
│                                      │
│  ◉ Rejoindre comme spectateur        │
│  ○ Rejoindre comme joueur            │
│    (disponible à la prochaine manche)│
│                                      │
│  [ Entrer ]                          │
└──────────────────────────────────────┘
```

- Si une partie est **déjà en cours**, le rôle "joueur" est grisé — on ne peut entrer qu'en spectateur
- Un spectateur peut basculer en "joueur inscrit pour la prochaine manche" via un bouton dans l'interface
- Les joueurs voient un compteur `👁 2 spectateurs` discret dans leur interface

##### Wireframe — Interface Spectateur (desktop)

```
┌──────────────────────────────────────────────────────────────┐
│  PENDU · Spectateur              👁 Vous regardez  [Quitter] │
├───────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  MOT                                                    │ │
│  │                                                         │ │
│  │      _ A _ A _ _ _                                      │ │
│  │      (7 lettres)                                        │ │
│  │                                                         │ │
│  │  Lettres jouées : A · E · T · R · O                     │ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                               │
│  ┌──────────────────────┐  ┌──────────────────────────────┐  │
│  │  PENDU               │  │  SCORES                      │  │
│  │                      │  │                              │  │
│  │      ╔══╗            │  │  ▶ Alice   0 err   300 pts   │  │
│  │      ║  O            │  │    Bob     2 err   180 pts   │  │
│  │      ║ /|\           │  │    Carla   1 err   240 pts   │  │
│  │      ║ / \           │  │                              │  │
│  │      ╚══════         │  │  Tour : Alice  ⏱ 00:12       │  │
│  │                      │  │                              │  │
│  │   Erreurs : 3 / 6    │  │  Manche 2 / 5                │  │
│  └──────────────────────┘  └──────────────────────────────┘  │
│                                                               │
│  [ M'inscrire pour la prochaine manche ]                      │
└──────────────────────────────────────────────────────────────┘
```

##### Wireframe — Mobile (spectateur)

Sur mobile, les blocs sont empilés verticalement avec navigation par deux onglets :

```
┌───────────────────────────────────┐
│  PENDU · Spectateur       👁  ×   │
├───────────────────────────────────┤
│       [ Jeu ]   [ Scores ]        │  ← onglets
├───────────────────────────────────┤
│                                   │
│  _ A _ A _ _ _     (7 lettres)    │
│                                   │
│      ╔══╗                         │
│      ║  O                         │
│      ║ /|\     Erreurs : 3/6      │
│      ║ / \                        │
│      ╚══════                      │
│                                   │
│  Tour : Alice   ⏱ 00:12           │
│  Lettres jouées : A E T R O       │
│                                   │
├───────────────────────────────────┤
│  [ M'inscrire — prochaine manche ]│
└───────────────────────────────────┘
```

Onglet **Scores** :
```
┌───────────────────────────────────┐
│  PENDU · Spectateur       👁  ×   │
├───────────────────────────────────┤
│       [ Jeu ]   [ Scores ]        │
├───────────────────────────────────┤
│  Manche 2 / 5                     │
│                                   │
│  🥇 Alice   0 err   300 pts       │
│  🥈 Carla   1 err   240 pts       │
│  🥉 Bob     2 err   180 pts       │
│                                   │
│  Scores cumulés (toutes manches): │
│  Alice  580 pts ████████░░        │
│  Carla  490 pts ███████░░░        │
│  Bob    320 pts ████░░░░░░        │
└───────────────────────────────────┘
```

##### Architecture Socket.io — Rôles dans la room

```typescript
// server/src/socket/pendu/PenduRoom.ts

type PlayerRole = 'player' | 'spectator' | 'player_next_round';

interface RoomMember {
  socketId: string;
  username: string;
  role: PlayerRole;
}

// À la connexion d'un spectateur
socket.on('join_room', async ({ roomId, role }) => {
  if (role === 'spectator') {
    socket.join(`${roomId}:spectators`);
    socket.join(roomId);

    // [Fix-4] Pas de setTimeout serveur — on envoie l'état immédiatement avec un timestamp.
    // Le client calcule lui-même le délai restant : Math.max(0, emittedAt + 3000 - Date.now())
    // Zéro closure suspendue côté serveur, quel que soit le nombre de spectateurs.
    const state = await PenduRoom.getPublicState(roomId);
    socket.emit('game_state', { ...state, emittedAt: Date.now(), spectatorDelay: 3000 });
  }
});

// Broadcast d'un tirage de lettre
// [Fix-4] Le serveur émet immédiatement vers tout le monde avec un champ `emittedAt`.
// Les clients spectateurs lisent ce timestamp et affichent l'event après le délai restant :
//   const delay = Math.max(0, payload.emittedAt + SPECTATOR_DELAY - Date.now());
//   setTimeout(() => applyGuessResult(payload), delay);
// Résultat : 0 setTimeout côté serveur, délai fidèle géré côté client.
async function broadcastGuess(roomId: string, payload: GuessResult) {
  const enriched = { ...payload, emittedAt: Date.now() };
  // Joueurs : affichage immédiat (le client ignore emittedAt s'il est joueur)
  io.of('/pendu').to(roomId).except(`${roomId}:spectators`).emit('guess_result', enriched);
  // Spectateurs : même payload, délai appliqué côté client
  io.of('/pendu').to(`${roomId}:spectators`).emit('guess_result', enriched);
}

// Les spectateurs ne peuvent pas émettre d'événements de jeu
socket.on('guess', () => {
  if (member.role === 'spectator') return; // ignoré silencieusement
});
```

##### Ce que le spectateur voit vs. ne voit pas

| Élément | Spectateur | Joueur |
|---------|-----------|--------|
| Masque du mot `_ A _ A _ _` | ✅ (avec 3s de délai) | ✅ (temps réel) |
| Le mot complet | ❌ jamais | ❌ (révélé seulement en fin de partie) |
| Nombre d'erreurs | ✅ | ✅ |
| Dessin du pendu | ✅ | ✅ |
| Lettres déjà jouées | ✅ | ✅ |
| Scores et classement | ✅ | ✅ (dans la colonne latérale) |
| Qui joue en ce moment | ✅ | ✅ |
| Clavier interactif | ❌ | ✅ |
| Compteur de spectateurs | ✅ | ✅ (discret) |

##### Fin de manche — Transition spectateur → joueur

```
┌──────────────────────────────────────┐
│  Manche terminée !  Mot : CHATEAU    │
│                                      │
│  🥇 Alice   300 pts                  │
│  🥈 Carla   240 pts                  │
│  🥉 Bob     180 pts                  │
│                                      │
│  Prochaine manche dans : 10s         │
│                                      │
│  Vous étiez spectateur.              │
│  [ Rejoindre comme joueur ]          │
│  [ Rester spectateur ]               │
└──────────────────────────────────────┘
```

Entre deux manches, la fenêtre de transition (10s) est le seul moment où un spectateur peut basculer en joueur — le serveur valide que la room n'est pas pleine avant d'accepter.

---

### 9.2 Loto

#### Vision générale
Ambiance festive, colorée, proche du loto papier traditionnel. L'interface est divisée en **deux zones indépendantes** : le **Panneau de Tirage** (spectaculaire, masquable) et le **Carton** (focus principal du joueur). En multijoueur, le tirage est partagé et les annonces validées côté serveur.

#### Lobby — Choix du mode

```
┌──────────────────────────────────────┐
│  LOTO — Nouvelle partie              │
│                                      │
│  Mode de jeu :                       │
│  ◉ Classique    (2–8 joueurs)        │
│  ○ Speed        (tirage auto / 3s)   │
│                                      │
│  [ Créer une room ]                  │
│  ─── ou ───                          │
│  Code d'invitation : [______]  [→]   │
└──────────────────────────────────────┘
```

---

#### Panneau de Tirage — Interface dédiée

Le panneau de tirage est une **zone visuelle indépendante** du carton. Il peut être **affiché ou masqué** par chaque joueur selon sa préférence — l'état est local, pas synchronisé avec les autres.

##### Wireframe — Panneau visible (desktop)

```
┌──────────────────────────────────────────────────────────────┐
│  LOTO · Classique   Room: XYZ789   Tirage 12/90   [▼ Masquer]│
├──────────────────────────────────────────────────────────────┤
│                                                              │
│   ┌──────────────────────────────────────────────────────┐  │
│   │  PANNEAU DE TIRAGE                                   │  │
│   │                                                      │  │
│   │        ╭──────────────────────────────╮             │  │
│   │        │   ○  ○  ○  ○  ●  ○  ○  ○  ○ │  ← machine  │  │
│   │        │   ○  ○  ●  ○  ○  ○  ●  ○  ○ │    à boules │  │
│   │        │   ○  ○  ○  ○  ○  ○  ○  ●  ○ │    animée   │  │
│   │        ╰──────────────────────────────╯             │  │
│   │                                                      │  │
│   │              ╔══════════╗                            │  │
│   │              ║    42    ║  ← numéro tiré             │  │
│   │              ╚══════════╝    (grand, animé)          │  │
│   │           "Quarante-deux"  ← lecture vocale optionnelle│ │
│   │                                                      │  │
│   │  Tableau des 90 numéros :                            │  │
│   │   1  2  3  4  5  6  7  8  9                          │  │
│   │  10 11 12 13 14 15 16 17 18 19                       │  │
│   │  20 21 22 23 24 25 26 27 28 29                       │  │
│   │  30 31 32 33 34 35 36 37 38 39                       │  │
│   │  40 41 [42]43 44 45 46 47 48 49  ← [42] = tiré      │  │
│   │  50 51 52 53 54 55 56 57 58 59                       │  │
│   │  60 61 62 63 64 65 66 67 68 69                       │  │
│   │  70 71 72 73 74 75 76 77 78 79                       │  │
│   │  80 81 82 83 84 85 86 87 88 89 90                    │  │
│   │                                                      │  │
│   │  Joueurs : Alice ░░  Bob ▓▓  Carla ▓▓▓               │  │
│   │                                                      │  │
│   │  [ 🔊 Son ]  [ 🎙 Vocal ]    [ Tirer → ] (hôte)     │  │
│   └──────────────────────────────────────────────────────┘  │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│  Mon carton                        [ Annoncer QUINE ! ]      │
│  ┌────┬────┬────┬────┬────┬────┬────┬────┬────┐             │
│  │  3 │    │ 17 │    │ 34 │    │ 52 │    │ 78 │             │
│  │    │ 11 │    │ 28 │    │✓43 │    │ 67 │    │             │
│  │  5 │    │ 19 │    │✓36 │    │ 55 │    │ 80 │             │
│  └────┴────┴────┴────┴────┴────┴────┴────┴────┘             │
└──────────────────────────────────────────────────────────────┘
```

##### Wireframe — Panneau masqué

```
┌──────────────────────────────────────────────────────────────┐
│  LOTO · Classique   Room: XYZ789   Tirage 12/90   [▲ Tirage] │
├──────────────────────────────────────────────────────────────┤
│  ╔══╗  Dernier tiré : 42        Bob ▓▓  Carla ▓▓▓            │
│  ╚══╝  (badge compact permanent)                             │
├──────────────────────────────────────────────────────────────┤
│  Mon carton                        [ Annoncer QUINE ! ]      │
│  ┌────┬────┬────┬────┬────┬────┬────┬────┬────┐             │
│  │  3 │    │ 17 │    │ 34 │    │ 52 │    │ 78 │             │
│  │    │ 11 │    │ 28 │    │✓43 │    │ 67 │    │             │
│  │  5 │    │ 19 │    │✓36 │    │ 55 │    │ 80 │             │
│  └────┴────┴────┴────┴────┴────┴────┴────┴────┘             │
│                                                              │
│  ← Le carton prend toute la hauteur disponible               │
└──────────────────────────────────────────────────────────────┘
```

Quand le panneau est masqué, à chaque nouveau tirage :
- Un **toast animé** apparaît 3 secondes en haut de l'écran : `"Tiré : 42"`
- Si ce numéro est sur le carton, le toast est coloré (couleur d'accent) + vibration haptique
- Le badge "Dernier tiré" en header se met à jour en permanence

##### Wireframe — Mobile (bottom sheet)

Sur mobile, le panneau n'est pas masqué avec un toggle — il fonctionne comme un **bottom sheet** draggable :

```
┌─────────────────────────────────┐
│  LOTO   12/90   [42]  Bob▓ Car▓▓│  ← header compact permanent
├─────────────────────────────────┤
│  Mon carton                     │
│  ┌──┬──┬──┬──┬──┬──┬──┬──┬──┐  │
│  │3 │  │17│  │34│  │52│  │78│  │
│  │  │11│  │28│  │✓43│  │67│  │  │
│  │5 │  │19│  │✓36│  │55│  │80│  │
│  └──┴──┴──┴──┴──┴──┴──┴──┴──┘  │
│                                 │
│  [ Annoncer QUINE ! ]           │
│                                 │
│  ════════════════  ← poignée    │
│  ↑ Glisser pour voir le tirage  │
└─────────────────────────────────┘

   — après swipe vers le haut —

┌─────────────────────────────────┐
│  PANNEAU DE TIRAGE              │
│                                 │
│  ╔══════╗                       │
│  ║  42  ║   "Quarante-deux"     │
│  ╚══════╝                       │
│                                 │
│   1  2  3  4  5  6  7  8  9    │
│  10 11 12 … 19                  │
│  …                              │
│  40 41[42]43…49                 │
│  …                              │
│                                 │
│  [ Tirer → ]  (hôte)            │
│  ════════════════  ← poignée    │
│  ↓ Glisser pour voir le carton  │
└─────────────────────────────────┘
```

#### Détail des composants du Panneau de Tirage

**Machine à boules animée**
- SVG animé : N boules rebondissent dans une urne, une "sort" au tirage
- Les boules déjà tirées disparaissent progressivement de l'urne
- Couleur de la boule selon la dizaine (gamme de 9 couleurs)
- Animation réductible : option "animation simplifiée" pour les joueurs qui préfèrent la vitesse

**Grand numéro central**
- Police XXL, animation `scale` + `bounce` à l'apparition
- Couleur coordonnée avec la dizaine
- Lecture vocale optionnelle via `SpeechSynthesis API` : `"Quarante-deux"` — activable dans les paramètres

**Tableau des 90 numéros**
- Grille fixe 10 colonnes (1 colonne par dizaine, 9 lignes)
- Numéros tirés : fond coloré + opacité réduite (pour ne pas surcharger visuellement)
- Survol d'un numéro tiré : tooltip avec l'ordre de tirage (`"Tiré en 5e position"`)
- Numéros restants bien lisibles en blanc/clair

**Contrôles du panneau**
| Contrôle | Comportement |
|----------|-------------|
| `[▼ Masquer]` / `[▲ Tirage]` | Toggle desktop, état persisté dans `localStorage` |
| Bottom sheet (mobile) | Swipe up/down, snap aux deux positions |
| `[🔊 Son]` | Active/désactive les sons de tirage |
| `[🎙 Vocal]` | Active/désactive la lecture vocale des numéros |
| `[Tirer →]` | Réservé à l'hôte, désactivé pendant l'animation |

**Badge compact (panneau masqué)**
- Toujours visible dans le header : dernier numéro tiré + compteur `12/90`
- Cliquer dessus rouvre le panneau

#### Détail des composants du Carton

**Carton de loto**
- Grille 9×3 au format classique (colonnes par dizaines : 1-9, 10-19, …, 80-90)
- Chaque case avec un numéro a un fond blanc ; les cases vides ont un fond grisé
- Au tirage d'un numéro présent sur le carton : animation `pop` + bordure pulsante colorée (indication visuelle que le joueur *peut* cocher ce numéro)
- **Cochage manuel** : le joueur tape/clique sur un numéro pour le cocher — l'état de cochage est local (Zustand), jamais envoyé au serveur
- Numéros cochables (tirés et présents sur le carton) : surlignés en bleu clair, cliquables
- Numéros cochés par le joueur : fond bleu roi + icône ✓
- Numéros non tirés : non cliquables (visualmente grisés si tentative de clic)
- Ligne complète côté client : s'illumine en doré pour inciter à annoncer (calcul local)

**Bouton "Annoncer QUINE / CARTON PLEIN"**
- S'active côté client quand le joueur a coché tous les numéros d'une ligne (ou du carton)
- L'appui envoie `announce_quine` au serveur qui **revalide indépendamment** (grid du joueur vs `drawSequence[:drawnIndex]`) — si invalide, toast d'erreur discret
- La revalidation serveur est la source de vérité : cocher des cases sans que les numéros aient été tirés ne permettra pas de valider une quine
- Si valide : notification en temps réel pour tous les joueurs

**Annonces multijoueur**
- **Quine d'un adversaire** : banner latéral non-intrusif "Bob a fait QUINE !" + son
- **Votre quine** : banner plein écran + confettis légers
- **Carton plein** : plein écran festif pour le gagnant, banner de défaite pour les autres
- Les parties continuent après une quine jusqu'au carton plein

#### États de l'interface

| État | Panneau visible | Panneau masqué |
|------|----------------|----------------|
| `playing` | Interface complète | Carton pleine hauteur + badge compact |
| `animating` | Animation boule en cours, bouton désactivé | Toast animé du numéro tiré |
| `number_on_card` | Animation `pop` + bordure pulsante sur la case — joueur clique pour cocher | Toast coloré + vibration haptique — case cochable mise en évidence |
| `quine_available` | Bouton "QUINE" pulsant en doré (joueur a coché toute une ligne) | Bouton toujours visible (hors panneau) |
| `finished` | Plein écran résultat + podium | Plein écran résultat + podium |

#### Implémentation React (structure)

```typescript
// client/src/components/loto/LotoGame.tsx

export function LotoGame() {
  const [panneauVisible, setPanneauVisible] = useLocalStorage('loto_panneau', true);

  return (
    <div className="flex flex-col h-screen">
      <LotoHeader
        tirage={tirage}
        dernierNumero={dernierNumero}
        panneauVisible={panneauVisible}
        onTogglePanneau={() => setPanneauVisible(v => !v)}
      />

      {/* Panneau de tirage — animé CSS (pas de démontage DOM pour conserver l'état) */}
      <div className={clsx(
        'transition-all duration-300 overflow-hidden',
        panneauVisible ? 'max-h-[480px] opacity-100' : 'max-h-0 opacity-0'
      )}>
        <PanneauTirage onTirer={handleTirer} isHote={isHote} />
      </div>

      {/* Toast quand panneau masqué */}
      {!panneauVisible && <NumeroDraw numero={dernierNumero} />}

      {/* Carton — toujours visible */}
      {/* tirés = numéros broadcastés par le serveur (source de vérité anti-triche) */}
      {/* cochés = état local Zustand — numéros cliqués manuellement par le joueur */}
      <CartonLoto
        carton={monCarton}
        tirés={tirés}
        cochés={cochés}
        onMark={handleMark}
        onAnnounce={handleAnnounce}
      />
    </div>
  );
}
```

**Point clé** : le panneau utilise `max-h` + `opacity` pour l'animation CSS au lieu de démonter le composant — l'état interne (animations en cours, position de scroll) est préservé lors du toggle.

#### Personnalisation
- État du panneau (visible/masqué) persisté dans `localStorage` — retrouvé à la reconnexion
- Choix de thème du carton : classique, néon, minimaliste
- Option d'impression du carton (CSS `@media print`) — panneau exclu de l'impression
- Carton attribué aléatoirement par le serveur (équité)

---

### 9.3 Bataille Navale

#### Vision générale
Interface en deux grilles miroir (ma flotte / champ adverse), avec une atmosphère militaire/marine. Le matchmaking se fait automatiquement ou via code d'invitation — le même lobby partagé que les autres jeux.

#### Wireframe conceptuel

```
┌────────────────────────────────────────────────────────────┐
│  BATAILLE NAVALE         Tour de : VOUS    ⏱ 00:30         │
├───────────────────────────┬────────────────────────────────┤
│   MA FLOTTE               │   OCÉAN ADVERSE                │
│                           │                                │
│    A B C D E F G H I J    │    A B C D E F G H I J         │
│  1 · · · · · · · · · ·  1 │  1 · · · · · · · · · ·   1    │
│  2 · ■ ■ ■ · · · · · ·  2 │  2 · · · · · · · · · ·   2    │
│  3 · · · · · · · · · ·  3 │  3 · · 💥 · · · · · · ·  3    │
│  4 · · · · ■ · · · · ·  4 │  4 · · · · · · · ○ · ·   4    │
│  5 · · · · ■ · · · · ·  5 │  5 · · · · · · · · · ·   5    │
│  6 · · · · · · ■ ■ · ·  6 │  6 · · · · · · · · · ·   6    │
│  7 · · · · · · · · · ·  7 │  7 · · · · · · · · · ·   7    │
│  8 · · · · · · · · · ·  8 │  8 · · · · · · · · · ·   8    │
│  9 · · · ■ ■ ■ ■ ■ · ·  9 │  9 · · · · · · · · · ·   9    │
│ 10 · · · · · · · · · · 10 │ 10 · · · · · · · · · ·  10    │
│                           │                                │
│  💥 = touché  ○ = manqué  │  Cliquez pour tirer            │
└───────────────────────────┴────────────────────────────────┘
│  Chat rapide : [Bien joué!] [Haha!] [Nooo!] [GG]           │
└────────────────────────────────────────────────────────────┘
```

#### Phase 1 — Placement des bateaux

```
┌──────────────────────────────────────────────────────────┐
│  PLACEZ VOS BATEAUX                                      │
│                                                          │
│  À placer :                                              │
│  ▶ Porte-avions  [■ ■ ■ ■ ■]  (5 cases)                 │
│    Croiseur      [■ ■ ■ ■]    (4 cases)                  │
│    Destroyer     [■ ■ ■]      (3 cases)  × 2             │
│    Sous-marin    [■ ■]        (2 cases)                  │
│                                                          │
│    A B C D E F G H I J                                   │
│  1 · · · · · · · · · ·                                   │
│  2 · · · · · · · · · ·                                   │
│  ...                                                     │
│                                                          │
│  [↻ Rotation]   [🔀 Placement aléatoire]   [✓ Valider]   │
└──────────────────────────────────────────────────────────┘
```

**Interactions de placement**
- **Drag & drop** : glisser un bateau depuis la liste vers la grille
- **Clic simple** : sélectionne le bateau suivant à placer, clic sur la grille le pose
- **Touche R** ou bouton Rotation : bascule orientation horizontale/verticale
- Prévisualisation en survol : les cases visées s'illuminent en vert (valide) ou rouge (invalide/chevauchement)
- Snap automatique à la cellule la plus proche
- Double-clic sur un bateau déjà posé : le retire de la grille
- Bouton "Placement aléatoire" pour les joueurs qui veulent aller vite

#### Phase 2 — Combat

**Grille adverse (tirs)**
- Survol d'une cellule : curseur `crosshair`, cellule surlignée avec un réticule SVG
- Cellule non tirée : fond océan animé (légère ondulation CSS)
- Tir manqué (`miss`) : cercle blanc animé qui se "pose" sur l'eau + son d'éclaboussure
- Tir touché (`hit`) : explosion animée (frame-by-frame CSS ou Lottie) + son d'explosion + fond rouge
- Bateau coulé : toutes ses cellules clignotent puis se colorent en noir + son de naufrage
- Cellules déjà jouées non re-cliquables (`pointer-events: none`)

**Ma grille (défense)**
- Lecture seule pendant la partie
- Quand l'adversaire tire : la cellule concernée s'anime côté défenseur en temps réel via Socket.io
- Bateaux coulés grisés

**Indicateur de tour**
- Bandeau clair en haut : "VOTRE TOUR" (fond vert) / "TOUR ADVERSE" (fond rouge)
- Compte à rebours de 30 secondes par tour (barre de progression)
- Si le temps expire : un tir aléatoire est effectué automatiquement (anti-AFK)

**Feedback réseau**
- Si l'adversaire se déconnecte : modal "Votre adversaire s'est déconnecté. Victoire par forfait ?" avec minuteur de reconnexion (60s)
- Indicateur de latence discret en bas de page

#### Chat rapide
- 4 à 6 emotes/phrases prédéfinies (pas de chat libre pour éviter la toxicité)
- Ex. : "Bien joué !", "Nooo !", "GG", "😂", "🎯"
- Apparaît en bulle temporaire au-dessus des grilles

#### Écran de fin
- Victoire : animation "YOU WIN" style militaire + récapitulatif des bateaux coulés
- Défaite : grille adverse révélée entièrement (positions des bateaux non trouvés)
- Statistiques post-partie : précision de tir (%), nombre de tours, bateaux coulés

#### Responsive mobile
- Grilles empilées verticalement sur mobile (ma flotte → grille adverse)
- Zoom/pinch sur les grilles pour faciliter le ciblage
- Boutons de placement en bas d'écran, accessibles au pouce

---

#### Mode Spectateur — Bataille Navale

##### Principe et valeur ajoutée

Le mode spectateur Bataille Navale est **plus riche que celui du Pendu** : le spectateur a accès aux deux flottes complètes, ce que les joueurs ne voient jamais. Cette asymétrie d'information crée une tension dramatique unique — le spectateur anticipe les tirs, voit les erreurs stratégiques se dessiner, et vit une expérience proche d'une émission TV.

| Acteur | Grille propre | Grille adverse | Les deux flottes |
|--------|--------------|----------------|-----------------|
| Joueur | Flottes visibles | Tirs uniquement | ❌ |
| Spectateur | ✅ (vue arbitre) | ✅ (vue arbitre) | ✅ avec délai 3s |

##### Deux modes de vue au choix

```
┌──────────────────────────────────────────┐
│  Vue :  [ Arbitre (les deux) ]  [ Alice ] [ Bob ] │
└──────────────────────────────────────────┘
```

- **Vue Arbitre** : les deux grilles complètes côte à côte, flottes entièrement visibles — vision omnisciente
- **Vue Alice** : exactement ce que voit Alice (sa flotte + ses tirs sur Bob, sans voir la flotte de Bob)
- **Vue Bob** : idem côté Bob

Le spectateur peut basculer librement entre ces vues pendant la partie.

##### Wireframe — Vue Arbitre (desktop)

```
┌──────────────────────────────────────────────────────────────────────┐
│  BATAILLE NAVALE · Spectateur         👁 3 spectateurs   [Quitter]   │
│  Vue : [ Arbitre ◉ ]  [ Alice ○ ]  [ Bob ○ ]        ⏱ Tour: Alice   │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│   FLOTTE D'ALICE                      FLOTTE DE BOB                  │
│                                                                      │
│    A  B  C  D  E  F  G  H  I  J       A  B  C  D  E  F  G  H  I  J │
│  1 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·    1 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  2 ·  ■  ■  ■  ·  ·  ·  ·  ·  ·    2 ·  ·  ·  ·  ·  ·  ■  ■  ■  · │
│  3 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·    3 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  4 ·  ·  ·  ·  ■  ·  ·  ·  ·  ·    4 ·  ·  💥 ·  ·  ·  ·  ·  ·  · │  ← tir d'Alice sur Bob
│  5 ·  ·  ·  ·  ■  ·  ·  ·  ·  ·    5 ·  ·  ○  ·  ·  ·  ·  ·  ·  · │  ← tir manqué
│  6 ·  ·  ○  ·  ·  ·  ■  ■  ·  ·    6 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  7 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·    7 ■  ■  ■  ■  ■  ·  ·  ·  ·  · │
│  8 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·    8 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  9 ·  ·  ·  ■  ■  ■  ■  ■  ·  ·    9 ·  ·  ·  ·  ·  ■  ■  ■  ·  · │
│ 10 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·   10 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│                                                                      │
│   Tirs d'Alice sur Bob : 2/100      Tirs de Bob sur Alice : 3/100    │
│   Précision : 50%                   Précision : 33%                  │
│                                                                      │
│  ⏱ Tour d'Alice — 00:18 restantes                                    │
└──────────────────────────────────────────────────────────────────────┘
```

Les **flottes entières sont affichées** côté spectateur : bateaux intacts (■), touchés (💥), cases manquées (○). Le spectateur voit en un coup d'œil la carte stratégique complète de la partie.

##### Wireframe — Vue joueur Alice (desktop)

```
┌──────────────────────────────────────────────────────────────────────┐
│  BATAILLE NAVALE · Spectateur         👁 3 spectateurs   [Quitter]   │
│  Vue : [ Arbitre ○ ]  [ Alice ◉ ]  [ Bob ○ ]        ⏱ Tour: Alice   │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│   MA FLOTTE (Alice)                   OCÉAN DE BOB (tirs d'Alice)    │
│                                                                      │
│    A  B  C  D  E  F  G  H  I  J       A  B  C  D  E  F  G  H  I  J │
│  1 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·    1 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  2 ·  ■  ■  ■  ·  ·  ·  ·  ·  ·    2 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  3 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·    3 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  4 ·  ·  ·  ·  ■  ·  ·  ·  ·  ·    4 ·  ·  💥 ·  ·  ·  ·  ·  ·  · │
│  5 ·  ·  ·  ·  ■  ·  ·  ·  ·  ·    5 ·  ·  ○  ·  ·  ·  ·  ·  ·  · │
│  6 ·  ·  ○  ·  ·  ·  ■  ■  ·  ·    6 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  ...                                ...                              │
│                                                                      │
│  ← Identique à ce qu'Alice voit (flotte de Bob masquée)              │
└──────────────────────────────────────────────────────────────────────┘
```

En vue joueur, **la flotte adverse reste masquée** — le spectateur voit exactement ce que le joueur suivi voit, pas plus. Utile pour analyser la stratégie sans spoiler.

##### Wireframe — Mobile (spectateur)

Sur mobile, une seule grille à la fois avec un sélecteur en haut :

```
┌─────────────────────────────────────┐
│  BN · Spectateur    👁   [Quitter]  │
│  [ Arbitre ] [ Alice ] [ Bob ]      │
├─────────────────────────────────────┤
│  ◀ FLOTTE D'ALICE ▶                 │  ← swipe pour changer de grille
│   A  B  C  D  E  F  G  H  I  J     │
│ 1 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·   │
│ 2 ·  ■  ■  ■  ·  ·  ·  ·  ·  ·   │
│ 3 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·   │
│ 4 ·  ·  ·  ·  ■  ·  ·  ·  ·  ·   │
│ 5 ·  ·  ·  ·  ■  ·  ·  ·  ·  ·   │
│ 6 ·  ·  ○  ·  ·  ·  ■  ■  ·  ·   │
│ 7 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·   │
│ 8 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·   │
│ 9 ·  ·  ·  ■  ■  ■  ■  ■  ·  ·   │
│10 ·  ·  ·  ·  ·  ·  ·  ·  ·  ·   │
│                                     │
│  Tirs reçus : 3   Précision Bob 33% │
├─────────────────────────────────────┤
│  ⏱ Tour : Alice   00:18             │
│  [ M'inscrire — prochaine partie ]  │
└─────────────────────────────────────┘
```

En mode **Arbitre sur mobile**, les deux grilles s'affichent empilées verticalement et sont scrollables — les cellules sont réduites (~28px) mais restent lisibles grâce au pinch-to-zoom.

##### Statistiques en direct (panneau latéral ou onglet mobile)

```
┌────────────────────────────────────┐
│  STATISTIQUES EN DIRECT            │
│                                    │
│           Alice    Bob             │
│  Tirs      12       9              │
│  Touches    6       3              │
│  Précision 50%     33%             │
│  Coulés     2       1              │
│  Restants   3       4              │
│                                    │
│  Bateaux restants :                │
│  Alice : ■■■■■  ■■■  ■■  ·        │
│  Bob   : ■■■■■  ■■■■ ■■■ ■■  ·    │
│                                    │
│  Avantage : Alice  ████░░  Bob     │
└────────────────────────────────────┘
```

La barre d'avantage est calculée à partir du ratio bateaux restants pondéré par leur taille.

##### Architecture Socket.io — Rôles et flux de données

```typescript
// server/src/socket/bataille-navale/BatailleNavaleRoom.ts

type SpectatorView = 'referee' | 'player_0' | 'player_1';

// À la connexion d'un spectateur
socket.on('join_spectator', async ({ roomId }) => {
  socket.join(`${roomId}:spectators`);

  // [Fix-4] Emission immédiate avec timestamp — délai appliqué côté client
  const state = await BatailleNavaleRoom.getFullState(roomId);
  socket.emit('full_game_state', { ...state, emittedAt: Date.now(), spectatorDelay: 3000 });
});

// Broadcast d'un tir
// [Fix-4] Zéro setTimeout serveur — le champ emittedAt permet au client spectateur
// de calculer le délai exact restant avant d'afficher l'event.
function broadcastFire(roomId: string, payload: FireResult) {
  const enriched = { ...payload, emittedAt: Date.now() };

  // Joueurs : données filtrées, affichage immédiat
  const room = io.of('/bataille-navale').adapter.rooms.get(roomId);
  room?.forEach(socketId => {
    const member = getRoomMember(socketId);
    if (member?.role === 'player') {
      io.of('/bataille-navale').to(socketId).emit('fire_event',
        filterPayloadForPlayer(enriched, member.playerIndex)
      );
    }
  });

  // Spectateurs : payload complet (deux grilles), délai géré côté client
  io.of('/bataille-navale')
    .to(`${roomId}:spectators`)
    .emit('fire_event', enriched);
}

// getFullState — expose les deux flottes, usage spectateur uniquement
static getFullState(roomId: string) {
  const game = getGame(roomId);
  return {
    grids: [
      { playerName: game.players[0].username, grid: game.players[0].grid },
      { playerName: game.players[1].username, grid: game.players[1].grid },
    ],
    currentTurn: game.currentTurnIndex,
    status: game.status,
  };
  // ← Ce payload n'est JAMAIS envoyé aux joueurs
}
```

##### Ce que le spectateur voit selon la vue choisie

| Élément | Vue Arbitre | Vue Alice | Vue Bob |
|---------|------------|-----------|---------|
| Flotte d'Alice (bateaux) | ✅ | ✅ | ❌ masquée |
| Flotte de Bob (bateaux) | ✅ | ❌ masquée | ✅ |
| Tirs d'Alice sur Bob | ✅ | ✅ | ✅ |
| Tirs de Bob sur Alice | ✅ | ✅ | ✅ |
| Statistiques en direct | ✅ | ✅ | ✅ |
| Délai par rapport aux joueurs | 3s | 3s | 3s |
| Interaction de jeu | ❌ | ❌ | ❌ |

##### Options joueurs

Les joueurs peuvent **désactiver les spectateurs** depuis le lobby avant la partie — pour les parties compétitives où l'on ne veut pas être observé. Ce paramètre est verrouillé une fois la partie commencée.

```
┌──────────────────────────────────────┐
│  ⚙ Options (hôte)                    │
│                                      │
│  Spectateurs :  ◉ Autorisés          │
│                 ○ Désactivés         │
│                                      │
│  Délai spectateurs : [ 3s ▼ ]        │
└──────────────────────────────────────┘
```

---

### 9.4 Navigation globale & Home

#### Page d'accueil
```
┌───────────────────────────────────────────────┐
│             GAME ZONE                          │
│          "Jouez, défiez, gagnez."              │
│                                               │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐    │
│  │  🎯       │  │  🎲       │  │  ⚓       │    │
│  │  PENDU   │  │  LOTO    │  │ BATAILLE │    │
│  │          │  │          │  │  NAVALE  │    │
│  │ 2–6 j.   │  │ 2–8 j.   │  │ 2 joueurs│    │
│  │ [Jouer]  │  │ [Jouer]  │  │ [Jouer]  │    │
│  └──────────┘  └──────────┘  └──────────┘    │
│                                               │
│  🔗 Rejoindre avec un code : [______]  [→]    │
│                                               │
│  🏆 Meilleurs scores                           │
│  1. Alice — 1240 pts                          │
│  2. Bob — 980 pts                             │
│  3. Vous — 870 pts                            │
└───────────────────────────────────────────────┘
```

#### Lobby partagé — Composant réutilisable

Le lobby d'attente est un **composant générique** utilisé par les 3 jeux :

```
┌─────────────────────────────────────┐
│  [NOM DU JEU] · [MODE]              │
│  Room : ABC123          [Copier 📋] │
├─────────────────────────────────────┤
│  Joueurs connectés (2/6) :          │
│  ● Alice ★ (vous — Hôte)            │
│  ● Bob                              │
│  ○ En attente…                      │
│  ○ En attente…                      │
├─────────────────────────────────────┤
│  Chat pré-partie :                  │
│  Bob : "prêt !"                     │
│  Alice : "on attend encore ?"       │
│  [________________________] [→]     │  ← chat libre avant le début
├─────────────────────────────────────┤
│  [⚙ Changer les options]  (hôte)   │
│  [ Lancer la partie ] (hôte seul)   │
└─────────────────────────────────────┘
```

**Comportements :**
- Le code de la room est partageable via bouton "Copier" ou "Partager" (Web Share API sur mobile)
- Les joueurs qui rejoignent apparaissent en temps réel avec une animation d'entrée
- Chat textuel libre **uniquement dans le lobby** (pas pendant la partie, pour éviter la distraction/toxicité)
- L'hôte peut expulser un joueur (icône ✕ à côté de son nom)
- Si l'hôte se déconnecte, le joueur suivant dans la liste devient automatiquement hôte

#### Thème visuel commun
- Palette sombre (dark mode par défaut, light mode disponible)
- Chaque jeu a sa couleur d'accent : Pendu (ambre), Loto (violet), Bataille Navale (bleu marine)
- Transitions de page fluides (`framer-motion` ou CSS `View Transitions API`)
- Sons désactivables globalement depuis les paramètres (icône en haut à droite)

---

## 10. Compatibilité Smartphone — Propositions Mobile-First

---

### 10.1 Principes généraux

#### Approche : Mobile-First
On conçoit **d'abord pour le mobile** (viewport 390px), puis on enrichit progressivement pour tablette (768px) et desktop (1280px+). Tailwind CSS facilite cela avec ses préfixes `sm:`, `md:`, `lg:`.

```
Breakpoints retenus :
  mobile   : < 640px   (iPhone 14, Galaxy S24)
  tablet   : 640–1024px
  desktop  : > 1024px
```

#### Règles fondamentales
| Règle | Valeur cible |
|-------|-------------|
| Zone tactile minimale | 44×44 px (recommandation Apple/Google) |
| Taille de police minimale | 16px (évite le zoom auto iOS) |
| Scroll horizontal | Interdit — tout doit tenir en largeur |
| Temps de chargement initial | < 3s sur 4G |
| Gestes pris en charge | Tap, double-tap, swipe, pinch-to-zoom (grilles) |

---

### 10.2 Navigation mobile

#### Bottom navigation bar
Sur mobile, la navigation principale passe en bas d'écran (zone pouce).

```
┌─────────────────────────────────────┐
│  GAME ZONE                    ⚙     │
│                                     │
│   [contenu de la page]              │
│                                     │
│                                     │
│                                     │
├─────────────────────────────────────┤
│  🎯 Pendu  🎲 Loto  ⚓ Navale  🏆   │
└─────────────────────────────────────┘
```

- Icône + libellé court sous chaque onglet
- Indicateur actif : trait de soulignement coloré avec la couleur d'accent du jeu
- Safe area iOS respectée (`padding-bottom: env(safe-area-inset-bottom)`)

#### Page d'accueil mobile
```
┌─────────────────────────────────┐
│  GAME ZONE                  ⚙  │
├─────────────────────────────────┤
│                                 │
│  ┌─────────────────────────┐    │
│  │  🎯  PENDU              │    │
│  │  Multi · Mot à deviner  │    │
│  │             [Jouer →]   │    │
│  └─────────────────────────┘    │
│                                 │
│  ┌─────────────────────────┐    │
│  │  🎲  LOTO               │    │
│  │  Multi · Carton aléat.  │    │
│  │             [Jouer →]   │    │
│  └─────────────────────────┘    │
│                                 │
│  ┌─────────────────────────┐    │
│  │  ⚓  BATAILLE NAVALE    │    │
│  │  2 joueurs · En ligne   │    │
│  │             [Jouer →]   │    │
│  └─────────────────────────┘    │
│                                 │
├─────────────────────────────────┤
│  🎯 Pendu  🎲 Loto  ⚓ Navale  🏆│
└─────────────────────────────────┘
```
Les cartes passent en **stack vertical** au lieu d'une grille 3 colonnes.

---

### 10.3 Pendu — Mobile

#### Layout portrait
```
┌─────────────────────────────────┐
│  ← Pendu              Erreurs   │
│                       ● ● ○ ○ ○ ○│
├─────────────────────────────────┤
│                                 │
│         ╔══╗                    │
│         ║  O                    │
│         ║ /|\                   │
│         ║ / \                   │
│         ╚══════                 │
│                                 │
│      _ _ _ _ _ _ _              │
│                                 │
├─────────────────────────────────┤
│  A  B  C  D  E  F  G            │
│  H  I  J  K  L  M  N            │
│  O  P  Q  R  S  T  U            │
│  V  W  X  Y  Z                  │
└─────────────────────────────────┘
```

**Clavier virtuel mobile**
- Touches de **min. 44px** de hauteur, disposées sur 4 rangées
- Police 18px sur chaque touche pour lisibilité
- Espacement généreux entre les touches (évite les fat-finger)
- Retour haptique (`navigator.vibrate(50)`) sur appui si disponible
- Clavier physique du téléphone **non déclenché** (pas d'`<input>` visible) — toute la saisie passe par les boutons

**SVG du pendu**
- Taille adaptée : `max-width: 180px`, centré
- Réduit proportionnellement pour laisser de la place au clavier

**Astuce orientation**
- En mode paysage (landscape), le SVG et le mot se placent à gauche, le clavier à droite (layout 2 colonnes via CSS Grid)

---

### 10.4 Loto — Mobile

#### Layout portrait
```
┌──────────────────────────────────┐
│  ← Loto              Tirage 7/90 │
├──────────────────────────────────┤
│                                  │
│         Numéro tiré :            │
│              ╔════╗              │
│              ║ 42 ║              │
│              ╚════╝              │
│                                  │
├──────────────────────────────────┤
│  Votre carton                    │
│  ┌───┬───┬───┬───┬───┐           │
│  │ 3 │   │17 │   │34 │  ← rangée│
│  │   │11 │   │28 │   │           │
│  │ 5 │   │19 │✓36│   │           │
│  └───┴───┴───┴───┴───┘           │
│  ← scroll horizontal →           │
├──────────────────────────────────┤
│      [ Tirer le numéro ]         │
└──────────────────────────────────┘
```

**Carton adaptatif**
- Sur mobile, le carton 9×3 est trop large : deux options proposées à l'utilisateur
  - **Option A** : carton scrollable horizontalement avec snap (chaque groupe de 3 colonnes)
  - **Option B** : carton réduit à 5×3 (format mobile natif) avec moins de numéros
- Cellules de **min. 40px** de côté, police 14px
- Les numéros cochés ont un fond coloré avec icône ✓ centrée

**Bouton de tirage**
- Pleine largeur en bas (`width: 100%`), hauteur 56px
- Toujours visible sans scroll (position sticky au bas du contenu)

**Annonces (quine / carton plein)**
- Fullscreen modal avec animation pour ne pas manquer l'événement sur petit écran
- Vibration haptique longue sur carton plein

---

### 10.5 Bataille Navale — Mobile

C'est le jeu le plus challengeant sur mobile à cause des deux grilles 10×10.

#### Stratégie : onglets de grille
Sur mobile, afficher **une seule grille à la fois**, avec un switch rapide.

```
┌──────────────────────────────────┐
│  ← Bataille Navale    VOTRE TOUR │
├──────────────────────────────────┤
│  [ MA FLOTTE ]  [ ADVERSAIRE ]   │  ← tabs
├──────────────────────────────────┤
│                                  │
│    A  B  C  D  E  F  G  H  I  J  │
│  1 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  2 ·  ■  ■  ■  ·  ·  ·  ·  ·  · │
│  3 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  4 ·  ·  ·  ·  ■  ·  ·  ·  ·  · │
│  5 ·  ·  ·  ·  ■  ·  ·  ·  ·  · │
│  6 ·  ·  ·  ·  ·  ·  ■  ■  ·  · │
│  7 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  8 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│  9 ·  ·  ·  ■  ■  ■  ■  ■  ·  · │
│ 10 ·  ·  ·  ·  ·  ·  ·  ·  ·  · │
│                                  │
│  Swipe ← pour tirer              │
└──────────────────────────────────┘
```

**Grille tactile**
- Grille calculée en `100vw - padding` → chaque cellule fait environ **~32px** sur iPhone 14 (390px)
- **Pinch-to-zoom** natif sur la zone de grille (`touch-action: pinch-zoom`) pour cibler précisément
- `touch-action: manipulation` pour supprimer le délai 300ms des double-taps
- Indication visuelle de la cellule survolée (highlight au `touchstart`, tir au `touchend`)

**Placement des bateaux sur mobile**
- Abandon du drag & drop (trop difficile sur mobile) au profit d'un **tap-to-place** :
  1. Tap sur un bateau dans la liste → le sélectionne
  2. Tap sur la grille → prévisualise le placement
  3. Tap à nouveau → confirme
  4. Bouton "↻ Rotation" (fixe en bas, 56px) pour changer l'orientation

```
┌──────────────────────────────────┐
│  Sélectionnez un bateau :        │
│                                  │
│  [■ ■ ■ ■ ■] Porte-avions  ← actif│
│  [■ ■ ■ ■]   Croiseur           │
│  [■ ■ ■]     Destroyer ×2       │
│  [■ ■]       Sous-marin         │
│                                  │
│         [grille de placement]    │
│                                  │
├──────────────────────────────────┤
│  [↻ Rotation]  [🔀 Aléatoire]   │
│  [✓ Valider — en attente…]      │
└──────────────────────────────────┘
```

**Timer de tour**
- Barre de progression pleine largeur sous le header (impossible à manquer)
- Couleur qui vire au rouge dans les 10 dernières secondes
- Vibration courte à 10s restantes pour alerter le joueur

**Notification push (PWA)**
- Si le joueur quitte l'onglet pendant la bataille, une notification push l'avertit que c'est son tour (nécessite permission)

---

### 10.6 Progressive Web App (PWA)

Pour une expérience quasi-native sur smartphone, l'application est packagée en PWA.

#### Fonctionnalités PWA activées

| Fonctionnalité | Bénéfice mobile |
|----------------|-----------------|
| `manifest.json` | Icône sur l'écran d'accueil, plein écran sans barre d'URL |
| Service Worker (Cache-first) | Chargement hors-ligne des assets statiques |
| `display: standalone` | Interface plein écran, look app native |
| `theme-color` | Colorise la barre de statut Android |
| Push Notifications | Alerte "c'est ton tour" en Bataille Navale |
| Splash screen | Écran de chargement branded |

#### manifest.json (extrait)
```json
{
  "name": "Game Zone",
  "short_name": "GameZone",
  "display": "standalone",
  "orientation": "any",
  "theme_color": "#1e1b4b",
  "background_color": "#0f0e17",
  "start_url": "/",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/icon-512-maskable.png", "sizes": "512x512", "purpose": "maskable" }
  ]
}
```

#### Service Worker — stratégie de cache
```
Navigation (HTML)      → Network-first  (données toujours fraîches)
Assets JS/CSS/fonts    → Cache-first    (mis à jour en background)
Images                 → Cache-first    (longue durée)
API /api/*             → Network-only   (jamais en cache — sécurité)
Socket.io              → Network-only   (temps réel exige connexion)
```

---

### 10.7 Gestes et interactions tactiles

| Geste | Pendu | Loto | Bataille Navale |
|-------|-------|------|-----------------|
| Tap | Lettre | Tirer / Cocher | Tirer / Placer |
| Swipe horizontal | — | Faire défiler l'historique | Changer de grille (Ma flotte ↔ Adverse) |
| Swipe vertical | — | — | Scroll grille (zoom) |
| Pinch-to-zoom | — | — | Zoom grille pour cibler |
| Long press | — | — | Annuler placement bateau |
| Haptique court | Bonne lettre | Numéro coché | Tir effectué |
| Haptique long | — | Carton plein | Bateau coulé |

---

### 10.8 Performance mobile

| Optimisation | Technique |
|--------------|-----------|
| Réduction du bundle | Code splitting par jeu (`React.lazy` + `Suspense`) |
| Images | Format WebP + `srcset` pour les différentes densités d'écran |
| Animations | `transform` et `opacity` uniquement (pas de `top/left` pour garder 60fps) |
| Polices | `font-display: swap` + subset latin uniquement |
| Socket.io | Reconnexion automatique avec backoff exponentiel (connexions mobiles instables) |
| Viewport | `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">` |

---

### 10.9 Tests sur appareils réels recommandés

| Appareil | Résolution | Raison |
|----------|-----------|--------|
| iPhone SE (3e gen) | 375×667 px | Plus petit iPhone courant |
| iPhone 14 Pro | 393×852 px | Notch dynamique, référence iOS |
| Samsung Galaxy A54 | 360×800 px | Android mid-range, très répandu |
| iPad Mini | 744×1133 px | Cas tablette |

Outil recommandé : **BrowserStack** pour les tests croisés sans appareils physiques.

---

## 11. Propositions d'Amélioration UX

---

### 11.1 Pendu — Catégories de mots

#### Problème actuel
Le mot est tiré aléatoirement dans une liste générique. Certains joueurs tombent sur des mots qu'ils ne connaissent pas (vocabulaire trop spécialisé), ce qui nuit à l'expérience.

#### Proposition
Permettre à l'hôte de choisir une **catégorie thématique** dans le lobby avant la partie.

```
┌──────────────────────────────────────┐
│  Catégorie de mots :                 │
│                                      │
│  ◉ Général        ○ Animaux          │
│  ○ Pays / Villes  ○ Films & Séries   │
│  ○ Sports         ○ Gastronomie      │
│  ○ Informatique   ○ Personnalisée    │
│                                      │
│  Difficulté : ○ Facile  ◉ Moyen  ○ Difficile │
└──────────────────────────────────────┘
```

- **Catégorie Personnalisée** : l'hôte saisit lui-même une liste de mots (idéal pour jouer en famille avec des mots sur-mesure)
- La **difficulté** filtre les mots par longueur et fréquence d'usage : Facile (≤6 lettres, courants), Moyen (7-9 lettres), Difficile (≥10 lettres, rares)
- La catégorie choisie est affichée dans l'interface de jeu pour contextualiser les devinettes

**Impact** : réduit la frustration des mots inconnus, crée des parties thématiques plus conviviales.

---

### 11.2 Pendu — Système d'indices

#### Proposition
Chaque joueur dispose d'un **jeton d'indice unique par manche**, utilisable à tout moment. L'utiliser révèle la catégorie grammaticale du mot ou une lettre aléatoire non encore trouvée — au choix.

```
┌─────────────────────────────────────────────┐
│  _ A _ A _ _ _                              │
│                                             │
│  [ Utiliser un indice 💡 ] (1 disponible)   │
│                                             │
│  Choisissez votre indice :                  │
│  ◉ Révéler une lettre aléatoire             │
│    → pénalité : +1 erreur comptabilisée     │
│  ○ Afficher la nature du mot                │
│    → "C'est un nom commun masculin"         │
│    → sans pénalité                          │
└─────────────────────────────────────────────┘
```

- En mode **tour par tour et coopératif** : les joueurs votent pour utiliser l'indice (majorité simple)
- En mode **compétitif** : chaque joueur gère son jeton indépendamment
- L'indice est visible dans le récapitulatif de fin de manche (transparence)

**Impact** : réduit le blocage sur les mots difficiles sans supprimer le défi, ajoute une dimension stratégique.

---

### 11.3 Pendu — Écran inter-manches

En partie multijoueur (plusieurs manches), l'intervalle entre deux manches est une opportunité UX souvent négligée.

```
┌──────────────────────────────────────────────┐
│  Manche 2 terminée !                         │
│  Le mot était : CHATEAU                      │
│  Trouvé par : Alice en 4 lettres             │
├──────────────────────────────────────────────┤
│  Classement après 2 manches :                │
│                                              │
│  🥇 Alice  580 pts  ████████░░              │
│  🥈 Carla  490 pts  ███████░░░              │
│  🥉 Bob    320 pts  ████░░░░░░              │
│                                              │
│  Progression depuis la manche 1 :           │
│  Alice  +300  ↑   Bob  +140  ↑   Carla +250 ↑│
├──────────────────────────────────────────────┤
│  Prochaine manche dans  8 ●●●●●●●●○○  10s   │
│  [ Prochaine manche maintenant ] (hôte)      │
└──────────────────────────────────────────────┘
```

- Durée configurable par l'hôte (5–15s)
- L'hôte peut passer directement à la manche suivante
- Animation de podium : les positions qui changent sont animées (montée/descente)

---

### 11.4 Loto — Cartons multiples

#### Proposition
Permettre à chaque joueur de jouer avec **2 ou 3 cartons simultanément** — fonctionnalité classique du loto papier qui intensifie l'expérience.

```
┌───────────────────────────────────────────────────────┐
│  Mes cartons  [1 carton▼]  → choix : 1 / 2 / 3        │
├───────────────────────────────────────────────────────┤
│  Carton 1                    Carton 2                 │
│  ┌──┬──┬──┬──┬──┐            ┌──┬──┬──┬──┬──┐        │
│  │3 │  │17│  │34│            │8 │  │22│  │41│        │
│  │  │11│  │28│✓43│           │  │15│  │✓36│  │       │
│  │5 │  │19│  │✓36│           │2 │  │19│  │55│        │
│  └──┴──┴──┴──┴──┘            └──┴──┴──┴──┴──┘        │
│                                                       │
│  [ QUINE sur carton 2 ! ]  ← bouton actif uniquement  │
│                               si une ligne est        │
│                               complète sur CE carton  │
└───────────────────────────────────────────────────────┘
```

- Chaque carton est **géré indépendamment** : le bouton QUINE précise sur quel carton
- Le cochage automatique s'applique aux deux/trois cartons simultanément
- Sur mobile : swipe horizontal entre les cartons, indicateur de carton actif
- Le choix du nombre de cartons est fait dans le lobby (ne peut pas changer en cours de partie)

**Impact** : augmente l'engagement, fidèle au loto traditionnel, crée plus d'occasions de gagner.

---

### 11.5 Loto — Mise en évidence "presque quine"

#### Proposition
Quand une ligne du carton n'a **plus qu'un seul numéro manquant**, la mettre visuellement en évidence pour créer de la tension.

```
│  ┌──┬────┬──┬────┬──┬────┬──┬────┬──┐  │
│  │3 │    │17│    │34│    │52│    │78│  │  ← ligne normale
│  │  │ 11 │  │ 28 │  │✓43 │  │ 67 │  │  │
│  │✓5│    │✓19│   │✓36│   │✓55│   │??│  │  ← ✨ presque quine !
│  └──┴────┴──┴────┴──┴────┴──┴────┴──┘  │
```

- La ligne concernée pulse doucement avec un bord doré
- Un micro-label `"1 numéro manquant"` apparaît à droite de la ligne
- L'effet s'intensifie quand le tirage approche du numéro manquant (les 5 derniers tirages le rapprochent)
- Si **deux lignes** sont en état "presque quine" : légère vibration haptique supplémentaire

**Impact** : crée du suspense même quand le joueur ne regarde pas activement, renforce l'immersion.

---

### 11.6 Bataille Navale — Replay de partie

#### Proposition
Après la fin d'une partie, proposer un **replay chronologique** de tous les tirs dans l'ordre — comme une vidéo de match.

```
┌──────────────────────────────────────────────────────┐
│  Résultat  │  Statistiques  │  [ ▶ Replay ]          │
├──────────────────────────────────────────────────────┤
│                                                      │
│   REPLAY DE LA PARTIE          Tir 14 / 31           │
│                                                      │
│   Alice                Bob                           │
│   ┌──────────┐          ┌──────────┐                 │
│   │ . . . .  │          │ . . 💥 . │                 │
│   │ ■ ■ ■ .  │          │ . . . . │                 │
│   │ . . . .  │          │ . ○ . . │                 │
│   └──────────┘          └──────────┘                 │
│                                                      │
│  ──●──────────────────────────  14/31               │
│  |◀◀  ◀  ▶  ▶▶|    Vitesse : [×1▼]                 │
│                                                      │
│  Tir 14 : Alice tire en C3 → TOUCHÉ (Destroyer)     │
└──────────────────────────────────────────────────────┘
```

- Contrôles : lecture, pause, avance/recul tir par tir, vitesse ×0.5 / ×1 / ×2
- Scrubber cliquable pour sauter à n'importe quel moment
- Les deux flottes sont **entièrement visibles** dès le début du replay (la partie est terminée)
- Description textuelle de chaque tir en bas : `"Tir 14 : Alice tire en C3 → TOUCHÉ (Destroyer)"`
- Disponible depuis l'historique des parties (page profil)

**Impact** : prolonge l'engagement post-partie, permet d'analyser sa stratégie, très partageable.

---

### 11.7 Bataille Navale — Carte de chaleur post-partie

#### Proposition
Après la fin de partie, afficher une **heatmap des tirs** superposée aux grilles pour visualiser les zones les plus attaquées.

```
┌─────────────────────────────────────┐
│  Carte de chaleur — Tirs d'Alice    │
│                                     │
│    A  B  C  D  E  F  G  H  I  J    │
│  1 ░  ░  ░  ░  ░  ░  ░  ░  ░  ░   │
│  2 ░  ▒  ▒  ░  ░  ░  ░  ░  ░  ░   │
│  3 ░  ▒  █  █  ▒  ░  ░  ░  ░  ░   │
│  4 ░  ░  █  █  █  ▒  ░  ░  ░  ░   │
│  5 ░  ░  ▒  █  ▒  ░  ░  ░  ░  ░   │
│  6 ░  ░  ░  ▒  ░  ░  ░  ░  ░  ░   │
│  7 ░  ░  ░  ░  ░  ░  ░  ░  ░  ░   │
│  ...                               │
│                                     │
│  ░ = peu ciblé   █ = très ciblé    │
│  Précision globale : 48%            │
│  Zone favorite : C3-D4              │
└─────────────────────────────────────┘
```

- Accessible depuis l'écran de fin via un onglet `"Analyse"`
- Affichée pour chacun des deux joueurs séparément
- Insight automatique : `"Vous avez sur-ciblé le centre — essayez les bords la prochaine fois"`
- Exportable en image (bouton "Partager l'analyse")

**Impact** : dimension analytique qui encourage la progression et la rejouabilité.

---

### 11.8 Améliorations transversales (tous les jeux)

#### Tutoriel interactif au premier lancement

Chaque jeu propose un **tutoriel pas-à-pas** la première fois qu'un joueur y accède, superposé à la vraie interface (pas une page séparée).

```
┌─────────────────────────────────────────────┐
│                                             │
│   [tooltip fléché sur le clavier]           │
│   ┌────────────────────────────────────┐    │
│   │  Cliquez sur une lettre pour       │    │
│   │  la proposer. Si elle est dans     │    │
│   │  le mot, elle s'affiche ici ↑      │    │
│   │                         [ OK ]     │    │
│   └────────────────────────────────────┘    │
│                                             │
└─────────────────────────────────────────────┘
```

- 4 à 6 étapes maximum par jeu, skip possible à tout moment
- État persisté dans `localStorage` : ne se relance pas si déjà vu
- Bouton `"Revoir le tutoriel"` accessible depuis les paramètres

---

#### Indicateurs de présence des joueurs

En cours de partie, afficher l'état de connexion de chaque joueur en temps réel.

| Indicateur | Signification |
|-----------|--------------|
| ● vert | Connecté et actif |
| ● orange | Connecté mais inactif (onglet en arrière-plan) |
| ● rouge | Déconnecté (tentative de reconnexion) |
| ○ gris | A quitté la partie |

- L'indicateur orange se déclenche après 30s d'inactivité détectée via `visibilitychange`
- En cas de déconnexion rouge : un timer de 60s s'affiche avant l'abandon automatique

---

#### Mode daltonien

Tous les jeux utilisent des couleurs pour transmettre de l'information (erreurs, hits, tours). Un mode daltonien remplace les codes couleur purs par des **combinaisons couleur + forme + texture**.

| Élément | Normal | Mode daltonien |
|---------|--------|----------------|
| Tir touché (Bataille Navale) | Rouge 💥 | Croix ✕ + hachuré |
| Tir manqué | Blanc ○ | Cercle vide pointillé |
| Lettre trouvée (Pendu) | Vert | Fond + icône ✓ |
| Lettre manquée | Rouge barré | Fond grisé + icône ✗ |
| Numéro coché (Loto) | Bleu roi | Fond + bordure épaisse |

Activable depuis les paramètres globaux, persisté dans `localStorage`.

---

#### Système de revanche

En fin de partie, un bouton **"Revanche"** permet à n'importe quel joueur de proposer une nouvelle partie avec les mêmes participants et les mêmes paramètres.

```
┌──────────────────────────────────────┐
│  Partie terminée                     │
│                                      │
│  [ Revanche ! ]   ← propose à tous  │
│  [ Nouvelle room ]                   │
│  [ Accueil ]                         │
│                                      │
│  Alice a proposé une revanche…       │
│  Bob    [Accepter]  [Refuser]        │
│  Carla  [Accepter]  [Refuser]        │
│                                      │
│  En attente : 1/2 joueurs ont accept.│
└──────────────────────────────────────┘
```

- Si tous les joueurs acceptent dans les 30s : la room se recrée automatiquement
- Si un joueur refuse ou ne répond pas : les autres peuvent lancer sans lui
- Les scores de la session précédente sont optionnellement conservés (`"Continuer le score"`)

---

#### Vibrations haptiques différenciées (mobile)

Au-delà des vibrations simples déjà proposées, un schéma haptique cohérent sur l'ensemble des jeux :

| Événement | Pattern haptique |
|-----------|-----------------|
| Action confirmée | 1 pulse court (50ms) |
| Bonne réponse / touché | 2 pulses courts (50ms + 50ms) |
| Erreur / manqué | 1 pulse long (200ms) |
| Victoire | Série montante (50 + 80 + 120ms) |
| Défaite | 1 pulse long décroissant (300ms) |
| Alerte (timer faible) | 3 pulses rapides |

Un schéma cohérent aide les joueurs à lire le jeu sans regarder l'écran — particulièrement utile pour le Loto où on peut avoir l'œil ailleurs.

---

## 12. Sécurité — Architecture de Protection

---

### 12.1 Modèle de menaces

Avant de définir les contre-mesures, voici les vecteurs d'attaque réalistes sur cette application :

| Catégorie | Attaque | Cible |
|-----------|---------|-------|
| Authentification | Brute force, credential stuffing | Route `/api/auth/login` |
| API REST | Spam de requêtes, fuzzing | Toutes les routes |
| Socket.io | Event flooding, room spoofing | Namespace `/pendu`, `/loto`, `/bataille-navale` |
| Jeux | Triche côté client, manipulation d'état | Logique métier serveur |
| Injection | XSS, NoSQL/SQL injection | Formulaires, paramètres URL |
| Session | Hijacking, fixation de session | Cookies Redis |
| Infrastructure | DDoS, scan de ports | Serveur exposé |
| Dépendances | Supply chain attack | `node_modules` |
| Secrets | Fuite de clés API, JWT secret | Variables d'environnement |

---

### 12.2 Authentification & Sessions

#### JWT — Configuration sécurisée

```typescript
// server/src/lib/jwt.ts

const ACCESS_TOKEN_EXPIRY  = '15m';   // courte durée de vie
const REFRESH_TOKEN_EXPIRY = '7d';

export function signAccessToken(userId: string): string {
  return jwt.sign(
    { sub: userId, type: 'access' },
    process.env.JWT_SECRET!,
    { expiresIn: ACCESS_TOKEN_EXPIRY, algorithm: 'HS256' }
  );
}

export function signRefreshToken(userId: string): string {
  return jwt.sign(
    { sub: userId, type: 'refresh' },
    process.env.JWT_REFRESH_SECRET!, // secret différent du access token
    { expiresIn: REFRESH_TOKEN_EXPIRY, algorithm: 'HS256' }
  );
}

export function verifyAccessToken(token: string) {
  // Lance une erreur si expiré ou invalide — ne jamais ignorer l'erreur
  return jwt.verify(token, process.env.JWT_SECRET!, { algorithms: ['HS256'] });
}
```

**Règles appliquées :**
- Access token : durée de vie **15 minutes** — limiter la fenêtre d'exploitation en cas de fuite
- Refresh token : stocké dans un cookie `httpOnly; Secure; SameSite=Strict` — inaccessible depuis JavaScript
- Deux secrets distincts pour access et refresh tokens — compromission de l'un n'affecte pas l'autre
- **Rotation des refresh tokens** : à chaque renouvellement, l'ancien est invalidé dans Redis

```typescript
// Rotation : invalider l'ancien refresh token à chaque usage
async function rotateRefreshToken(oldToken: string, userId: string) {
  await redis.sadd(`revoked:refresh:${userId}`, oldToken);
  await redis.expire(`revoked:refresh:${userId}`, 7 * 86400);
  return signRefreshToken(userId);
}
```

#### Protection contre le brute force

```typescript
// server/src/middleware/loginRateLimit.ts
import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,  // fenêtre de 15 minutes
  max: 10,                    // 10 tentatives max par IP
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({ client: redis }), // persisté Redis, résiste aux redémarrages
  handler: (req, res) => {
    res.status(429).json({
      error: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.'
    });
  },
  skipSuccessfulRequests: true, // ne compte que les échecs
});

// Appliquer uniquement sur la route de login
app.post('/api/auth/login', loginRateLimit, authController.login);
```

**Couche supplémentaire — verrouillage de compte :**
```typescript
// Après 5 échecs consécutifs sur un compte spécifique → verrouillage 30 min
async function checkAccountLockout(email: string): Promise<boolean> {
  const key = `lockout:${email}`;
  const attempts = await redis.incr(key);
  if (attempts === 1) await redis.expire(key, 1800); // 30 min
  return attempts > 5;
}
```

---

### 12.3 Rate Limiting — API REST

```typescript
// server/src/middleware/rateLimits.ts

// Limite globale — toutes les routes
export const globalLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 100,             // 100 req/min par IP
  store: new RedisStore({ client: redis }),
});

// Limite stricte — actions de jeu (deviner une lettre, tirer, etc.)
export const gameActionLimit = rateLimit({
  windowMs: 1000,
  max: 5,               // 5 actions/seconde max — évite le spam de lettres
  store: new RedisStore({ client: redis }),
});

// Limite création de room
export const createRoomLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 5,               // 5 rooms/min par utilisateur
  keyGenerator: (req) => req.user?.id ?? req.ip, // par user, pas seulement par IP
  store: new RedisStore({ client: redis }),
});
```

---

### 12.4 Rate Limiting — Socket.io

Le rate limiting sur les WebSockets est plus complexe car il n'y a pas de requête HTTP par événement. On l'implémente avec un compteur Redis par socket.

```typescript
// server/src/socket/middleware/socketRateLimit.ts

interface RateLimitConfig {
  maxEvents: number;
  windowMs: number;
}

const EVENT_LIMITS: Record<string, RateLimitConfig> = {
  guess:       { maxEvents: 3,  windowMs: 1000  }, // Pendu : 3 lettres/s
  fire:        { maxEvents: 2,  windowMs: 1000  }, // Bataille Navale : 2 tirs/s
  draw_next:   { maxEvents: 1,  windowMs: 2000  }, // Loto : 1 tirage/2s
  place_ships: { maxEvents: 20, windowMs: 5000  }, // placement : 20 actions/5s
};

export async function socketRateLimit(
  socket: Socket,
  event: string,
  next: () => void
) {
  const config = EVENT_LIMITS[event];
  if (!config) return next(); // événement non limité

  const key = `socket:ratelimit:${socket.id}:${event}`;
  const count = await redis.incr(key);

  if (count === 1) {
    await redis.pexpire(key, config.windowMs);
  }

  if (count > config.maxEvents) {
    socket.emit('rate_limit_exceeded', { event });
    return; // ne pas appeler next()
  }

  next();
}

// Branchement sur tous les namespaces
['pendu', 'loto', 'bataille-navale'].forEach(ns => {
  io.of(`/${ns}`).use((socket, next) => {
    socket.onAny((event) => {
      socketRateLimit(socket, event, () => {});
    });
    next();
  });
});
```

#### Déconnexion automatique des sockets abusifs

```typescript
// Bannissement temporaire d'un socket qui dépasse les limites répétitivement
async function trackSocketAbuse(socketId: string): Promise<void> {
  const key = `socket:abuse:${socketId}`;
  const count = await redis.incr(key);
  await redis.expire(key, 300); // fenêtre de 5 min

  if (count >= 10) {
    const socket = io.sockets.sockets.get(socketId);
    socket?.disconnect(true); // déconnexion forcée
  }
}
```

---

### 12.5 Validation des entrées

**Principe** : toute donnée venant du client est considérée non fiable. Zod valide **chaque payload** avant traitement.

```typescript
// packages/shared/schemas/pendu.schema.ts
import { z } from 'zod';

export const GuessSchema = z.object({
  letter: z
    .string()
    .length(1, 'Une seule lettre attendue')
    .regex(/^[A-Za-zÀ-ÿ]$/, 'Caractère non autorisé'),
});

export const JoinRoomSchema = z.object({
  roomId: z
    .string()
    .length(6, 'Code room invalide')
    .regex(/^[A-Z0-9]{6}$/, 'Format invalide'),
  role: z.enum(['player', 'spectator']),
});

// packages/shared/schemas/bataille-navale.schema.ts
export const FireSchema = z.object({
  x: z.number().int().min(0).max(9),
  y: z.number().int().min(0).max(9),
});

export const PlaceShipsSchema = z.object({
  grid: z
    .array(z.array(z.enum(['empty', 'ship'])))
    .length(10)
    .refine(rows => rows.every(r => r.length === 10), 'Grille 10x10 requise'),
});
```

**Middleware Express de validation :**
```typescript
// server/src/middleware/validate.ts
import { ZodSchema } from 'zod';

export const validate = (schema: ZodSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: 'Données invalides',
        details: result.error.flatten().fieldErrors,
      });
    }
    req.body = result.data; // données nettoyées et typées
    next();
  };

// Usage
router.post('/guess', validate(GuessSchema), penduController.guess);
```

**Validation côté Socket.io :**
```typescript
socket.on('fire', (payload: unknown) => {
  const result = FireSchema.safeParse(payload);
  if (!result.success) {
    socket.emit('validation_error', { event: 'fire' });
    trackSocketAbuse(socket.id);
    return;
  }
  // payload validé et typé
  handleFire(socket, result.data);
});
```

---

### 12.6 En-têtes de sécurité HTTP

```typescript
// server/src/app.ts
import helmet from 'helmet';

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:     ["'self'"],
      scriptSrc:      ["'self'"],          // pas d'inline scripts
      styleSrc:       ["'self'", "'unsafe-inline'"], // Tailwind nécessite inline
      imgSrc:         ["'self'", 'data:'],
      connectSrc:     ["'self'", 'wss:'],  // WebSockets autorisés
      fontSrc:        ["'self'"],
      objectSrc:      ["'none'"],
      upgradeInsecureRequests: [],
    },
  },
  hsts: {
    maxAge: 31536000,       // 1 an
    includeSubDomains: true,
    preload: true,
  },
  frameguard: { action: 'deny' },       // anti-clickjacking
  noSniff: true,                        // anti-MIME sniffing
  referrerPolicy: { policy: 'no-referrer' },
}));
```

#### CORS — Configuration stricte

```typescript
const corsOptions = {
  origin: (origin: string | undefined, callback: Function) => {
    const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') ?? [];
    // Bloquer les requêtes sans origin (hors navigateur) en production
    if (!origin && process.env.NODE_ENV === 'production') {
      return callback(new Error('Origin non autorisée'));
    }
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`Origin non autorisée : ${origin}`));
    }
  },
  credentials: true,           // cookies cross-origin autorisés
  methods: ['GET', 'POST'],    // PUT/DELETE/PATCH non utilisés
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));

// Socket.io — même politique CORS
const io = new Server(httpServer, {
  cors: corsOptions,
  // Rejeter les connexions sans token valide
  allowRequest: (req, callback) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return callback('Non autorisé', false);
    callback(null, true);
  },
});
```

---

### 12.7 Authentification Socket.io

Chaque connexion Socket.io doit être authentifiée **avant** de pouvoir émettre ou recevoir des événements de jeu.

```typescript
// server/src/socket/middleware/socketAuth.ts

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth.token as string;
    if (!token) throw new Error('Token manquant');

    const payload = verifyAccessToken(token) as JwtPayload;
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: payload.sub },
      select: { id: true, username: true },
    });

    // Attacher l'utilisateur au socket — disponible dans tous les handlers
    socket.data.user = user;
    next();
  } catch {
    next(new Error('Authentification échouée'));
    // Le client reçoit un événement 'connect_error' avec le message
  }
});

// Côté client : envoi du token à la connexion
const socket = io('/pendu', {
  auth: { token: accessToken },
});

// Reconnexion automatique avec refresh du token si expiré
socket.on('connect_error', async (err) => {
  if (err.message === 'Authentification échouée') {
    const newToken = await refreshAccessToken();
    socket.auth = { token: newToken };
    socket.connect();
  }
});
```

---

### 12.8 Prévention des injections

#### SQL Injection
Prisma utilise des **requêtes paramétrées** par défaut — aucune concaténation de chaînes SQL possible.

```typescript
// ✅ Sûr — Prisma paramètre automatiquement
const user = await prisma.user.findUnique({
  where: { email: req.body.email }
});

// ❌ À ne jamais faire — requête brute non paramétrée
await prisma.$queryRaw`SELECT * FROM users WHERE email = '${req.body.email}'`;

// ✅ Si requête brute nécessaire — utiliser Prisma.sql
await prisma.$queryRaw(
  Prisma.sql`SELECT * FROM users WHERE email = ${req.body.email}`
);
```

#### XSS
```typescript
// Toute donnée utilisateur affichée dans le DOM passe par React
// qui échappe automatiquement les caractères HTML

// ❌ À ne jamais utiliser
<div dangerouslySetInnerHTML={{ __html: userInput }} />

// ✅ React échappe automatiquement
<div>{userInput}</div>

// Pour les usernames : validation stricte côté serveur
export const UsernameSchema = z.string()
  .min(2).max(20)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Caractères alphanumériques uniquement');
```

---

### 12.9 Sécurité Redis

```typescript
// server/src/db/redis.ts

export const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT),
  password: process.env.REDIS_PASSWORD, // toujours protégé par mot de passe
  tls: process.env.NODE_ENV === 'production' ? {} : undefined, // TLS en prod
  maxRetriesPerRequest: 3,
  lazyConnect: true,
});

// Convention de nommage des clés — évite les collisions entre jeux
// pendu:room:{roomId}
// loto:room:{roomId}
// bn:room:{roomId}       (bataille navale)
// auth:session:{userId}
// auth:revoked:{token}
// ratelimit:{ip}:{route}

// TTL obligatoire sur toutes les clés
// Toute clé créée sans TTL est un bug
async function setWithTTL(key: string, value: string, ttlSeconds: number) {
  if (ttlSeconds <= 0) throw new Error('TTL doit être positif');
  await redis.set(key, value, 'EX', ttlSeconds);
}
```

**Données sensibles dans Redis :**
Les mots du Pendu et les séquences de tirage du Loto sont stockés dans Redis. Ils ne doivent jamais apparaître dans les logs.

```typescript
// Éviter le logging des valeurs Redis en production
if (process.env.NODE_ENV !== 'production') {
  redis.on('command', (cmd) => console.debug('[Redis]', cmd.name, cmd.args[0]));
  // Seule la clé est loguée, pas la valeur
}
```

---

### 12.10 Gestion des secrets

```bash
# .env.example — committé dans Git (valeurs factices)
NODE_ENV=development
PORT=3001
CLIENT_URL=http://localhost:5173

DATABASE_URL=postgresql://user:password@localhost:5432/tesla_game
REDIS_URL=redis://:password@localhost:6379

JWT_SECRET=your-256-bit-secret-here
JWT_REFRESH_SECRET=another-256-bit-secret-here
SESSION_SECRET=yet-another-secret-here

ALLOWED_ORIGINS=http://localhost:5173
```

```bash
# .gitignore — jamais committer .env
.env
.env.local
.env.*.local
```

**En production — utiliser les secrets du PaaS :**
```
Railway / Render : Variables d'environnement dans le dashboard
GitHub Actions   : Secrets chiffrés dans Settings > Secrets
```

**Génération des secrets :**
```bash
# Générer un secret JWT 256 bits cryptographiquement sûr
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

### 12.11 Sécurité des dépendances

```json
// package.json — scripts de sécurité
{
  "scripts": {
    "audit":       "npm audit --audit-level=moderate",
    "audit:fix":   "npm audit fix",
    "outdated":    "npm outdated"
  }
}
```

**GitHub Actions — audit automatique hebdomadaire :**
```yaml
# .github/workflows/security.yml
name: Security Audit

on:
  schedule:
    - cron: '0 9 * * 1'  # chaque lundi à 9h
  push:
    paths: ['**/package.json', '**/package-lock.json']

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm audit --audit-level=moderate
      - run: npx better-npm-audit audit  # rapport plus lisible
```

**Dependabot — mises à jour automatiques :**
```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: npm
    directory: /apps/server
    schedule:
      interval: weekly
    open-pull-requests-limit: 5
  - package-ecosystem: npm
    directory: /apps/client
    schedule:
      interval: weekly
```

---

### 12.12 Logging & Détection d'anomalies

```typescript
// server/src/lib/logger.ts
import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: [
    'req.headers.authorization', // ne jamais logger les tokens
    'body.password',
    'body.token',
  ],
});

// Événements à loguer systématiquement
export const securityLogger = {
  loginFailed:        (ip: string, email: string) =>
    logger.warn({ ip, email }, 'LOGIN_FAILED'),
  loginSuccess:       (userId: string, ip: string) =>
    logger.info({ userId, ip }, 'LOGIN_SUCCESS'),
  rateLimitHit:       (ip: string, route: string) =>
    logger.warn({ ip, route }, 'RATE_LIMIT_HIT'),
  socketAbuse:        (socketId: string, event: string) =>
    logger.warn({ socketId, event }, 'SOCKET_ABUSE'),
  invalidGameAction:  (userId: string, action: string, reason: string) =>
    logger.warn({ userId, action, reason }, 'INVALID_GAME_ACTION'),
  suspiciousPayload:  (socketId: string, event: string) =>
    logger.error({ socketId, event }, 'SUSPICIOUS_PAYLOAD'),
};
```

**Détection d'anomalies — règles d'alerte :**

| Événement | Seuil | Action |
|-----------|-------|--------|
| `LOGIN_FAILED` | > 20 en 5 min depuis une IP | Bannissement IP temporaire (1h) |
| `RATE_LIMIT_HIT` | > 5 fois en 1 min pour un user | Notification + investigation |
| `SOCKET_ABUSE` | > 10 pour un socketId | Déconnexion forcée |
| `INVALID_GAME_ACTION` | > 50 pour un userId en 10 min | Suspension de compte temporaire |
| Erreurs 500 | > 10 en 1 min | Alerte PagerDuty / email |

```typescript
// Bannissement IP automatique après trop d'échecs de login
async function autobanIP(ip: string): Promise<void> {
  const key = `ban:ip:${ip}`;
  await redis.set(key, '1', 'EX', 3600); // ban 1h

  securityLogger.loginFailed(ip, 'AUTO_BAN_TRIGGERED');
}

// Vérification du ban au début de chaque requête
app.use(async (req, res, next) => {
  const banned = await redis.exists(`ban:ip:${req.ip}`);
  if (banned) return res.status(403).json({ error: 'Accès refusé' });
  next();
});
```

---

### 12.13 Récapitulatif des couches de protection

```
Requête entrante
       │
       ▼
┌─────────────────────────────────────────────┐
│  1. Nginx (TLS, rate limit réseau, DDoS)    │
└─────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────┐
│  2. Helmet (headers HTTP, CSP, HSTS)        │
└─────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────┐
│  3. CORS (origines autorisées uniquement)   │
└─────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────┐
│  4. Rate Limiting applicatif (Redis)        │
│     Global + par route + par user           │
└─────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────┐
│  5. Authentification JWT + vérification     │
│     blacklist refresh tokens                │
└─────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────┐
│  6. Validation Zod (schémas stricts)        │
└─────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────┐
│  7. Logique métier (Prisma paramétré,       │
│     état serveur, anti-triche jeux)         │
└─────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────┐
│  8. Logging sécurité + détection anomalies  │
└─────────────────────────────────────────────┘
```

