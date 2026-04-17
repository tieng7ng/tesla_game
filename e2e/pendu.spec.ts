import { test, expect } from '@playwright/test';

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

// ── Helper : crée une room et retourne le code ──────────────────────────────
async function createAndStartPendu(host: any, player: any) {
  await host.page.goto('/lobby');
  await host.page.click('text=Le Pendu');
  await host.page.click('#tab-create');
  await host.page.click('#btn-create-room');

  await host.page.waitForSelector('.room-code-display');
  const roomText = await host.page.locator('.room-code-display').textContent();
  const roomCode = roomText?.replace('🔑', '').trim() ?? '';
  expect(roomCode.length).toBeGreaterThan(0);

  await player.page.goto(`/pendu/${roomCode}`);
  await expect(host.page.locator('.players-list')).toContainText(player.username);
  await host.page.click('button:has-text("Démarrer la partie")');

  // Attendre que la partie soit lancée sur les deux pages
  await expect(host.page.locator('.turn-indicator')).not.toContainText('En attente de joueurs');
  await expect(player.page.locator('.turn-indicator')).not.toContainText('En attente de joueurs');

  return roomCode;
}

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Pendu Game Flow', () => {

  test('Deux joueurs peuvent jouer au pendu', async ({ browser }) => {
    const hostUser = await createUserAndLogin(browser, 'host');
    const playerUser = await createUserAndLogin(browser, 'player');

    await hostUser.page.goto('/lobby');
    await hostUser.page.click('text=Le Pendu');
    await hostUser.page.click('#tab-create');
    await hostUser.page.click('#btn-create-room');

    await hostUser.page.waitForSelector('.room-code-display');
    const roomText = await hostUser.page.locator('.room-code-display').textContent();
    const roomCode = roomText?.replace('🔑', '').trim() || '';
    expect(roomCode.length).toBeGreaterThan(0);

    await playerUser.page.goto(`/pendu/${roomCode}`);
    await expect(hostUser.page.locator('.players-list')).toContainText(playerUser.username);
    await hostUser.page.click('button:has-text("Démarrer la partie")');

    await expect(hostUser.page.locator('.turn-indicator')).not.toContainText('En attente de joueurs');
    await expect(playerUser.page.locator('.turn-indicator')).not.toContainText('En attente de joueurs');

    await hostUser.context.close();
    await playerUser.context.close();
  });

  test('Le joueur dont c\'est le tour peut cliquer une lettre et voir le feedback', async ({ browser }) => {
    const hostUser = await createUserAndLogin(browser, 'host');
    const playerUser = await createUserAndLogin(browser, 'player');

    await createAndStartPendu(hostUser, playerUser);

    // Identifier qui commence (badge "status-badge--my-turn")
    const hostTurn = await hostUser.page.locator('.status-badge--my-turn').isVisible();
    const activePage = hostTurn ? hostUser.page : playerUser.page;

    // Cliquer la lettre Z (souvent absente du mot — on veut juste vérifier le feedback)
    const zBtn = activePage.locator('#key-Z');
    await expect(zBtn).not.toBeDisabled();
    await zBtn.click();

    // Le bouton Z doit être désactivé après le clic (lettre déjà jouée)
    await expect(zBtn).toBeDisabled();

    // Un feedback apparaît
    await expect(activePage.locator('.guess-feedback')).toBeVisible();

    await hostUser.context.close();
    await playerUser.context.close();
  });

  test('La partie se termine apres avoir essaye toutes les lettres', async ({ browser }) => {
    const hostUser = await createUserAndLogin(browser, 'host');
    const playerUser = await createUserAndLogin(browser, 'player');

    await createAndStartPendu(hostUser, playerUser);

    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const pages = [hostUser.page, playerUser.page];

    for (const letter of letters) {
      // Vérifier fin de partie
      const gameOver = await hostUser.page.locator('.game-over-panel').isVisible();
      if (gameOver) break;

      // Dismisser la modale de fin de round si présente
      for (const p of pages) {
        const nextRoundBtn = p.locator('#btn-next-round');
        if (await nextRoundBtn.isVisible().catch(() => false)) {
          await nextRoundBtn.click();
          await p.waitForTimeout(200);
        }
      }

      // Cliquer la lettre sur la page dont c'est le tour
      for (const p of pages) {
        const btn = p.locator(`#key-${letter}`);
        const isEnabled = await btn.isEnabled().catch(() => false);
        const isVisible = await btn.isVisible().catch(() => false);
        if (isVisible && isEnabled) {
          await btn.click();
          await p.waitForTimeout(250);
          break;
        }
      }
    }

    // Apres Z, la partie doit s'etre terminee (panel ou modale visible)
    const finalState = hostUser.page.locator('.game-over-panel, .modal-overlay');
    await expect(finalState).toBeVisible({ timeout: 8000 });

    await hostUser.context.close();
    await playerUser.context.close();
  });

});
