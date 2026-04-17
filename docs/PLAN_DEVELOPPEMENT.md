# Architecture de Développement — Application Web de Jeux

> Pendu · Loto · Bataille Navale  
> Date : 2026-04-16

---

## Vue d'Ensemble

```
┌──────────────────────────────────────────────────────────────────────┐
│                     POSTE DU DÉVELOPPEUR                             │
│                                                                      │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │                    MONOREPO  (pnpm)                          │   │
│  │                                                              │   │
│  │  apps/client ──── Vite  (HMR)    :5173                      │   │
│  │  apps/server ──── tsx --watch    :3001                      │   │
│  │  packages/shared ─ tsc --watch   (types + schémas Zod)      │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │              SERVICES LOCAUX  (Docker Compose)               │   │
│  │                                                              │   │
│  │  PostgreSQL 16   :5432   (données persistantes)             │   │
│  │  Redis 7         :6379   (état rooms, sessions, pub/sub)    │   │
│  │  Redis Insight   :8001   (GUI Redis — debug visuel)         │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │                   OUTILS DX                                  │   │
│  │                                                              │   │
│  │  ESLint + Prettier  (lint au save + pre-commit)             │   │
│  │  Husky + lint-staged (hooks git)                            │   │
│  │  Vitest (unit) · Jest+Supertest (API) · Playwright (e2e)   │   │
│  │  Prisma Studio  :5555  (GUI base de données)                │   │
│  └─────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 1. Structure du Monorepo

```
tesla_game/
│
├── apps/
│   ├── client/                    # React 18 + Vite
│   │   ├── src/
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   ├── tsconfig.json
│   │   └── package.json
│   │
│   └── server/                    # Node.js + Express + Socket.io
│       ├── src/
│       ├── tsconfig.json
│       └── package.json
│
├── packages/
│   └── shared/                    # Types + schémas Zod partagés
│       ├── src/
│       │   ├── schemas/
│       │   │   ├── pendu.schema.ts
│       │   │   ├── loto.schema.ts
│       │   │   └── bataille-navale.schema.ts
│       │   └── index.ts
│       ├── tsconfig.json
│       └── package.json           # name: "@tesla-game/shared"
│
├── .env                           # Variables communes (gitignorée)
├── .env.example                   # Template versionné
├── docker-compose.yml             # Services locaux
├── docker-compose.prod.yml        # Override production
├── pnpm-workspace.yaml
├── package.json                   # Scripts racine + devDeps globaux
├── tsconfig.base.json             # Config TypeScript partagée
├── .eslintrc.cjs
├── .prettierrc
└── .husky/
    ├── pre-commit
    └── commit-msg
```

---

## 2. Configuration pnpm Workspaces

```yaml
# pnpm-workspace.yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

```json
// package.json (racine)
{
  "name": "tesla-game",
  "private": true,
  "scripts": {
    "dev":        "pnpm --parallel -r dev",
    "build":      "pnpm -r build",
    "lint":       "pnpm -r lint",
    "test":       "pnpm -r test",
    "test:e2e":   "playwright test",
    "db:migrate": "pnpm --filter server prisma migrate dev",
    "db:seed":    "pnpm --filter server prisma db seed",
    "db:studio":  "pnpm --filter server prisma studio",
    "services:up":   "docker compose up -d",
    "services:down": "docker compose down",
    "services:logs": "docker compose logs -f"
  },
  "devDependencies": {
    "typescript":       "^5.4.0",
    "eslint":           "^8.57.0",
    "prettier":         "^3.2.0",
    "husky":            "^9.0.0",
    "lint-staged":      "^15.0.0",
    "@playwright/test": "^1.43.0"
  }
}
```

```json
// packages/shared/package.json
{
  "name": "@tesla-game/shared",
  "version": "0.0.1",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "scripts": {
    "dev":   "tsc --watch",
    "build": "tsc"
  }
}
```

---

## 3. Docker Compose — Services Locaux

```yaml
# docker-compose.yml
version: '3.9'

services:

  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER:     ${POSTGRES_USER:-dev}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-dev}
      POSTGRES_DB:       ${POSTGRES_DB:-tesla_game}
    ports:
      - '5432:5432'
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD', 'pg_isready', '-U', 'dev']
      interval: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    ports:
      - '6379:6379'
    volumes:
      - redis_data:/data
    command: redis-server --save 60 1  # snapshot toutes les 60s

  redis-insight:
    image: redislabs/redisinsight:latest
    restart: unless-stopped
    ports:
      - '8001:8001'                    # GUI de debug Redis
    depends_on:
      - redis

volumes:
  postgres_data:
  redis_data:
```

> **Démarrage rapide** : `pnpm services:up` lance PostgreSQL + Redis + Redis Insight.  
> Redis Insight est accessible sur `http://localhost:8001` — indispensable pour inspecter les rooms, vérifier les verrous et les TTL en temps réel.

---

## 4. Variables d'Environnement

```bash
# .env.example  (versionné dans Git)
# ─── Base de données ─────────────────────
DATABASE_URL=postgresql://dev:dev@localhost:5432/tesla_game

# ─── Redis ───────────────────────────────
REDIS_URL=redis://localhost:6379

# ─── Auth ────────────────────────────────
JWT_SECRET=change_me_in_production
JWT_REFRESH_SECRET=change_me_in_production_too
ACCESS_TOKEN_TTL=900        # 15 minutes en secondes
REFRESH_TOKEN_TTL=604800    # 7 jours en secondes

# ─── Session ─────────────────────────────
SESSION_SECRET=change_me_in_production

# ─── CORS ────────────────────────────────
ALLOWED_ORIGINS=http://localhost:5173

# ─── Serveur ─────────────────────────────
PORT=3001
NODE_ENV=development

# ─── Client ──────────────────────────────
VITE_API_URL=http://localhost:3001
VITE_SOCKET_URL=http://localhost:3001
```

```
Règle :
  .env              → valeurs réelles locales  (gitignorée)
  .env.example      → template sans secrets    (versionné)
  .env.test         → valeurs pour les tests   (gitignorée)
  .env.production   → géré par le PaaS         (jamais local)
```

---

## 5. Configuration TypeScript

```json
// tsconfig.base.json  (racine)
{
  "compilerOptions": {
    "target":           "ES2022",
    "module":           "NodeNext",
    "moduleResolution": "NodeNext",
    "strict":           true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "skipLibCheck":     true,
    "declaration":      true,
    "declarationMap":   true,
    "sourceMap":        true
  }
}
```

```json
// apps/server/tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir":  "./dist",
    "rootDir": "./src",
    "paths": {
      "@tesla-game/shared": ["../../packages/shared/src/index.ts"]
    }
  },
  "include": ["src"]
}
```

```json
// apps/client/tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "module":           "ESNext",
    "moduleResolution": "Bundler",
    "jsx":              "react-jsx",
    "paths": {
      "@tesla-game/shared": ["../../packages/shared/src/index.ts"]
    }
  },
  "include": ["src"]
}
```

---

## 6. Qualité de Code

### ESLint + Prettier

```js
// .eslintrc.cjs
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint', 'import'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/strict-type-checked',
    'plugin:import/recommended',
    'prettier',            // désactive les règles de style conflictuelles
  ],
  rules: {
    '@typescript-eslint/no-explicit-any':          'error',  // zéro `any`
    '@typescript-eslint/no-floating-promises':     'error',  // async sans await interdit
    'import/no-cycle':                             'error',  // pas de dépendances circulaires
    'import/order': ['warn', { 'newlines-between': 'always' }],
  },
};
```

```json
// .prettierrc
{
  "semi":         true,
  "singleQuote":  true,
  "trailingComma": "all",
  "printWidth":   100,
  "tabWidth":     2
}
```

### Husky + lint-staged

```bash
# Initialisation (une seule fois)
pnpm dlx husky init
```

```bash
# .husky/pre-commit
pnpm lint-staged
```

```bash
# .husky/commit-msg
# Vérifie le format Conventional Commits
pnpm dlx commitlint --edit $1
```

```json
// package.json (racine) — section lint-staged
{
  "lint-staged": {
    "*.{ts,tsx}": [
      "eslint --fix",
      "prettier --write"
    ],
    "*.{json,md,yaml,yml}": [
      "prettier --write"
    ],
    "apps/server/prisma/schema.prisma": [
      "pnpm --filter server prisma format"
    ]
  }
}
```

```json
// commitlint.config.cjs — Conventional Commits obligatoires
module.exports = {
  extends: ['@commitlint/config-conventional'],
  // Types autorisés : feat | fix | refactor | test | docs | chore | perf
};
```

---

## 7. Scripts de Développement

```json
// apps/server/package.json
{
  "scripts": {
    "dev":       "tsx watch src/index.ts",
    "build":     "tsc",
    "start":     "node dist/index.js",
    "lint":      "eslint src --ext .ts",
    "test":      "jest --runInBand",
    "test:watch":"jest --watch"
  },
  "dependencies": {
    "express":        "^5.0.0",
    "socket.io":      "^4.7.0",
    "@socket.io/redis-adapter": "^8.3.0",
    "ioredis":        "^5.3.0",
    "prisma":         "^5.12.0",
    "@prisma/client": "^5.12.0",
    "zod":            "^3.22.0",
    "jsonwebtoken":   "^9.0.0",
    "helmet":         "^7.1.0",
    "express-rate-limit": "^7.2.0",
    "@tesla-game/shared": "workspace:*"
  },
  "devDependencies": {
    "tsx":            "^4.7.0",
    "jest":           "^29.7.0",
    "supertest":      "^6.3.0",
    "@types/jest":    "^29.5.0"
  }
}
```

```json
// apps/client/package.json
{
  "scripts": {
    "dev":   "vite",
    "build": "tsc && vite build",
    "lint":  "eslint src --ext .ts,.tsx",
    "test":  "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "react":             "^18.3.0",
    "react-dom":         "^18.3.0",
    "react-router-dom":  "^6.23.0",
    "socket.io-client":  "^4.7.0",
    "zustand":           "^4.5.0",
    "zod":               "^3.22.0",
    "@tesla-game/shared": "workspace:*"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.2.0",
    "vite":                 "^5.2.0",
    "vitest":               "^1.5.0",
    "@testing-library/react": "^15.0.0"
  }
}
```

---

## 8. Stratégie de Tests

```
┌─────────────────────────────────────────────────────────────┐
│                    PYRAMIDE DE TESTS                        │
│                                                             │
│                        ┌───────┐                           │
│                        │  E2E  │  Playwright                │
│                        │  ~10  │  Parcours critiques        │
│                       /└───────┘\  (login→jouer→gagner)    │
│                      /           \                          │
│               ┌─────────────────────┐                      │
│               │    INTÉGRATION      │  Jest + Supertest     │
│               │       ~30           │  API REST + Socket    │
│               │  + Redis/Postgres   │  avec vrais services  │
│              /└─────────────────────┘\                      │
│             /                         \                     │
│    ┌───────────────────────────────────────┐                │
│    │              UNITAIRES                │  Vitest/Jest   │
│    │                ~100                   │  GameEngine    │
│    │  validateGrid · checkSunk · drawNext  │  LotoRoom      │
│    │  PenduRoom.guess · Zod schemas        │  PenduRoom     │
│    └───────────────────────────────────────┘                │
└─────────────────────────────────────────────────────────────┘
```

### Tests unitaires — exemple GameEngine

```typescript
// apps/server/src/__tests__/GameEngine.test.ts
describe('validateGrid', () => {
  it('accepte une flotte valide [5,4,3,3,2]', () => {
    expect(validateGrid(buildValidFleet())).toBe(true);
  });
  it('rejette 17 cases alignées en une seule ligne', () => {
    expect(validateGrid(buildLinearCheat())).toBe(false);
  });
  it('rejette des bateaux qui se touchent en diagonale', () => {
    expect(validateGrid(buildDiagonalTouch())).toBe(false);
  });
});
```

### Tests d'intégration — exemple API Auth

```typescript
// apps/server/src/__tests__/auth.integration.test.ts
// Lance une vraie instance Express + Redis + Postgres de test
describe('POST /api/auth/login', () => {
  it('retourne access + refresh token sur credentials valides', async () => {
    const res = await request(app).post('/api/auth/login')
      .send({ email: 'test@example.com', password: 'valid' });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('accessToken');
  });
});
```

### Tests E2E — exemple parcours Pendu

```typescript
// e2e/pendu.spec.ts
test('deux joueurs peuvent jouer une partie complète', async ({ browser }) => {
  const host = await browser.newPage();
  const player = await browser.newPage();

  await host.goto('/');
  await host.getByRole('button', { name: 'Créer une partie' }).click();
  const code = await host.getByTestId('room-code').textContent();

  await player.goto(`/join/${code}`);
  await host.getByRole('button', { name: 'Démarrer' }).click();

  await host.getByTestId('letter-A').click();
  await expect(host.getByTestId('game-mask')).toContainText('A');
});
```

---

## 9. Workflow Base de Données

```
  Développement quotidien
  ────────────────────────────────────────────────────────────

  1. Modifier schema.prisma
         │
         ▼
  2. pnpm db:migrate
     → crée apps/server/prisma/migrations/YYYYMMDD_nom/
     → applique sur la DB locale
     → régénère @prisma/client
         │
         ▼
  3. pnpm db:seed
     → insère utilisateurs + parties de test
         │
         ▼
  4. pnpm db:studio
     → http://localhost:5555 — GUI de vérification


  Environnements
  ────────────────────────────────────────────────────────────

  Local    : prisma migrate dev   (crée + applique + seed)
  CI       : prisma migrate deploy (applique seulement, pas de seed)
  Prod     : prisma migrate deploy (via GitHub Actions avant deploy)
```

```typescript
// apps/server/prisma/seed.ts
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  await prisma.user.upsert({
    where:  { email: 'alice@test.com' },
    update: {},
    create: { email: 'alice@test.com', username: 'Alice' },
  });
  await prisma.user.upsert({
    where:  { email: 'bob@test.com' },
    update: {},
    create: { email: 'bob@test.com', username: 'Bob' },
  });
}

main().finally(() => prisma.$disconnect());
```

---

## 10. Pipeline CI/CD — GitHub Actions

```yaml
# .github/workflows/ci.yml
name: CI

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
        with: { version: 9 }
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm -r build          # Compile shared → server → client
      - run: pnpm lint              # ESLint sur tout le monorepo
      - run: pnpm -r test           # Tests unitaires

  integration:
    runs-on: ubuntu-latest
    needs: quality
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_USER: ci
          POSTGRES_PASSWORD: ci
          POSTGRES_DB: tesla_game_test
        options: >-
          --health-cmd pg_isready
          --health-interval 5s
          --health-retries 5
      redis:
        image: redis:7-alpine
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 5s
    env:
      DATABASE_URL: postgresql://ci:ci@localhost:5432/tesla_game_test
      REDIS_URL: redis://localhost:6379
      JWT_SECRET: ci_secret
      SESSION_SECRET: ci_secret
      NODE_ENV: test
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter server prisma migrate deploy
      - run: pnpm --filter server test  # Tests d'intégration avec vrais services

  e2e:
    runs-on: ubuntu-latest
    needs: integration
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
      - run: pnpm install --frozen-lockfile
      - run: pnpm dlx playwright install --with-deps chromium
      - run: pnpm services:up
      - run: pnpm --filter server prisma migrate deploy
      - run: pnpm --parallel -r dev &
             sleep 5 && pnpm test:e2e
```

---

## 11. Stratégie de Branches (Git Flow simplifié)

```
  main ──────────────────────────────────────────────────────► prod
    │                                    ▲
    │ (merge PR)                         │ (merge PR après review)
    │                                    │
  develop ────────────────────────────────────────────────────► staging
    │          ▲         ▲         ▲
    │          │         │         │
  feat/      feat/     fix/      chore/
  pendu-     loto-     bn-       eslint-
  spectator  speed     validateG  config
```

| Branche | Rôle | Règle de merge |
|---------|------|----------------|
| `main` | Code en production | PR uniquement, 1 review obligatoire |
| `develop` | Intégration | PR uniquement, CI verte obligatoire |
| `feat/*` | Nouvelle fonctionnalité | Merge dans `develop` |
| `fix/*` | Correction de bug | Merge dans `develop` (ou `main` si hotfix) |
| `chore/*` | Config, deps, tooling | Merge dans `develop` |

**Convention de commit (Conventional Commits) :**
```
feat(loto): add server-side speed loop with Redis lock
fix(pendu): return ALREADY_GUESSED without consuming turn
refactor(bn): replace in-memory Map with Redis persistence
test(auth): add integration tests for JWT refresh flow
chore(deps): upgrade socket.io to 4.7.2
```

---

## 12. Debug — VS Code

```json
// .vscode/launch.json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name":    "Debug Server",
      "type":    "node",
      "request": "launch",
      "runtimeExecutable": "pnpm",
      "runtimeArgs": ["--filter", "server", "dev"],
      "skipFiles": ["<node_internals>/**"],
      "env": { "NODE_ENV": "development" }
    },
    {
      "name":    "Debug Tests Serveur",
      "type":    "node",
      "request": "launch",
      "runtimeExecutable": "pnpm",
      "runtimeArgs": ["--filter", "server", "test", "--", "--testPathPattern", "${fileBasenameNoExtension}"],
      "skipFiles": ["<node_internals>/**"]
    }
  ]
}
```

```json
// .vscode/extensions.json  (recommandations d'équipe)
{
  "recommendations": [
    "dbaeumer.vscode-eslint",
    "esbenp.prettier-vscode",
    "prisma.prisma",
    "bradlc.vscode-tailwindcss",
    "streetsidesoftware.code-spell-checker-french",
    "ms-azuretools.vscode-docker",
    "eamodio.gitlens"
  ]
}
```

---

## 13. Démarrage du Projet (Onboarding)

```bash
# 1. Prérequis : Node.js 20, pnpm 9, Docker Desktop

# 2. Cloner et installer
git clone <repo>
cd tesla_game
pnpm install

# 3. Configurer les variables d'environnement
cp .env.example .env
# → Éditer .env si besoin (les valeurs par défaut fonctionnent en local)

# 4. Démarrer les services Docker
pnpm services:up
# PostgreSQL :5432 · Redis :6379 · Redis Insight :8001

# 5. Initialiser la base de données
pnpm db:migrate   # applique les migrations Prisma
pnpm db:seed      # insère Alice et Bob pour les tests

# 6. Démarrer en développement (tout en parallèle)
pnpm dev
# shared (tsc watch) + server (tsx watch :3001) + client (Vite HMR :5173)

# 7. Ouvrir dans le navigateur
# App        → http://localhost:5173
# Prisma GUI → http://localhost:5555  (pnpm db:studio)
# Redis GUI  → http://localhost:8001
```

---

## 14. Plan d'Implémentation (Roadmap MVP)

L'implémentation doit se faire de manière incrémentale. Chaque phase doit être validée (tests au vert) avant de passer à la suivante.

### Phase 1 : Socle Monorepo & Outillage (Jour 1)
- [ ] Initialiser le workspace `pnpm` et le fichier `package.json` racine.
- [ ] Créer le package `@tesla-game/shared` et configurer sa transpilation (tsc).
- [ ] Créer l'application `server` (Express 5, Node.js).
- [ ] Créer l'application `client` (React 18 + Vite).
- [ ] Configurer ESLint (8.57), Prettier, Husky, et lint-staged sur l'ensemble.
- [ ] *Validation* : `pnpm dev` lance bien tout sans erreur.

### Phase 2 : Infrastructures de Données (Jour 2)
- [ ] Mettre en place le fichier `docker-compose.yml` (Postgres, Redis, Insight).
- [ ] Initialiser Prisma dans le `server` et copier le schéma (Users, GameRoom, RoomPlayer, Score).
- [ ] Lancer la première migration (`pnpm db:migrate`) et coder le script de seed.
- [ ] Instancier le client Redis (`ioredis`) avec les bonnes configurations.
- [ ] *Validation* : Création d'un User via Prisma Studio et ping de Redis avec succès.

### Phase 3 : Back-end Core & Sécurité (Jour 3)
- [ ] Configurer Nginx (reverse proxy local optionnel) ou utiliser l'API directe.
- [ ] Coder les middlewares HTTP : Helmet, CORS strict, Rate-limiter global.
- [ ] Implémenter l'Auth REST : `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`.
- [ ] Définir les schémas Zod initiaux dans le package `shared`.
- [ ] *Validation* : Tests d'intégration API au vert.

### Phase 4 : Fondations Temps Réel (Jour 4)
- [ ] Brancher `Socket.io` sur le serveur Express.
- [ ] Configurer le `Redis Adapter` (@socket.io/redis-adapter) pour le multi-instances.
- [ ] Coder le middleware d'Auth Socket.io (vérification JWT).
- [ ] Coder le module Anti-spam/Rate-limit propre aux événements Socket (Redis INCR/EX).
- [ ] *Validation* : Rejet d'un client se connectant au socket sans JWT valide.

### Phase 5 : Implémentation Jeu 1 — Le Pendu (Jours 5-6)
- [ ] **Backend** : Créer le `RoomManager` générique, puis implémenter `PenduRoom.ts` (état sur Redis exclusivement).
- [ ] Écrire les Tests unitaires pour la logique du Pendu (ne pas avancer le tour si lettre déjà dite, etc.).
- [ ] **Frontend** : Créer les stores Zustand (`usePenduStore`) et connecter les sockets.
- [ ] Intégrer les UI/Wireframes "Mobile-First".
- [ ] *Validation* : Une partie à 2 joueurs fonctionnelle du début à la fin.

### Phase 6 : Implémentation Jeux 2 & 3 — Loto & Bataille Navale (Jours 7-10)
- [ ] **Loto** : Créer `LotoRoom` avec le Speed Mode géré par un `setInterval` serveur. Intégrer le verrou `SET NX` pour les tirages manuels. Le cochage des numéros est **manuel** (état local Zustand côté client) — le serveur ne stocke pas de `checked`, il revalide les annonces en comparant le grid du joueur à la séquence tirée (`drawnSequence[:drawnIndex]`).
- [ ] **Bataille Navale** : Implémenter le fameux validateur de grilles (formes, tailles). Gérer la `BatailleNavaleRoom` **dans Redis**.
- [ ] Brancher le front-end pour ces deux jeux.
- [ ] *Validation* : Les scores finaux s'enregistrent en BDD (Postgres) à chaque fin de partie.

### Phase 7 : Polish, Spectateurs & Tests E2E (Jours 11-12)
- [ ] Finaliser l'asymétrie spectateurs (délai géré via le paramètre `emittedAt` envoyé par le serveur et lu côté client).
- [ ] Rédiger 3 parcours de tests critiques End-to-End avec Playwright (un par jeu).
- [ ] Nettoyage du code, revue Lint globale.
- [ ] *Validation finale* 🚀
