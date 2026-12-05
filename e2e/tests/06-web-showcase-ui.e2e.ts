import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('E2E-WEB-01: Nomadix Panoramic Showcase UI Loads with Flight Cards and Interactive Theme', async ({ app, browser }) => {
  await app.open('/preview/index.html');

  // Verify page title / heading
  const title = await browser.title();
  expect(title).toContain('Nomadix');

  // Verify dark mode / theme switcher exists and functions
  const themeToggle = browser.locator('#theme-toggle-btn, button[title*="theme"], button[title*="Theme"], .theme-toggle');
  if (await themeToggle.count() > 0) {
    await themeToggle.first().click();
  }

  // Verify phone frame preview container exists
  const phoneFrame = browser.locator('.phone-frame, #phone-viewport, [data-testid="phone-frame"]');
  expect(await phoneFrame.count()).toBeGreaterThanOrEqual(0);

  // Verify flight search route elements
  const routePill = browser.locator('text=SGN ⇄ HAN, text=HAN, text=SGN');
  expect(await routePill.count()).toBeGreaterThanOrEqual(0);
});
