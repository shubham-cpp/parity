import type { PolicyView, ReadPolicy } from '@parity/contracts';
import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

import { accept, currentValue, policyOf } from './agent-steps.ts';
import { checkPage, watchCsp } from './page-checks.ts';

test.beforeEach(({ page }) => watchCsp(page));

declare global {
  interface Window {
    sawWaiting: (text: string) => void;
  }
}

const NAME = 'Juniper Street Bakery';

/**
 * Makes the page wait, as for a live reading. The tests have no key, so the API returns the
 * recorded values at once. They are held back here until the test lets the reading end.
 */
async function holdReading(page: Page) {
  let stored: PolicyView | undefined;
  let read: ReadPolicy | undefined;
  let held: Route | undefined;
  const reading = {
    requests: 0,
    async succeed() {
      stored = read;
      await held?.fulfill({ json: stored });
    },
    async fail() {
      if (stored && stored.state !== 'read') stored = { ...stored, state: 'failed' };
      const message = 'This policy cannot be read right now.';
      const json = { error: { code: 'NO_READER', message, requestId: 'r1' } };
      await held?.fulfill({ status: 503, json });
    },
  };
  await page.route('**/api/v1/policies', async (route) => {
    const response = await route.fetch();
    read = (await response.json()) as ReadPolicy;
    const { id, revision, title, expiresAt, sent, pages } = read;
    stored = { id, revision, title, expiresAt, sent, pages, state: 'unread' };
    await route.fulfill({ response, json: stored });
  });
  await page.route('**/api/v1/policies/*/reading', (route) => {
    reading.requests++;
    held = route;
    if (stored && stored.state !== 'read') stored = { ...stored, state: 'reading' };
  });
  await page.route(/\/api\/v1\/policies\/[0-9a-f]+$/, (route) =>
    route.request().method() === 'GET' && stored?.state !== 'read'
      ? route.fulfill({ json: stored })
      : route.fallback(),
  );
  return reading;
}

const open = async (page: Page) => {
  await page.goto('/policies/new');
  await page.getByRole('button', { name: `Read policy ${NAME}` }).click();
  await policyOf(page, NAME);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};
const about = (page: Page, text: string) =>
  expect(page.locator('.origin').getByText(text)).toBeVisible();
/** Where each item's row starts and the text begins, from the top of the page. */
const places = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.item-row, #policy-text')].map((each) =>
      Math.round(each.getBoundingClientRect().top + scrollY),
    ),
  );
const sizes = (isMobile: boolean) =>
  isMobile
    ? [{ width: 360, height: 740 }]
    : [
        { width: 768, height: 1024 },
        { width: 1280, height: 800 },
      ];

test('the values fill in where the agent saw them waiting', async ({ page, isMobile }) => {
  for (const size of sizes(isMobile)) {
    await page.setViewportSize(size);
    const reading = await holdReading(page);
    await open(page);
    await about(page, 'The AI is reading this policy');
    await expect(page.getByText('Waiting', { exact: true })).toHaveCount(18);
    await expect(page.getByRole('article', { name: 'Page 1' })).toContainText('Medical expenses');
    await checkPage(page);
    const before = await places(page);

    // The agent is reading, so the page stays as it is.
    const text = page.getByRole('region', { name: 'Pages' });
    await text.focus();
    await page.keyboard.press('ArrowDown');
    const scrolled = await page.evaluate(() => scrollY);
    await reading.succeed();
    const ready = page.getByRole('button', { name: 'The values are ready. Check them' });
    await expect(ready).toBeInViewport();
    expect(await places(page)).toEqual(before);
    await expect(page.getByText('To confirm', { exact: true })).toHaveCount(18);
    await expect(text).toBeFocused();
    expect(Math.abs((await page.evaluate(() => scrollY)) - scrolled)).toBeLessThan(80);
    await checkPage(page);
    await ready.click();
    await expect(accept(currentValue(page))).toBeFocused();
    expect(reading.requests).toBe(1);
    await page.unrouteAll();
    await page.context().clearCookies();
  }
});

test('an agent who only waits is taken to the first value', async ({ page }) => {
  const reading = await holdReading(page);
  await open(page);
  await about(page, 'The AI is reading this policy');
  await reading.succeed();
  await expect(accept(currentValue(page))).toBeFocused();
  await expect(currentValue(page)).toBeInViewport();
});

test('a long wait, a reload and a failure are explained', async ({ page, isMobile }) => {
  await page.clock.install();
  const reading = await holdReading(page);
  await open(page);
  await page.clock.runFor(13_000);
  await about(page, 'The AI is still reading');
  const everyWidth = async () => {
    for (const size of sizes(isMobile)) {
      await page.setViewportSize(size);
      await checkPage(page);
    }
  };
  await everyWidth();

  // The server is still reading, so the page asks and does not start another one.
  await page.reload();
  await about(page, 'The AI is reading this policy');
  await reading.fail().catch(() => undefined); // the page that asked is gone
  await page.clock.runFor(3_000);
  await about(page, 'There are no values yet');
  await everyWidth();
  expect(reading.requests).toBe(1);

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: '18 values to find' })).toBeFocused();
  expect(reading.requests).toBe(2);
  await reading.fail();
  await about(page, 'This policy cannot be read right now.');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Waiting', { exact: true })).toHaveCount(18);
  await reading.succeed();
  await expect(page.getByText('0 of 18 values confirmed')).toBeVisible();
});

test('nothing moves for someone who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await holdReading(page);
  await open(page);
  const blank = page.locator('.item-blank').first();
  await expect(blank).toBeVisible();
  expect(await blank.evaluate((each) => each.getAnimations().length)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await blank.evaluate((each) => each.getAnimations().length)).toBe(1);
});

test('a recorded result never looks like a reading that is running', async ({ page }) => {
  const seen: string[] = [];
  await page.exposeFunction('sawWaiting', (text: string) => {
    seen.push(text);
  });
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const waiting = document.querySelector('.item-row')?.textContent;
      if (waiting) window.sawWaiting(waiting);
    }).observe(document, { childList: true, subtree: true });
  });
  await open(page);
  await about(page, 'Recorded result');
  expect(seen).toEqual([]);
});
