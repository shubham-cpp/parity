import { expect, test } from '@playwright/test';

import { securityHeaders } from '../security-headers.ts';
import { fits, value } from './agent-steps.ts';
import { checkPage, watchCsp } from './page-checks.ts';

test('the start page explains Parity, reaches the database and is accessible', async ({ page }) => {
  await watchCsp(page);
  const response = await page.goto('/');
  for (const [name, expected] of Object.entries(securityHeaders)) {
    expect(await response?.headerValue(name)).toBe(expected);
  }
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('The demo is ready')).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Not affiliated');
  await checkPage(page);
});

/** The browser's entry for a layout shift. TypeScript's DOM types do not have it yet. */
interface LayoutShift extends PerformanceEntry {
  value: number;
}

test('nothing on the start page moves while it loads', async ({ page, isMobile }) => {
  for (const width of isMobile ? [320, 390] : [768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // The page's own code and style come late, as on a poor connection.
    await page.route(/\/assets\/StartPage/, async (route) => {
      await new Promise((resolve) => {
        setTimeout(resolve, 400);
      });
      await route.continue();
    });
    await page.goto('/');
    await expect(page.getByText('The demo is ready')).toBeVisible();
    const moved = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let sum = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              sum += (entry as LayoutShift).value;
            }
          }).observe({ type: 'layout-shift', buffered: true });
          setTimeout(() => {
            resolve(sum);
          }, 1500);
        }),
    );
    expect(moved, `at ${width} pixels`).toBeLessThan(0.02);
    await page.unrouteAll();
  }
});

test('a visitor can skip ahead to the three quotes of a prepared bakery', async ({ page }) => {
  await watchCsp(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip ahead to the three quotes' }).dblclick();
  await expect(page).toHaveURL(/\/quotes$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    '3 quotes beside today’s policy',
  );
  await expect(page.getByText('Prepared example.')).toBeVisible();
  await fits(page);

  await page.getByRole('link', { name: 'See the answers' }).click();
  await expect(page.getByText('Prepared example.')).toBeVisible();
  await expect(page.getByText('17 of 17 questions answered')).toBeVisible();
  await fits(page);
  await page.getByRole('link', { name: 'See the values' }).click();
  await expect(page.getByText('You skipped this step')).toBeVisible();
  await expect(page.getByText('Prepared for the demo')).toHaveCount(18);
  await fits(page);
  // Not the other way round: what the agent confirms is no longer called prepared.
  const liability = value(page, 'each_occurrence');
  await liability.getByRole('button', { name: /^Change/ }).click();
  await liability.getByRole('button', { name: /^Confirm/ }).click();
  await expect(page.getByText('Prepared for the demo')).toHaveCount(17);

  // Back at the start, the demo goes on or is left for an empty one.
  await page.getByRole('link', { name: 'Parity' }).click();
  await page.getByRole('button', { name: 'Start a fresh demo' }).click();
  await expect(page.getByRole('group', { name: 'Start a fresh demo?' })).toBeFocused();
  await fits(page);
  await page.getByRole('button', { name: 'Start fresh' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a policy to read' })).toBeFocused();
  await page.goto('/');
  await expect(page.getByText('The demo is ready')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start a fresh demo' })).toHaveCount(0);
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
  await expect(portal).toHaveCSS('font-family', /Instrument Sans/);
  await expect(portal).toHaveCSS('color', 'rgb(10, 90, 96)');
  await expect(portal).toHaveCSS('outline', '2px solid rgb(10, 90, 96)');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});
