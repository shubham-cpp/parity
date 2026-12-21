import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { button } from '../e2e/agent-steps.ts';

test.use({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' });

const save = async (page: Page, name: string) => {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `../../docs/images/${name}.png`, animations: 'disabled' });
};

/** Puts the top of this heading near the top of the picture. */
const scrollTo = (page: Page, heading: string) =>
  page
    .getByRole('heading', { name: heading })
    .first()
    .evaluate((element) => {
      window.scrollBy(0, element.getBoundingClientRect().top - 32);
    });

test('the pictures in the README', async ({ page, browser }) => {
  await page.goto('/policies/new');
  await button(page, 'Read policy Juniper Street Bakery').click();
  await expect(page.getByText('0 of 18 values confirmed')).toBeVisible();
  await scrollTo(page, 'Check each value');
  await save(page, 'values');

  await page.goto('/');
  await button(page, /^Skip ahead/).click();
  // The README names these.
  const northgale = page.getByRole('listitem').filter({ hasText: 'Open Northgale’s quote' });
  for (const text of ['$900 less than today', '$50,000', '$10,000', 'Water backup']) {
    await expect(northgale).toContainText(text);
  }
  await scrollTo(page, '3 quotes beside today’s policy');
  await save(page, 'quotes');
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();

  await button(page, 'Add: Spoilage increased to $50,000').click();
  await button(page, 'Ask the client to accept this: Water backup').click();
  await page
    .getByRole('textbox')
    .fill('Your inventory stands well above the floor, so a backup would damage little.');
  await page.getByRole('button', { name: 'Ask the client to accept', exact: true }).click();
  await button(page, 'Add: Property deductible lowered to $1,000').click();
  await button(page, 'Send to the client').click();
  const link = await page.getByRole('textbox', { name: 'Link for the client' }).inputValue();

  const phone = await browser.newContext({
    ...devices['Pixel 7'],
    viewport: { width: 390, height: 800 },
    deviceScaleFactor: 1.5,
  });
  const client = await phone.newPage();
  await client.goto(link);
  await expect(client.getByRole('heading', { level: 1 })).toContainText('You would pay');
  await save(client, 'client');
  await phone.close();
});
