# Audit Lead Tech — Proposition d'Architecture Game Zone

## Résumé Exécutif
Le document `ARCHITECTURE_PROPOSAL.md` est exceptionnellement détaillé et présente une architecture globale très solide pour un MVP avancé. Mêler Node.js, Socket.io et Redis est classique et très pertinent pour ce type de besoin (temps réel partagé). De plus, les considérations de sécurité, la validation Zod stricte, et les propositions d'UX "mobile-first" montrent une excellente compréhension produit.

Cependant, à travers ma lecture critique en tant que Lead Tech, j'ai repéré plusieurs défauts de conception (notamment sur le scaling horizontal) qui risquent de bloquer la viabilité en production.

---

## 🟢 Points Forts Validés

1. **Choix de la Stack** : L'utilisation d'un Monorepo (pnpm) partageant les schémas définis en Zod entre le Front (React) et le Back (Node) va éviter une majorité de bugs d'intégration inhérents aux applications temps réel.
2. **Couche de Sécurité** : 
   - Modèle anti-triche intelligent ("serveur autoritaire").
   - Le système de Rate Limiting spécifique aux sockets `[socket:ratelimit:{id}:{event}]` est incontournable mais souvent oublié ou ignoré dans les projets de ce type. C'est un excellent point.
   - Les choix sur le JWT (Refresh court) sont sécurisants.
3. **UX et Asymétrie Spectateur** : Le mécanisme asymétrique des spectateurs (delay de 3s avec visions dédiées) est très prometteur et apporte une belle rétention.

---

## 🔴 Failles Critiques (À corriger impérativement)

### 1. Incohérence "In-Memory" sur Bataille Navale
- **Le problème** : Dans votre document, les jeux "Pendu" et "Loto" sont gérés proprement en enregistrant dynamiquement l'état `RoomState` sur Redis. Inversement, la **Bataille Navale** (partie 4) utilise une `Map` JavaScript statique `private games = new Map<string, BatailleNavaleGame>();` et un stockage d'état local via constructeur.
- **Le risque** : Si le serveur Node plante, toutes les parties s'effacent. Plus grave encore, si vous déployez deux instances Node.js derrière un Load Balancer (Railway/Render scale-out), le matchmaking et les tirs échoueront car chaque instance aura sa propre `Map` isolée.
- **La solution** : Sérialisez entièrement `BatailleNavaleState` (incluant les deux grilles json) sur **Redis** via `JSON.stringify()`, de la même manière que vous l'avez structuré pour `PenduRoom`.

### 2. Absence totale de l'Adapter Redis Socket.io
- **Le problème** : L'architecture stipule des namespaces isolés, et un cluster multi-instances.
- **Le risque** : Sans l'Adapter, un message Socket.io émis via `ns.to(roomId).emit(...)` ne parviendra qu'aux clients branchés sur ce nœud serveur spécifique. Les joueurs sur un nœud B n'entendront rien.
- **La solution** : Il manque l'enregistrement de l'Adapter Redis pour Socket.io dans `app.ts` (`const pubClient = redis.duplicate() ... io.adapter(createAdapter(pubClient, subClient))`).

### 3. Contrôle du Game Loop "Loto" Client-Side
- **Le problème** : Le système repose sur des pings HTTP/Socket du Host (`draw_next`) pour tirer un numéro. En mode classique, c'est acceptable. Par contre, dans le **Mode Speed** (un tirage auto toutes les 3s), s'en remettre au client "Host" pose un souci massif.
- **Le risque** : Si l'Hôte réduit l'appli sur son téléphone, iOS met Safari en veille (Throttle) et la partie est figée pour tout le monde ou ralentit de façon chaotique.
- **La solution** : Pour les parties chronométrées / auto, c'est la "Server Room" (un Worker ou un timeout récurrent serveur) qui doit cracher les numéros à cadence fixe, en se moquant des déconnexions du client Hôte. Le Game Loop doit être piloté par le serveur.

### 4. Fuite de Mémoire Potentielle : Le délai Spectateurs
- **Le problème** : Le délai des 3s est régi par `setTimeout(() => { io.emit(...) }, 3000)` à chaque action de joueur...
- **Le risque** : Si des milliers d'actions ont lieu avec des spectateurs branchés, la RAM du serveur Node.js va se gonfler de promesses `setTimeout` et pointera sur des lambdas isolées ou des `io` périmés (risque de fuite de référence).
- **La solution** : Mettre en place un file de traitement (Queue bufferisée) ou bien stocker le timestamp de chaque action sur la Room State redis. Les clients spectateurs ayant un retard de 3s programmé côté Front demanderont d'afficher visuellement un snapshot du passé (le fameux snapshot extrapolation pattern), réduisant infiniment la charge CPU côté back.

---

## 🟡 Optimisations Technologiques & Projets

1. **Renouvellement de l'Access Token (15min)**
   Les sessions "Socket.io" maintiennent une longue connexion TCP. Les jetons "Access Token" qui meurent en 15 minutes peuvent causer des dysfonctionnements sur les longues parties (tournoi de Battleship) s'ils ne sont pas silencieusement rafraîchis et injectés dans l'handshake. Soyez sûr de bien implémenter une logique d'interception 401 ou de push `token_refresh` pour préserver le flux TCP actif.
   
2. **Nettoyage Automatique DB (Pruning)**
   Les scores (`Score` et `RoomPlayer`) finiront par faire des millions de rows. Implémentez un index optimisé, et demandez-vous s'il y a utilité à préserver éternellement les snapshots `metadata` (grilles batailles) pour les parties vieilles de plus de X mois, afin de conserver votre base PostgreSQL économique !

## Conclusion
Excellente base et très beau potentiel. Je valide globalement à plus de 90%. Corrigez juste la dépendance de l'état en mémoire sur _Bataille Navale_ pour passer au full stateless avec "Single Source of Truth sur Redis", configurez le socket IO pub/sub et planifiez un dev sécurisé pour les workers de boucle de jeu automatiques. Good job !

---

## Retour Architecte — Analyse Complémentaire

> Date : 2026-04-16  
> Périmètre : relecture complète des sections 1 à 12 de `ARCHITECTURE_PROPOSAL.md`

---

### Points forts confirmés

- **Anti-triche** : le mot (Pendu) et la séquence de tirage (Loto) ne quittent jamais le serveur — principe correctement appliqué et justifié dans les deux implémentations
- **Namespaces Socket.io** dédiés par jeu (`/pendu`, `/loto`, `/bataille-navale`) — bonne séparation des responsabilités, cohérent avec les wireframes UX
- **Package `shared`** avec schémas Zod partagés front/back — élimine les désynchronisations de types entre client et serveur
- **Mode spectateur différencié** : délai 3s anti-triche, pas de mot révélé au Pendu, flottes complètes visibles en Bataille Navale — logique propre et cohérente par jeu
- **Wireframes ASCII** : efficaces pour la communication d'équipe, pas besoin d'outil externe

---

### Problèmes critiques

#### [C1] Race condition dans `LotoRoom.drawNext`

**Fichier :** `server/src/socket/loto/LotoRoom.ts`

```typescript
static async drawNext(roomId: string, socketId: string) {
  const state = await LotoRoom.load(roomId);  // lecture
  const number = state.drawSequence[state.drawnIndex++];
  await redis.set(`loto:room:${roomId}`, JSON.stringify(state)); // écriture
}
```

Si deux événements `draw_next` arrivent simultanément (double tap, lag réseau), les deux opérations lisent le même `drawnIndex` et le même numéro est tiré deux fois. Ce problème est lié au point soulevé sur le Game Loop ci-dessus — si le tirage est piloté côté serveur (correction recommandée), ce risque disparaît naturellement.

**Correction recommandée** : verrou Redis `SET NX` ou script Lua atomique.

```typescript
// Verrou Redis (SET NX avec TTL court)
const lockKey = `lock:loto:${roomId}`;
const acquired = await redis.set(lockKey, '1', 'NX', 'EX', 5);
if (!acquired) throw new Error('Tirage déjà en cours');
try {
  // ... logique drawNext ...
} finally {
  await redis.del(lockKey);
}
```

---

#### [C2] `validateGrid` insuffisante — vecteur de triche

**Fichier :** `server/src/socket/bataille-navale/GameEngine.ts`

```typescript
private validateGrid(grid: Grid): boolean {
  const shipCells = grid.flat().filter((c) => c === 'ship').length;
  return shipCells === 17; // 5+4+3+3+2 cellules standard
}
```

Compter 17 cellules ne suffit pas. Un joueur malveillant peut envoyer 17 bateaux d'une seule case ou une ligne de 17 cellules contiguës. La validation doit vérifier les formes, la contiguïté et l'absence de chevauchement.

```typescript
private validateGrid(grid: Grid): boolean {
  const FLEET = [5, 4, 3, 3, 2];
  const visited = Array.from({ length: 10 }, () => Array(10).fill(false));
  const foundSizes: number[] = [];

  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 10; x++) {
      if (grid[y][x] === 'ship' && !visited[y][x]) {
        const size = this.measureShip(grid, visited, x, y);
        if (size === 0) return false; // forme invalide
        foundSizes.push(size);
      }
    }
  }
  return JSON.stringify(foundSizes.sort()) === JSON.stringify(FLEET.sort());
}
```

---

### Problèmes de haute priorité

#### [H1] `hostSocketId` invalide après reconnexion

**Fichiers :** `server/src/socket/loto/LotoRoom.ts` et `server/src/socket/pendu/PenduRoom.ts`

Le `socketId` change à chaque reconnexion WebSocket. L'hôte Loto ne peut plus tirer, et le `turnOrder` Pendu pointe vers des sockets inexistants.

**Correction** : identifier l'hôte et les joueurs par `userId` (stable, issu du JWT), mettre à jour le `socketId` actif à chaque reconnexion.

```typescript
interface LotoRoomState {
  hostUserId: string;   // stable
  hostSocketId: string; // volatile, mis à jour à la reconnexion
}

socket.on('reconnect_room', async ({ roomId }) => {
  const state = await LotoRoom.load(roomId);
  if (state.hostUserId === socket.data.user.id) {
    state.hostSocketId = socket.id;
    await LotoRoom.save(roomId, state);
  }
});
```

---

#### [H2] Deux implémentations Pendu coexistent sans transition documentée

Le document présente côte à côte `PenduService` (REST, `req.session.id`) et `PenduRoom` (Socket.io, `roomId`) sans expliquer lequel s'applique. `PenduRoom` rend `PenduService` obsolète dès lors que tous les jeux sont multijoueur. Il faut trancher : supprimer `PenduService` ou le cantonner explicitement au mode solo si ce mode est conservé.

---

#### [H3] `place_ships` reçoit `{ grid: any }` sans validation Zod

**Fichier :** `server/src/socket/bataille-navale/events.ts`

```typescript
socket.on('place_ships', ({ grid }: { grid: any }) => {
  const success = game.placeShips(socket.id, grid); // payload non contrôlé
```

Le `PlaceShipsSchema` défini dans `packages/shared/schemas/bataille-navale.schema.ts` doit être appliqué ici, comme sur tous les autres événements Socket.io.

```typescript
socket.on('place_ships', (payload: unknown) => {
  const result = PlaceShipsSchema.safeParse(payload);
  if (!result.success) {
    socket.emit('validation_error', { event: 'place_ships' });
    trackSocketAbuse(socket.id);
    return;
  }
  game.placeShips(socket.id, result.data.grid);
});
```

---

#### [H4] Incohérence CORS entre `app.ts` et la section sécurité

**Fichier :** `server/src/app.ts`

```typescript
const io = new Server(httpServer, {
  cors: { origin: process.env.CLIENT_URL, credentials: true }, // config basique
});
```

Le middleware CORS strict défini en section 12.6 (validation d'origine, blocage sans `origin` en production, liste blanche) n'est jamais branché dans `app.ts`. Remplacer la config inline par le `corsOptions` de la section 12.6.

---

### Problèmes de priorité moyenne

#### [M1] `checkSunk` retourne toujours `false`

**Fichier :** `server/src/socket/bataille-navale/GameEngine.ts`

```typescript
private checkSunk(grid: Grid): boolean {
  return false; // Simplification
}
```

Ce résultat est inclus dans le payload `fire_result`. Le replay (section 11.6) et la heatmap (section 11.7) reposent dessus. À implémenter avant ces fonctionnalités.

---

#### [M2] Le tour avance sur une lettre déjà proposée (Pendu)

**Fichier :** `server/src/socket/pendu/PenduRoom.ts`

```typescript
if (!state.guessed.includes(L)) { state.guessed.push(L); }
// Tour avancé même si lettre déjà proposée
state.currentTurnIndex = (state.currentTurnIndex + 1) % state.turnOrder.length;
```

Retourner `ALREADY_GUESSED` et ne pas consommer le tour dans ce cas.

---

#### [M3] Mode compétitif Pendu — logique de tour incorrecte

La section 3 définit le mode compétitif comme "chacun joue le même mot **simultanément**", mais la logique applique quand même un `turnOrder`. En mode compétitif, les joueurs doivent proposer des lettres librement et indépendamment, chacun avec son propre compteur d'erreurs, sans tour imposé.

---

### Problèmes de faible priorité

#### [F1] Schéma Prisma — trois corrections

```prisma
// 1. Remplacer String par enum
enum GameMode { COOP COMPETITIVE TURN_BY_TURN CLASSIQUE SPEED }
model GameRoom { mode GameMode }

// 2. Unicité manquante
model RoomPlayer { @@unique([roomId, userId]) }

// 3. Index manquants
model Score     { @@index([userId, playedAt]) }
model GameRoom  { @@index([status]) }
```

---

#### [F2] Score et RoomPlayer — chevauchement non justifié

Les deux modèles stockent des résultats par joueur et par partie sans distinction documentée. À clarifier ou fusionner.

---

#### [F3] Wireframes mobile — libellés "Solo" obsolètes

Section 10.2 affiche encore `"Solo · Mot à deviner"` et `"Solo · Carton aléat."` alors que tous les jeux sont désormais multijoueur.

---

#### [F4] Mode tournoi Loto non architecturé

Mentionné dans le tableau des modes (section 5) sans aucune architecture associée. À documenter ou retirer du scope.

---

### Tableau de synthèse

| Ref | Priorité | Fichier concerné | Description |
|-----|----------|-----------------|-------------|
| C1 | **Critique** | `LotoRoom.ts` | Race condition sur `drawNext` |
| C2 | **Critique** | `GameEngine.ts` | `validateGrid` ne vérifie pas les formes des bateaux |
| H1 | **Haute** | `LotoRoom.ts`, `PenduRoom.ts` | `socketId` invalide après reconnexion |
| H2 | **Haute** | Section 3 | `PenduService` et `PenduRoom` coexistent sans transition |
| H3 | **Haute** | `events.ts` (BN) | `place_ships` sans validation Zod |
| H4 | **Haute** | `app.ts` | CORS strict non branché en production |
| M1 | **Moyenne** | `GameEngine.ts` | `checkSunk` retourne toujours `false` |
| M2 | **Moyenne** | `PenduRoom.ts` | Tour consommé sur lettre déjà proposée |
| M3 | **Moyenne** | `PenduRoom.ts` | Mode compétitif applique un `turnOrder` |
| F1 | **Faible** | `schema.prisma` | `mode` String libre, unicité et index manquants |
| F2 | **Faible** | `schema.prisma` | Chevauchement `Score` / `RoomPlayer` |
| F3 | **Faible** | Section 10.2 | Libellés "Solo" obsolètes |
| F4 | **Faible** | Section 5 | Mode tournoi Loto non architecturé |
