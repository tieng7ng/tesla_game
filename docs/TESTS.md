# Documentation des tests

## Types de tests en place

| Type | Framework | Dossier | Statut |
|------|-----------|---------|--------|
| Tests unitaires | Vitest | `apps/server/src/**/*.test.ts` | Présent |
| Tests E2E (end-to-end) | Playwright | `e2e/` | Présent |
| Tests d'intégration | — | — | Absent |

---

## Tests unitaires — Vitest

Les tests unitaires vérifient la logique métier du serveur en isolation, sans dépendances réseau réelles.  
Redis et le `RoomManager` sont mocké avec `vi.mock()`.

### Lancer les tests unitaires

```bash
# Depuis la racine
pnpm --filter @tesla-game/server test

# En mode watch
pnpm --filter @tesla-game/server test:watch
```

---

### `src/utils/battleship-validator.test.ts` — Validateur de flotte

#### `getShipCoordinates`

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 1 | Coordonnées horizontales | `x` incrémente, `y` fixe |
| 2 | Coordonnées verticales | `x` fixe, `y` incrémente |
| 3 | Navire de taille 1 | Retourne un seul point |
| 4 | Porte-avions horizontal (taille 5) | Les 5 cases consécutives sur l'axe X |
| 5 | Porte-avions vertical (taille 5) | Les 5 cases consécutives sur l'axe Y |

#### `validateFleet`

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 6 | Flotte valide | `{ valid: true }` |
| 7 | Nombre de navires incorrect | `valid: false` |
| 8 | Navire en doublon (carrier × 2, destroyer absent) | `valid: false` + message |
| 9 | Navire inconnu | `valid: false` |
| 10 | Hors limites horizontal (`x + size > 10`) | `valid: false`, message "dépasse" |
| 11 | Hors limites vertical (`y + size > 10`) | `valid: false`, message "dépasse" |
| 12 | Coordonnée négative | `valid: false` |
| 13 | Chevauchement de deux navires | `valid: false`, message "collision" |
| 14 | Navires bord-à-bord sans chevauchement | `{ valid: true }` |

---

### `src/rooms/LotoRoom.test.ts` — Salle Loto

#### `generateLotoGrid`

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 1 | Longueur de 15 | `grid.length === 15` |
| 2 | Bornes (1–90 inclus) | Chaque élément ∈ [1, 90] |
| 3 | Unicité | `new Set(grid).size === 15` |
| 4 | Tri croissant | Identique à `[...grid].sort()` |
| 5 | Aléatoire | 10 grilles générées → plus d'une valeur unique |

#### `checkLotoBingo`

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 6 | Room introuvable | `{ bingo: false, room: null }` |
| 7 | Room hors phase PLAYING | `{ bingo: false, room: null }` |
| 8 | Joueur absent de la room | `bingo: false` |
| 9 | Numéros manquants dans les tirages | `bingo: false`, `saveRoom` non appelé |
| 10 | Aucun numéro tiré | `bingo: false` |
| 11 | Tous les numéros tirés | `bingo: true` |
| 12 | Bingo valide → statut GAME_OVER | `room.status === 'GAME_OVER'` |
| 13 | Bingo valide → 100 points au vainqueur | `winner.score === 100` |
| 14 | Bingo valide → sauvegarde en Redis | `saveRoom` appelé une fois |

---

### `src/rooms/BatailleNavaleRoom.test.ts` — Salle Bataille Navale

#### `buildPublicState`

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 1 | Vue joueur — pas de `spectatorData` | `spectatorData === undefined` |
| 2 | `currentTurnUserId` en phase PLAYING | Correspond à `players[currentTurnIndex].userId` |
| 3 | `currentTurnUserId` hors PLAYING | `null` |
| 4 | Compteur de spectateurs | `spectatorCount === 1` après ajout |
| 5 | Vue spectateur pendant la partie | `spectatorData` présent avec `player1Id` et `player2Id` |
| 6 | Vue spectateur en WAITING | `spectatorData === undefined` |
| 7 | Shots envoyés/reçus du joueur | Tableaux corrects dans `myShotsSent` / `myShotsReceived` |

#### `fireShot`

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 8 | Room introuvable | `success: false, room: null` |
| 9 | Room hors phase PLAYING | `success: false` |
| 10 | Pas le tour du tireur | `success: false` |
| 11 | Case déjà tirée | `success: false` |
| 12 | Tir MISS (case vide) | `action.result === 'MISS'` |
| 13 | MISS → changement de tour | `currentTurnIndex === 1` |
| 14 | Tir HIT (touche un navire) | `action.result === 'HIT'` |
| 15 | HIT → tour inchangé (rejoue) | `currentTurnIndex === 0` |
| 16 | Tir SUNK (toutes les cases touchées) | `action.result === 'SUNK'`, `sunkShipId` défini |
| 17 | Victoire (17 hits totaux atteints) | `gameOver: true`, `room.status === 'GAME_OVER'` |
| 18 | Sauvegarde + rafraîchissement TTL | `saveRoom` et `refreshRoomTTL` appelés |
| 19 | Cohérence `shotsSent` / `shotsReceived` | Les tableaux des deux joueurs sont mis à jour |

---

### `src/socket/rate-limit.test.ts` — Limiteur de débit

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 1 | `socket.user` absent | `false` immédiat, Redis non consulté |
| 2 | Compteur sous la limite | `true`, pas d'événement `error` |
| 3 | Compteur égal à la limite | `true` (condition `> limit`, non `>=`) |
| 4 | Compteur au-dessus de la limite | `false`, `socket.emit('error', { code: 'RATE_LIMITED' })` |
| 5 | Message d'erreur contient le nom de l'événement | Présence du nom dans `message` |
| 6 | Clé Redis construite correctement | `rl:socket:{userId}:{eventName}` |
| 7 | Fenêtre temporelle correcte | `expire()` appelé avec `windowSec` |
| 8 | Valeurs par défaut (limit=10, window=10s) | `true` pour un compteur à 1 |

### Récapitulatif unitaires

| Fichier | Suite (`describe`) | Tests |
|---------|--------------------|-------|
| `battleship-validator.test.ts` | `getShipCoordinates` | 5 |
| `battleship-validator.test.ts` | `validateFleet` | 9 |
| `LotoRoom.test.ts` | `generateLotoGrid` | 5 |
| `LotoRoom.test.ts` | `checkLotoBingo` | 9 |
| `BatailleNavaleRoom.test.ts` | `buildPublicState` | 7 |
| `BatailleNavaleRoom.test.ts` | `fireShot` | 12 |
| `rate-limit.test.ts` | `checkSocketRateLimit` | 8 |
| **Total** | | **55** |

---

## Tests E2E — Playwright

Les tests E2E simulent un utilisateur réel dans un navigateur Chromium.  
Ils nécessitent que le serveur de dev tourne (démarré automatiquement par Playwright si besoin).

### Lancer les tests E2E

```bash
# Tous les tests
pnpm exec playwright test

# Un fichier spécifique
pnpm exec playwright test e2e/auth.spec.ts

# Interface graphique
pnpm exec playwright test --ui

# Rapport HTML du dernier run
pnpm exec playwright show-report
```

---

### `e2e/auth.spec.ts` — Authentification & Lobby

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 1 | Inscription, connexion, lobby, déconnexion | Formulaire `/register` → `/lobby` → `.user-badge` avec username → déconnexion → `/login` |

---

### `e2e/pendu.spec.ts` — Pendu Game Flow

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 1 | Deux joueurs peuvent jouer au pendu | Création de room → joueur rejoint → démarrage → `.turn-indicator` hors état d'attente |
| 2 | Le joueur actif peut cliquer une lettre et voir le feedback | Badge `status-badge--my-turn` → clic sur `#key-Z` → bouton désactivé → `.guess-feedback` visible |
| 3 | La partie se termine après avoir essayé toutes les lettres | Boucle A→Z sur les deux pages (tour par tour, modale de round cliquée) → `.game-over-panel` ou `.modal-overlay` visible |

**Sélecteurs :** `#tab-create`, `#btn-create-room`, `.room-code-display`, `.players-list`, `.turn-indicator`, `.status-badge--my-turn`, `#key-{LETTER}`, `.guess-feedback`, `#btn-next-round`, `.game-over-panel`, `.modal-overlay`

---

### `e2e/loto.spec.ts` — Loto Game Flow

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 1 | Deux joueurs peuvent jouer au loto | Création mode MANUAL → joueur rejoint → démarrage → tirage → "Numéro tiré" visible |
| 2 | Un joueur peut marquer manuellement un numéro | Tirage → `button[title="Cliquez pour cocher"]` actif → clic → `button[title="Coché"]` visible |
| 3 | Un 3e utilisateur rejoint en tant que spectateur | Rejoint une partie en cours → "Vue Spectateur" visible → bouton BINGO absent → `.spectator-badge` visible pour les joueurs |

**Sélecteurs :** `#tab-create`, `#loto-mode`, `#btn-create-loto`, `.room-code-display`, `#btn-start-game`, `.turn-indicator`, `button[title="Cliquez pour cocher"]`, `button[title="Coché"]`, `.spectator-badge`

---

### `e2e/battleship.spec.ts` — Battleship Game Flow

| # | Test | Ce qui est vérifié |
|---|------|--------------------|
| 1 | Deux joueurs voient l'écran de placement | Création → joueur rejoint → `.turn-indicator` contient "Placement" → `h3 "Placement de votre flotte"` visible |
| 2 | Les deux joueurs placent leur flotte et confirment | `placeFullFleet()` sur les deux pages → `button "Flotte prête"` actif → clic → `.status-badge--my-turn` ou `.status-badge--playing` visible |
| 3 | Un 3e utilisateur rejoint en spectateur pendant PLAYING | Flottes placées et confirmées → spectateur rejoint → "Vue Drone" visible → `.spectator-badge` côté joueurs |

**Sélecteurs :** `#tab-create`, `#btn-create-bataille`, `.room-code-display`, `.turn-indicator`, `h3:has-text("Placement de votre flotte")`, `button:has-text("Flotte prête")`, `.status-badge--my-turn`, `.status-badge--playing`, `.spectator-badge`

### Récapitulatif E2E

| Fichier | Suite (`describe`) | Tests |
|---------|--------------------|-------|
| `auth.spec.ts` | Authentification & Lobby | 1 |
| `pendu.spec.ts` | Pendu Game Flow | 3 |
| `loto.spec.ts` | Loto Game Flow | 3 |
| `battleship.spec.ts` | Battleship Game Flow | 3 |
| **Total** | | **10** |

---

## Configuration Playwright (`playwright.config.ts`)

| Paramètre | Valeur | Raison |
|-----------|--------|--------|
| `testDir` | `./e2e` | Dossier source des specs |
| `fullyParallel` | `false` | Tests séquentiels |
| `workers` | `1` | Évite les collisions de ports WebSocket |
| `retries` | `2` en CI, `0` en local | Stabilité CI |
| `baseURL` | `http://localhost:5173` | URL du serveur de dev Vite |
| `reuseExistingServer` | `true` | Ne redémarre pas si le dev server tourne déjà |
| `reporter` | `html` | Rapport consultable via `playwright show-report` |

---

## Tests d'intégration

Aucun test d'intégration n'existe à ce jour.

Périmètre recommandé :

| Scénario | Description |
|----------|-------------|
| Cycle Pendu complet via WebSocket | Créer room → rejoindre → démarrer → deviner lettres → fin de partie, sans passer par le navigateur |
| Cycle Loto complet via WebSocket | Tirer tous les numéros → annoncer Bingo → vérifier scores en base |
| Cycle Bataille Navale via WebSocket | Placer flotte → tirer jusqu'à victoire → vérifier scores en base |
| Rejoindre en spectateur (WebSocket) | Rejoindre une partie en cours → recevoir état avec délai `emittedAt` |
| Rate limiting (WebSocket) | Émettre au-delà de la limite → recevoir `RATE_LIMITED` |
