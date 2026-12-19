import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { securityHeaders } from '../security-headers.ts';

declare global {
  interface Window {
    cspViolations: string[];
  }
}

test('the start page explains Parity, reaches the database and is accessible', async ({ page }) => {
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.cspViolations.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
  const response = await page.goto('/');
  for (const [name, value] of Object.entries(securityHeaders)) {
    expect(await response?.headerValue(name)).toBe(value);
  }
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Not affiliated');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);

  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);
  expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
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
