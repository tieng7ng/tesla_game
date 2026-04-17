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

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Loto Game Flow', () => {

  test('Deux joueurs peuvent jouer au loto', async ({ browser }) => {
    const hostUser = await createUserAndLogin(browser, 'host');
    const playerUser = await createUserAndLogin(browser, 'player');

    await hostUser.page.goto('/lobby');
    await hostUser.page.click('text=Loto');
    await hostUser.page.click('#tab-create');
    await hostUser.page.selectOption('#loto-mode', 'MANUAL');
    await hostUser.page.click('#btn-create-loto');

    await hostUser.page.waitForSelector('.room-code-display');
    const roomText = await hostUser.page.locator('.room-code-display').textContent();
    const roomCode = roomText?.replace('🔑', '').trim() || '';
    expect(roomCode.length).toBeGreaterThan(0);

    await playerUser.page.goto(`/loto/${roomCode}`);
    await expect(hostUser.page.locator('#btn-start-game')).not.toBeDisabled();
    await hostUser.page.click('#btn-start-game');

    await expect(hostUser.page.locator('.turn-indicator')).not.toContainText('En attente de joueurs');
    await expect(playerUser.page.locator('.turn-indicator')).not.toContainText('En attente de joueurs');

    await hostUser.page.click('button:has-text("Tirer un numéro")');
    await expect(hostUser.page.locator('text=Numéro tiré')).toBeVisible();

    await hostUser.context.close();
    await playerUser.context.close();
  });

  test('Un joueur peut marquer manuellement un numero sur son carton', async ({ browser }) => {
    const hostUser = await createUserAndLogin(browser, 'host');
    const playerUser = await createUserAndLogin(browser, 'player');

    await hostUser.page.goto('/lobby');
    await hostUser.page.click('text=Loto');
    await hostUser.page.click('#tab-create');
    await hostUser.page.selectOption('#loto-mode', 'MANUAL');
    await hostUser.page.click('#btn-create-loto');

    await hostUser.page.waitForSelector('.room-code-display');
    const roomCode = (await hostUser.page.locator('.room-code-display').textContent())?.replace('🔑', '').trim() ?? '';

    await playerUser.page.goto(`/loto/${roomCode}`);
    await expect(hostUser.page.locator('#btn-start-game')).not.toBeDisabled();
    await hostUser.page.click('#btn-start-game');

    // Tirer un numero
    await hostUser.page.click('button:has-text("Tirer un numéro")');
    await expect(hostUser.page.locator('text=Numéro tiré')).toBeVisible();

    // Apres un tirage, un bouton de grille doit devenir actif (pulsant)
    // On attend qu'au moins un bouton de la grille ne soit plus disabled
    await expect(
      hostUser.page.locator('button[title="Cliquez pour cocher"]').first()
    ).toBeVisible({ timeout: 5000 });

    // Cliquer le premier numero disponible
    await hostUser.page.locator('button[title="Cliquez pour cocher"]').first().click();

    // La case doit passer en etat "Coché"
    await expect(
      hostUser.page.locator('button[title="Coché"]').first()
    ).toBeVisible();

    await hostUser.context.close();
    await playerUser.context.close();
  });

  test('Un troisieme utilisateur rejoint en tant que spectateur apres le debut de la partie', async ({ browser }) => {
    const hostUser    = await createUserAndLogin(browser, 'host');
    const playerUser  = await createUserAndLogin(browser, 'player');
    const spectUser   = await createUserAndLogin(browser, 'spec');

    // Host cree la room
    await hostUser.page.goto('/lobby');
    await hostUser.page.click('text=Loto');
    await hostUser.page.click('#tab-create');
    await hostUser.page.selectOption('#loto-mode', 'MANUAL');
    await hostUser.page.click('#btn-create-loto');

    await hostUser.page.waitForSelector('.room-code-display');
    const roomCode = (await hostUser.page.locator('.room-code-display').textContent())?.replace('🔑', '').trim() ?? '';

    // Joueur 2 rejoint
    await playerUser.page.goto(`/loto/${roomCode}`);
    await expect(hostUser.page.locator('#btn-start-game')).not.toBeDisabled();
    await hostUser.page.click('#btn-start-game');

    // Partie en cours — le spectateur rejoint maintenant
    await spectUser.page.goto(`/loto/${roomCode}`);

    // Le spectateur voit le badge "Vue Spectateur"
    await expect(spectUser.page.locator('text=Vue Spectateur')).toBeVisible({ timeout: 8000 });

    // Le spectateur NE voit PAS le bouton BINGO
    await expect(spectUser.page.locator('button:has-text("BINGO")')).not.toBeVisible();

    // Le compteur de spectateurs est visible pour les joueurs
    await expect(hostUser.page.locator('.spectator-badge')).toBeVisible({ timeout: 5000 });

    await hostUser.context.close();
    await playerUser.context.close();
    await spectUser.context.close();
  });

});
