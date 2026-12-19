import { expect, test } from '@playwright/test';
import { securityHeaders } from '../security-headers.ts';
import { checkPage, watchCsp } from './page-checks.ts';

test('the start page explains Parity, reaches the database and is accessible', async ({ page }) => {
  await watchCsp(page);
  const response = await page.goto('/');
  for (const [name, value] of Object.entries(securityHeaders)) {
    expect(await response?.headerValue(name)).toBe(value);
  }
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Not affiliated');
  await checkPage(page);
});

// Ant Design renders dialogs, menus and messages there, outside the app's own element.
test('content attached to the body has the theme', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<p><a id="portal" href="#x">Link</a></p>');
  });
  await page.keyboard.press('Shift+Tab');
  const portal = page.locator('#portal');
  await expect(portal).toBeFocused();
  await expect(portal).toHaveCSS('font-family', /Public Sans/);
  await expect(portal).toHaveCSS('color', 'rgb(10, 90, 96)');
  await expect(portal).toHaveCSS('outline', '3px solid rgb(10, 90, 96)');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(243, 247, 246)');
});
