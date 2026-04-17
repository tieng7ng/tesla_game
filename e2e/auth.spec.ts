import { test, expect } from '@playwright/test';

test.describe('Authentification & Lobby', () => {
  const uniqueId = Date.now();
  const testEmail = `user${uniqueId}@test.com`;
  const testUsername = `User${uniqueId}`;
  const testPassword = 'password123';

  test('Permet de s inscrire, se connecter et voir le lobby', async ({ page }) => {
    await page.goto('/register');

    // Inscription
    await page.fill('#reg-email', testEmail);
    await page.fill('#reg-username', testUsername);
    await page.fill('#reg-password', testPassword);
    await page.fill('#reg-confirm', testPassword);
    await page.click('button[type="submit"]');

    // Doit rediriger vers le login ou lobby
    await page.waitForURL('**/lobby', { timeout: 10000 }).catch(async () => {
       // Si redirigé vers login
       await page.goto('/login');
       await page.fill('input[type="email"]', testEmail);
       await page.fill('input[type="password"]', testPassword);
       await page.click('button[type="submit"]');
       await page.waitForURL('**/lobby');
    });

    // Vérification du lobby
    await expect(page.locator('.lobby-page')).toBeVisible();
    await expect(page.locator('.user-badge')).toContainText(testUsername);
    
    // Déconnexion
    await page.click('button:has-text("Déconnexion")');
    await page.waitForURL('**/login');
  });
});
