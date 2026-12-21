import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { button } from './agent-steps.ts';
import { watchCsp } from './page-checks.ts';

/** Moves the focus as a person does who has no mouse. It has to be seen when it arrives. */
async function tabTo(page: Page, target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  await expect(target).toBeVisible();
  const isFocused = () => target.evaluate((element) => element === document.activeElement);
  for (let presses = 0; presses < 80 && !(await isFocused()); presses++) {
    await page.keyboard.press(key);
  }
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport({ ratio: 0.9 });
}

async function press(page: Page, target: Locator) {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

const title = (page: Page) => page.getByRole('heading', { level: 1 });

test('the keyboard alone is enough, from the start page to a bound policy', async ({
  page,
  context,
  isMobile,
}) => {
  test.skip(isMobile);
  await watchCsp(page);
  await page.goto('/');
  await expect(title(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await press(page, button(page, /^Skip ahead/));
  await expect(title(page)).toHaveText('3 quotes beside today’s policy');
  await press(page, page.getByRole('link', { name: 'See the answers' }));
  await expect(title(page)).toHaveText('One form for 3 carriers');
  await expect(page.getByText('17 of 17 questions answered')).toBeVisible();
  // A group of answers is one stop, and the arrows choose in it.
  const owned = page.getByRole('radiogroup').first();
  await tabTo(page, owned.getByRole('radio', { name: 'Yes' }), 'Shift+Tab');
  await page.keyboard.press('ArrowRight');
  await expect(owned.getByRole('radio', { name: 'No' })).toBeChecked();
  await page.keyboard.press('ArrowLeft');
  await expect(owned.getByRole('radio', { name: 'Yes' })).toBeChecked();
  await press(page, button(page, 'See the quotes'));
  await press(page, page.getByRole('link', { name: 'Open Northgale’s quote' }));

  await press(page, button(page, 'Add: Spoilage increased to $50,000'));
  await press(page, button(page, 'Ask the client to accept this: Water backup'));
  await expect(page.getByRole('textbox')).toBeFocused();
  await page.keyboard.type('Your inventory stands well above the floor.');
  await press(page, page.getByRole('button', { name: 'Ask the client to accept', exact: true }));
  await press(page, button(page, 'Add: Property deductible lowered to $1,000'));
  await press(page, button(page, 'Send to the client'));
  await expect(title(page)).toHaveText('Sent to the client');

  const opened = context.waitForEvent('page');
  await press(page, page.getByRole('link', { name: 'Open in another window' }));
  const client = await opened;
  await tabTo(client, client.getByRole('radio', { name: 'I accept this' }));
  await client.keyboard.press('Space');
  await expect(client.getByRole('radio', { name: 'I accept this' })).toBeChecked();
  await tabTo(client, client.getByRole('textbox', { name: 'Your full name' }));
  await client.keyboard.type('Maria Lopez');
  await tabTo(client, client.getByRole('checkbox'));
  await client.keyboard.press('Space');
  await press(client, client.getByRole('button', { name: 'Sign', exact: true }));
  await expect(title(client)).toHaveText('You signed');

  await page.bringToFront();
  await expect(title(page)).toHaveText('The client signed', { timeout: 10_000 });
  await press(page, button(page, 'Pay and bind (demo)'));
  await expect(title(page)).toHaveText('The policy is bound');
});

test('what is chosen can be seen when the system sets the colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/');
  await button(page, /^Skip ahead/).click();
  await page.getByRole('link', { name: 'See the answers' }).click();
  const border = (name: string) =>
    page
      .getByRole('radiogroup')
      .first()
      .locator('label', { hasText: name })
      .locator('.ant-radio')
      .evaluate((dot) => getComputedStyle(dot).borderTopWidth);
  await expect.poll(() => border('Yes')).toBe('5px');
  expect(await border('No')).toBe('1px');
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
});
