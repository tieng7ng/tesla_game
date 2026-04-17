# Diagrammes d'Architecture — Application Web de Jeux

> Pendu · Loto · Bataille Navale  
> Date : 2026-04-16

---

## 1. Vue d'Ensemble — Topologie du Système

```
╔══════════════════════════════════════════════════════════════════════════════════╗
║                              CLIENTS  (Navigateurs / PWA)                       ║
║                                                                                  ║
║  ┌───────────────┐  ┌───────────────┐  ┌───────────────┐  ┌───────────────┐   ║
║  │   Joueur      │  │   Joueur      │  │  Spectateur   │  │     Hôte      │   ║
║  │               │  │               │  │               │  │               │   ║
║  │  React 18     │  │  React 18     │  │  React 18     │  │  React 18     │   ║
║  │  Zustand      │  │  Zustand      │  │  Zustand      │  │  Zustand      │   ║
║  │  Tailwind CSS │  │  Tailwind CSS │  │  Tailwind CSS │  │  Tailwind CSS │   ║
║  │  Socket.io    │  │  Socket.io    │  │  Socket.io    │  │  Socket.io    │   ║
║  │  (client)     │  │  (client)     │  │  (client)     │  │  (client)     │   ║
║  └───────┬───────┘  └───────┬───────┘  └───────┬───────┘  └───────┬───────┘   ║
╚══════════╪═══════════════════╪═══════════════════╪═══════════════════╪══════════╝
           │                   │                   │                   │
           └───────────────────┴───────────────────┴───────────────────┘
                                         │
                               HTTPS / WSS (TLS)
                                         │
                    ╔════════════════════▼════════════════════╗
                    ║           NGINX  (Reverse Proxy)        ║
                    ║      Load Balancing  ·  SSL/TLS         ║
                    ║      Sticky sessions (Socket.io)        ║
                    ╚══════════════╤═════════════╤════════════╝
                                   │             │
                    ┌──────────────▼──┐       ┌──▼──────────────┐
                    │  Node.js  Inst A│       │  Node.js  Inst B│
                    │  Express 5      │       │  Express 5      │
                    │  Socket.io 4    │       │  Socket.io 4    │
                    │  Port 3001      │       │  Port 3001      │
                    └────────┬────────┘       └────────┬────────┘
                             │                          │
                             └──────────┬───────────────┘
                                        │  pub / sub
                    ╔═══════════════════▼═════════════════════╗
                    ║                 REDIS                   ║
                    ║  • Redis Adapter  (@socket.io/redis)    ║
                    ║  • État des rooms  (pendu / loto / bn)  ║
                    ║  • Lobby BN       (bn:lobby)            ║
                    ║  • Verrous        (lock:loto:*)         ║
                    ║  • Rate limiting  (socket:ratelimit:*)  ║
                    ║  • Sessions       (express-session)     ║
                    ╚═════════════════════════════════════════╝

                    ╔═════════════════════════════════════════╗
                    ║             POSTGRESQL                  ║
                    ║  • Users · GameRooms · RoomPlayers      ║
                    ║  • Scores · Historique                  ║
                    ║  (Prisma ORM — migrations versionées)   ║
                    ╚═════════════════════════════════════════╝
```

---

## 2. Architecture Interne du Serveur

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         SERVER  (Node.js / Express 5)                       │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                         MIDDLEWARE PIPELINE                          │   │
│  │                                                                      │   │
│  │  Requêtes HTTP ──► Helmet ──► CORS strict ──► Rate Limit ──► Auth  │   │
│  │  Sockets      ──► JWT Auth ──► Rate Limit Socket ──► Namespace     │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│  ┌───────────────────────────────────────────────────────────────────┐     │
│  │                       REST API  (/api/*)                           │     │
│  │                                                                    │     │
│  │  POST /api/auth/register   POST /api/auth/login                   │     │
│  │  POST /api/auth/refresh    GET  /api/scores                       │     │
│  └───────────────────────────────────────────────────────────────────┘     │
│                                                                              │
│  ┌───────────────────────────────────────────────────────────────────┐     │
│  │                    SOCKET.IO  NAMESPACES                           │     │
│  │                                                                    │     │
│  │  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐  │     │
│  │  │   /pendu        │  │   /loto          │  │/bataille-navale │  │     │
│  │  │                 │  │                  │  │                 │  │     │
│  │  │ PenduRoom       │  │ LotoRoom         │  │BatailleNavale   │  │     │
│  │  │ ─ create()      │  │ ─ create()       │  │Room             │  │     │
│  │  │ ─ guess()       │  │ ─ drawNext()     │  │ ─ create()      │  │     │
│  │  │ ─ updatePlayer  │  │ ─ drawNextBy     │  │ ─ placeShips()  │  │     │
│  │  │   Socket()      │  │   Server()       │  │ ─ updateSocket()│  │     │
│  │  │                 │  │ ─ validateAnn.() │  │                 │  │     │
│  │  │ Modes :         │  │ ─ updateHost     │  │ GameEngine      │  │     │
│  │  │ • coop          │  │   Socket()       │  │ ─ validateGrid()│  │     │
│  │  │ • competitive   │  │                  │  │   (formes+cont.)│  │     │
│  │  │ • turn_by_turn  │  │ Modes :          │  │ ─ processShot() │  │     │
│  │  │                 │  │ • classique      │  │ ─ checkSunk()   │  │     │
│  │  │ Spectateur :    │  │ • speed          │  │   (floodFill)   │  │     │
│  │  │ timestamp +     │  │                  │  │                 │  │     │
│  │  │ délai client    │  │ Speed Loop :     │  │ RoomManager     │  │     │
│  │  └─────────────────┘  │ setInterval(3s)  │  │ ─ joinLobby()   │  │     │
│  │                        │ côté serveur     │  │   (Redis)       │  │     │
│  │                        └─────────────────┘  └─────────────────┘  │     │
│  └───────────────────────────────────────────────────────────────────┘     │
│                                                                              │
│  ┌───────────────────────────────────────────────────────────────────┐     │
│  │                  COUCHE PERSISTANCE                                │     │
│  │                                                                    │     │
│  │  Redis (ioredis)          │  PostgreSQL (Prisma)                   │     │
│  │  ─ État rooms (JSON)      │  ─ User                               │     │
│  │  ─ TTL auto (2h)          │  ─ GameRoom  (enum GameMode)          │     │
│  │  ─ Verrous NX/EX          │  ─ RoomPlayer  (@@unique)             │     │
│  │  ─ Pub/sub Adapter        │  ─ Score  (@@index userId+playedAt)   │     │
│  └───────────────────────────────────────────────────────────────────┘     │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Flux Temps Réel — Cycle de Vie d'une Partie

```
   CLIENT HÔTE          SERVEUR (Socket.io)           REDIS               AUTRES CLIENTS
        │                       │                        │                       │
        │── create_room ────────►│                        │                       │
        │                       │── SET loto:room:{id} ──►│                       │
        │◄── room_created ───────│                        │                       │
        │                       │                        │                       │
        │                       │◄─── join_room ──────────────────────────────── │
        │                       │── SET (add player) ────►│                       │
        │◄── player_joined ──────│──── player_joined ──────────────────────────►  │
        │                       │                        │                       │
        │── start_game ─────────►│                        │                       │
        │                       │── GET room state ──────►│                       │
        │                       │◄── state ───────────────│                       │
        │                       │── SET (status=playing) ─►│                      │
        │◄── your_card ──────────│──── your_card ───────────────────────────────►  │
        │                       │                        │                       │
        │    ┌──────────────────────────────────────────────────────────────┐    │
        │    │         MODE CLASSIQUE           │      MODE SPEED            │    │
        │    │                                  │                            │    │
        │── draw_next ──────────►│              │  setInterval(3s) serveur  │    │
        │                       │── SET NX lock ►│  ──────────────────────── │    │
        │                       │── drawNext() ──►│  drawNextByServer()      │    │
        │                       │── DEL lock ────►│                           │    │
        │    └──────────────────────────────────────────────────────────────┘    │
        │                       │                        │                       │
        │◄── number_drawn: 42 ──│──── number_drawn: 42 ──────────────────────►   │
        │                       │                        │                       │
        │── announce_quine ─────►│                        │                       │
        │                       │── GET room state ──────►│                       │
        │                       │  valide carton J1       │                       │
        │◄── quine_valid ────────│──── quine_valid ─────────────────────────────► │
        │                       │                        │                       │

   ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ SPECTATEUR ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─

   SPECTATEUR             SERVEUR                                    SPECTATEUR
        │                   │                                            │
        │── join_room ──────►│  (role: spectator)                        │
        │                   │── GET room state ─────────────────────     │
        │◄── game_state ─────│  { ..state, emittedAt: Date.now() }       │
        │  [délai client     │                                            │
        │   = max(0,         │                                            │
        │   emittedAt+3000   │  Chaque event de jeu est broadcasté       │
        │   - Date.now())]   │  immédiatement avec emittedAt.            │
        │                   │  Le client calcule son propre délai.       │
        │◄── guess_result ───│  { ...payload, emittedAt }  ─────────────►│
        │  setTimeout(delay) │                                            │
        │  apply(payload)    │                                            │
```

---

## 4. Modèle de Données

```
┌──────────────────────────────────────────────────────────────────────────┐
│                          POSTGRESQL  (Prisma)                            │
│                                                                          │
│  ┌─────────────────┐          ┌──────────────────────────────────────┐  │
│  │      User       │          │              GameRoom                │  │
│  │─────────────────│          │──────────────────────────────────────│  │
│  │ id  (cuid)  PK  │◄──────── │ id        (cuid)   PK               │  │
│  │ email    UNIQUE │  hostId  │ code      UNIQUE  (ex: ABC123)       │  │
│  │ username        │          │ game      GameType  ENUM             │  │
│  │ createdAt       │          │ mode      GameMode  ENUM  ◄──[F1]   │  │
│  └────────┬────────┘          │ status    RoomStatus                 │  │
│           │                   │ hostId    FK → User                  │  │
│           │                   │ createdAt / finishedAt               │  │
│           │                   │ @@index([status])        ◄──[F1]    │  │
│           │                   └───────────────┬──────────────────────┘  │
│           │                                   │                          │
│           │    ┌──────────────────────────────┤                          │
│           │    │                              │                          │
│           │    ▼                              ▼                          │
│  ┌────────────────────┐          ┌────────────────────────┐             │
│  │    RoomPlayer      │          │         Score          │             │
│  │────────────────────│          │────────────────────────│             │
│  │ id       PK        │          │ id        PK           │             │
│  │ roomId   FK        │          │ userId    FK → User    │             │
│  │ userId   FK        │          │ roomId    FK → GameRoom│             │
│  │ result   Result?   │          │ game      GameType     │             │
│  │ metadata Json?     │          │ result    Result       │             │
│  │ @@unique(roomId,   │          │ points    Int          │             │
│  │          userId)   │          │ playedAt               │             │
│  │  ◄──[F1]           │          │ @@index([userId,       │             │
│  └────────────────────┘          │          playedAt])    │             │
│                                  │  ◄──[F1]               │             │
│                                  └────────────────────────┘             │
│                                                                          │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │  ENUMS                                                           │   │
│  │  GameType   : PENDU · LOTO · BATAILLE_NAVALE                    │   │
│  │  GameMode   : COOP · COMPETITIVE · TURN_BY_TURN · CLASSIQUE · SPEED │
│  │  RoomStatus : WAITING · PLAYING · FINISHED                      │   │
│  │  Result     : WIN · LOSE · DRAW                                 │   │
│  └─────────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────┐
│                             REDIS  (ioredis)                             │
│                                                                          │
│  Clé                          │ Type   │ TTL  │ Contenu                  │
│  ─────────────────────────────┼────────┼──────┼───────────────────────  │
│  pendu:room:{roomId}          │ String │  1h  │ PenduRoomState (JSON)   │
│  loto:room:{roomId}           │ String │  2h  │ LotoRoomState  (JSON)   │
│  bn:room:{roomId}             │ String │  2h  │ BNRoomState    (JSON)   │
│  bn:lobby                     │ String │  5m  │ Joueur en attente       │
│  lock:loto:{roomId}           │ String │  5s  │ Verrou NX (anti race)   │
│  socket:ratelimit:{id}:{evt}  │ String │  ~1s │ Compteur par événement  │
│  sess:{sessionId}             │ String │  1h  │ Session express (Pendu) │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 5. Sécurité — Couches de Protection

```
                    ┌───────────────────────────────────┐
  Requête entrante  │           NGINX                   │
  ──────────────────►  • HTTPS obligatoire (TLS 1.3)   │
                    │  • Headers sécurité (HSTS)        │
                    └────────────────┬──────────────────┘
                                     │
                    ┌────────────────▼──────────────────┐
                    │         EXPRESS MIDDLEWARE        │
                    │  • Helmet  (CSP, X-Frame…)        │
                    │  • CORS strict (liste blanche)    │
                    │  • Rate limiting REST (express-rl)│
                    └────────────────┬──────────────────┘
                                     │
                    ┌────────────────▼──────────────────┐
                    │           AUTH JWT                │
                    │  • Access token   15 min          │
                    │  • Refresh token  7 jours         │
                    │  • Rotation à chaque refresh      │
                    │  • Vérification sur chaque socket │
                    └────────────────┬──────────────────┘
                                     │
                    ┌────────────────▼──────────────────┐
                    │       SOCKET.IO MIDDLEWARE        │
                    │  • Rate limit par event + userId  │
                    │    (Redis : SET EX, compteur)     │
                    │  • Validation Zod sur tout        │
                    │    payload entrant                │
                    │  • trackSocketAbuse() si rejet    │
                    └────────────────┬──────────────────┘
                                     │
                    ┌────────────────▼──────────────────┐
                    │         ANTI-TRICHE               │
                    │  Pendu  : mot stocké Redis seul   │
                    │  Loto   : séquence privée Redis   │
                    │  BN     : grilles jamais croisées │
                    │  Serveur autoritaire sur tout     │
                    └───────────────────────────────────┘
```
