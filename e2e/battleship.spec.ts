import { test, expect } from '@playwright/test';

// Reproduction locale de SHIPS pour eviter une dependance au package shared dans les specs E2E
const SHIPS = [
  { id: 'carrier',    name: 'Porte-avions',       size: 5 },
  { id: 'battleship', name: 'Croiseur',            size: 4 },
  { id: 'cruiser',    name: 'Contre-torpilleur',   size: 3 },
  { id: 'submarine',  name: 'Sous-marin',          size: 3 },
  { id: 'destroyer',  name: 'Torpilleur',          size: 2 },
];

async function createUserAndLogin(browser: any, prefix: string) {
  const context = await browser.newContext();
  const page = await context.newPage();

  const id = Date.now() + Math.floor(Math.random() * 1000);
  const email = `${prefix}_${id}@test.com`;
  const password = 'password123';
  const username = `${prefix}_${id}`;

  await page.goto('/register');
  await page.fill('#reg-email', email);
  await page.fill('#reg-username', username);
  await page.fill('#reg-password', password);
  await page.fill('#reg-confirm', password);
  await page.click('button[type="submit"]');

  await page.waitForURL('**/lobby', { timeout: 10000 }).catch(async () => {
     await page.goto('/login');
     await page.fill('input[type="email"]', email);
     await page.fill('input[type="password"]', password);
     await page.click('button[type="submit"]');
     await page.waitForURL('**/lobby');
  });

  return { context, page, username };
}

/**
 * Place tous les navires sur la grille de placement.
 * Strategie : chaque navire est place horizontalement, une ligne apres l'autre.
 * Carrier  (5) → ligne 0, col 0
 * Battleship (4) → ligne 1, col 0
 * Cruiser (3) → ligne 2, col 0
 * Submarine (3) → ligne 3, col 0
 * Destroyer (2) → ligne 4, col 0
 *
 * La grille est un div avec 100 cells (10×10), indices de 0 a 99.
 * cellIndex = y * 10 + x
 */
async function placeFullFleet(page: any) {
  const GRID_SIZE = 10;
  const shipRows: Record<string, number> = {
    carrier: 0,
    battleship: 1,
    cruiser: 2,
    submarine: 3,
    destroyer: 4,
  };

  // S'assurer que l'orientation est HORIZONTAL (valeur par defaut)
  const orientBtn = page.locator('button:has-text("HORIZONTAL")');
  if (await orientBtn.isVisible()) {
    // Deja horizontal, rien a faire
  }

  for (const ship of SHIPS) {
    // 1. Selectionner le navire dans la liste
    await page.locator(`button:has-text("${ship.name}")`).first().click();

    // 2. Cliquer la premiere cellule de la ligne correspondante
    const row = shipRows[ship.id] ?? 0;
    const cellIndex = row * GRID_SIZE + 0; // colonne 0
    const cells = page.locator('div[style*="cursor: crosshair"], div[style*="cursor:crosshair"]');
    // Fallback : cibler par position dans la grille de placement
    // La grille de placement est le premier div.grid avec 100 enfants
    const gridCells = page.locator('div').filter({ hasText: '' }).nth(0);

    // Cibler directement les cellules de la grille via nth-child (grille = 10x10 = 100 cells)
    // On recupere toutes les cellules du premier conteneur grille de la page
    const allGridCells = page.locator('div[style*="background"][style*="cursor"]');
    const targetCell = allGridCells.nth(cellIndex);

    if (await targetCell.isVisible().catch(() => false)) {
      await targetCell.click();
    } else {
      // Fallback plus robuste : cliquer dans la zone grille par coordonnees
      const gridContainer = page.locator('div[style*="gridTemplateColumns"]').first();
      const gridBounds = await gridContainer.boundingBox();
      if (gridBounds) {
        const cellW = gridBounds.width / GRID_SIZE;
        const cellH = gridBounds.height / GRID_SIZE;
        const clickX = gridBounds.x + cellW * 0.5; // colonne 0
        const clickY = gridBounds.y + cellH * (row + 0.5);
        await page.mouse.click(clickX, clickY);
      }
    }

    await page.waitForTimeout(150);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Battleship Game Flow', () => {

  test('Deux joueurs peuvent voir le lobby de placement', async ({ browser }) => {
    const hostUser = await createUserAndLogin(browser, 'host');
    const playerUser = await createUserAndLogin(browser, 'player');

    await hostUser.page.goto('/lobby');
    await hostUser.page.click('text=Bataille Navale');
    await hostUser.page.click('#tab-create');
    await hostUser.page.click('#btn-create-bataille');

    await hostUser.page.waitForSelector('.room-code-display');
    const roomText = await hostUser.page.locator('.room-code-display').textContent();
    const roomCode = roomText?.replace('🔑', '').trim() || '';
    expect(roomCode.length).toBeGreaterThan(0);

    await playerUser.page.goto(`/battleship/${roomCode}`);

    await expect(hostUser.page.locator('.turn-indicator')).toContainText('Placement');
    await expect(playerUser.page.locator('.turn-indicator')).toContainText('Placement');

    await expect(hostUser.page.locator('h3:has-text("Placement de votre flotte")')).toBeVisible();
    await expect(playerUser.page.locator('h3:has-text("Placement de votre flotte")')).toBeVisible();

    await hostUser.context.close();
    await playerUser.context.close();
  });

  test('Les deux joueurs peuvent placer leur flotte et confirmer', async ({ browser }) => {
    const hostUser = await createUserAndLogin(browser, 'host');
    const playerUser = await createUserAndLogin(browser, 'player');

    // Creation de la room
    await hostUser.page.goto('/lobby');
    await hostUser.page.click('text=Bataille Navale');
    await hostUser.page.click('#tab-create');
    await hostUser.page.click('#btn-create-bataille');

    await hostUser.page.waitForSelector('.room-code-display');
    const roomCode = (await hostUser.page.locator('.room-code-display').textContent())?.replace('🔑', '').trim() ?? '';
    await playerUser.page.goto(`/battleship/${roomCode}`);

    // Attendre l'ecran de placement des deux cotes
    await expect(hostUser.page.locator('h3:has-text("Placement de votre flotte")')).toBeVisible();
    await expect(playerUser.page.locator('h3:has-text("Placement de votre flotte")')).toBeVisible();

    // Placer la flotte pour les deux joueurs
    await placeFullFleet(hostUser.page);
    await placeFullFleet(playerUser.page);

    // Verifier que le bouton "Flotte prete" est maintenant actif pour les deux
    const hostReadyBtn = hostUser.page.locator('button:has-text("Flotte prête")');
    const playerReadyBtn = playerUser.page.locator('button:has-text("Flotte prête")');

    await expect(hostReadyBtn).not.toBeDisabled({ timeout: 5000 });
    await expect(playerReadyBtn).not.toBeDisabled({ timeout: 5000 });

    // Les deux confirment leur flotte
    await hostReadyBtn.click();
    await playerReadyBtn.click();

    // La partie doit passer en phase PLAYING (un des joueurs voit "A vous de tirer" ou "Tour ennemi")
    await expect(
      hostUser.page.locator('.status-badge--my-turn, .status-badge--playing')
    ).toBeVisible({ timeout: 10000 });

    await hostUser.context.close();
    await playerUser.context.close();
  });

  test('Un troisieme utilisateur rejoint une partie en cours en tant que spectateur', async ({ browser }) => {
    const hostUser   = await createUserAndLogin(browser, 'host');
    const playerUser = await createUserAndLogin(browser, 'player');
    const spectUser  = await createUserAndLogin(browser, 'spec');

    // Creation et debut de partie
    await hostUser.page.goto('/lobby');
    await hostUser.page.click('text=Bataille Navale');
    await hostUser.page.click('#tab-create');
    await hostUser.page.click('#btn-create-bataille');

    await hostUser.page.waitForSelector('.room-code-display');
    const roomCode = (await hostUser.page.locator('.room-code-display').textContent())?.replace('🔑', '').trim() ?? '';
    await playerUser.page.goto(`/battleship/${roomCode}`);

    // Placer les flottes et lancer la partie
    await placeFullFleet(hostUser.page);
    await placeFullFleet(playerUser.page);

    const hostReadyBtn = hostUser.page.locator('button:has-text("Flotte prête")');
    const playerReadyBtn = playerUser.page.locator('button:has-text("Flotte prête")');
    if (await hostReadyBtn.isEnabled().catch(() => false)) await hostReadyBtn.click();
    if (await playerReadyBtn.isEnabled().catch(() => false)) await playerReadyBtn.click();

    await expect(hostUser.page.locator('.status-badge--my-turn, .status-badge--playing')).toBeVisible({ timeout: 10000 });

    // Le spectateur rejoint la partie en cours
    await spectUser.page.goto(`/battleship/${roomCode}`);

    // Le spectateur voit le badge "Vue Drone"
    await expect(spectUser.page.locator('text=Vue Drone')).toBeVisible({ timeout: 8000 });

    // Le compteur de spectateurs est incremente cote joueurs
    await expect(hostUser.page.locator('.spectator-badge')).toBeVisible({ timeout: 5000 });

    await hostUser.context.close();
    await playerUser.context.close();
    await spectUser.context.close();
  });

});
