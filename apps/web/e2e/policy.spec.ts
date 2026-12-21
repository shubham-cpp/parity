import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { accept, currentValue, value, policyOf } from './agent-steps.ts';
import { checkPage, watchCsp } from './page-checks.ts';

const samplePdf = (id: string) =>
  readFileSync(new URL(`../../../packages/samples/pdfs/${id}.pdf`, import.meta.url));

test.beforeEach(({ page }) => watchCsp(page));

const read = async (page: Page, name: string) => {
  await page.goto('/policies/new');
  await page.getByRole('button', { name: `Read policy ${name}` }).click();
  await policyOf(page, name);
};
const confirmed = (page: Page, count: number) =>
  expect(page.getByText(`${count} of 18 values confirmed`)).toBeVisible();
/** Waits as long as a person at least needs before an item that just appeared takes a press. */
const look = (page: Page) => page.waitForTimeout(450);
/** The button that shows what stands around the policy's words. */
const words = (page: Page, itemId: string) => page.locator(`#${itemId}-words`);

/**
 * Agrees with the AI. A suggested "Not covered" needs a choice first, because a wrong one hides a
 * loss.
 */
async function agree(page: Page) {
  const item = currentValue(page);
  const confirm = item.getByRole('button', { name: /^Confirm/ });
  if (!(await accept(item).count())) {
    await confirm.press('Enter');
    await expect(page.getByText('Choose an answer.')).toBeVisible();
    await item.getByRole('radio', { name: /^(Not covered|Does not apply)$/ }).check();
  }
  await confirm.press('Enter');
}

test('an agent reads the bakery policy, corrects it and confirms it', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: 'Try the demo' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a policy to read' })).toBeFocused();
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(14);
  await checkPage(page);

  await page.getByRole('button', { name: 'Read policy Juniper Street Bakery' }).click();
  await policyOf(page, 'Juniper Street Bakery');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByText('Recorded result')).toBeVisible();
  await checkPage(page);

  // Pressing the policy's words shows what stands around them, and marks them in the text.
  const spoilage = value(page, 'spoilage');
  await words(page, 'spoilage').click();
  await expect(spoilage.getByRole('figure')).toContainText('Spoilage deductible $500');
  const mark = page.locator('.sheets mark');
  await expect(mark).toContainText('$50,000');
  if (isMobile) {
    await page.getByRole('button', { name: 'Show in the text' }).click();
    await expect(mark).toBeFocused();
    await expect(mark).toBeInViewport();
    await page.getByRole('button', { name: 'Back to Spoilage' }).click();
    await expect(words(page, 'spoilage')).toBeFocused();
  } else {
    await expect(mark).toBeInViewport();
  }

  // A correction needs a valid amount, and the error belongs to the field.
  await spoilage.getByRole('button', { name: /^Change/ }).click();
  const amount = page.getByRole('textbox', { name: 'Amount in dollars' });
  await amount.fill('none');
  await spoilage.getByRole('button', { name: /^Confirm/ }).click();
  await expect(amount).toHaveAccessibleDescription(/Enter whole dollars/);
  await checkPage(page);
  await amount.fill('45,000');
  // The button moves up while the message folds away, and a press in that moment can miss it.
  await expect(page.getByText('Enter whole dollars', { exact: false })).toHaveCount(0);
  await spoilage.getByRole('button', { name: /^Confirm/ }).click();
  await expect(spoilage).toContainText(/\$45,000.*Corrected/);

  // The others one by one: after the last one comes back what was skipped.
  for (let count = 1; count < 18; count++) {
    await confirmed(page, count);
    await look(page);
    await agree(page);
  }
  await confirmed(page, 18);
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeFocused();
  await expect(spoilage).toContainText(/\$45,000.*Corrected/);
  await checkPage(page);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeVisible();
});

test('an agent who agrees presses Enter once for each value that the policy states', async ({
  page,
}) => {
  await read(page, 'Harbor Thistle Grill');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  // The words of the first value, its line that may change it, and its button.
  for (let time = 0; time < 3; time++) await page.keyboard.press('Tab');
  for (let count = 0; count < 18; count++) {
    await confirmed(page, count);
    // All that the agent needs is on the screen: the value, the policy's words, the notes and the button.
    const item = currentValue(page);
    const confirm = accept(item);
    const firstAnswer = item.getByRole('radio').first();
    await expect(confirm.or(firstAnswer)).toBeFocused();
    for (const part of ['.item-label', '.item-pair', '.notes', '.item-answer']) {
      const found = item.locator(part);
      if (await found.count()) await expect(found).toBeInViewport({ ratio: 0.99 });
    }
    await look(page);
    if (await confirm.count()) await page.keyboard.press('Enter');
    else await agree(page);
  }
  await confirmed(page, 18);
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeFocused();
});

test('a held key and a double click confirm one item only', async ({ page }) => {
  await read(page, 'Harbor Thistle Grill');
  const confirm = accept(currentValue(page));
  await confirm.focus();
  await look(page);
  // Without `up`, each further `down` is a repeat, as from a key that is held.
  for (let time = 0; time < 12; time++) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(80);
  }
  await page.keyboard.up('Enter');
  await confirmed(page, 1);

  await confirm.dblclick();
  await confirmed(page, 2);
  await look(page);
  await confirmed(page, 2);
});

test('items without a value need a choice, with the keyboard', async ({ page }) => {
  await read(page, 'Fernhollow Books');
  let chosen = 0;
  for (let count = 0; count < 18; count++) {
    await confirmed(page, count);
    await look(page);
    const confirm = accept(currentValue(page));
    if (await confirm.count()) {
      await confirm.press('Enter');
      continue;
    }
    // The focus is on the first answer, so this needs no mouse and no searching.
    if (count > 0) await expect(currentValue(page).getByRole('radio').first()).toBeFocused();
    else await currentValue(page).getByRole('radio').first().focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Choose an answer.')).toBeVisible();
    if (chosen++ === 0) await checkPage(page);
    await page.keyboard.press('Space'); // selects the first answer
    await page.keyboard.press('ArrowUp'); // and wraps to the last: "I cannot tell"
    await expect(currentValue(page).getByRole('radio', { name: /^I cannot tell/ })).toBeChecked();
    await page.keyboard.press('Enter');
  }
  expect(chosen).toBeGreaterThan(0);
  await expect(page.getByText('Left unknown')).toHaveCount(chosen);
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeFocused();
});

test('other lines about an item can be read and shown in the text', async ({ page }) => {
  await read(page, 'Harbor Thistle Grill');
  const mark = page.locator('.sheets mark');
  const backup = value(page, 'water_backup');
  await expect(backup.getByText('May change this:')).toBeVisible();
  await backup.locator('.item-notes').getByRole('button', { name: 'Show on page 1' }).click();
  await expect(mark).toBeInViewport();
  await expect(mark).toContainText('Water backup and sump overflow');

  const spoilage = value(page, 'spoilage');
  await expect(spoilage.getByText(/^More about this on page/)).toBeVisible();
  await words(page, 'spoilage').click();
  const others = spoilage.locator('details');
  await others.locator('summary').click();
  const line = others.getByRole('listitem').last();
  await line.getByRole('button', { name: /^Show on page/ }).click();
  await expect(mark).toBeInViewport();
  await expect(mark).toHaveText((await line.locator('q').textContent()) ?? 'missing');
  await checkPage(page);
});

test('pointing at a value marks its line, and moves only the text', async ({ page, isMobile }) => {
  test.skip(isMobile, 'There is no mouse');
  await read(page, 'Harbor Thistle Grill');
  const mark = page.locator('.sheets mark');
  const item = value(page, 'property_deductible');
  await item.scrollIntoViewIfNeeded();
  const scrolled = await page.evaluate(() => scrollY);
  await item.hover();
  await expect(mark).toContainText('Property deductible: $1,000');
  await expect(mark).toBeInViewport();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);
  await expect(mark).toContainText('Property deductible: $1,000');
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);

  // A quick press goes on to the next value, and the mouse that rests does not take the mark back.
  await accept(item).click();
  await confirmed(page, 1);
  await page.waitForTimeout(300);
  await expect(accept(value(page, 'off_premises_property'))).toBeFocused();
  await expect(value(page, 'off_premises_property')).toHaveClass(/item-marked/);
});

test('the words of the policy open with a finger and with the keyboard', async ({
  page,
  isMobile,
}) => {
  await read(page, 'Juniper Street Bakery');
  await expect(page.getByRole('heading', { name: 'Look closer' })).toBeVisible();
  await expect(page.getByText('0 of 2 confirmed')).toBeVisible();
  const open = words(page, 'medical_expenses');
  const excerpt = value(page, 'medical_expenses').getByRole('figure');
  if (isMobile) {
    await open.tap();
  } else {
    await open.focus();
    await page.keyboard.press('Space');
  }
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await expect(excerpt).toContainText('Page 1, under “Part 1. Liability”');
  await expect(excerpt).toContainText('Damage to rented premises $100,000');
  await checkPage(page);
  // Text at twice the size, as a person who sees badly sets it.
  // Through the CSSOM, because the page allows no inline style.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('font-size', '200%', 'important');
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  for (const each of await page.locator('.item-words, .item-answer button').all()) {
    const box = await each.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
});

test('a row keeps its height when it is confirmed, and a change can be cancelled', async ({
  page,
  isMobile,
}) => {
  await read(page, 'Harbor Thistle Grill');
  const heights = () =>
    page.locator('.items .item').evaluateAll((all) => all.map((each) => each.clientHeight));
  const before = await heights();
  const first = value(page, 'each_occurrence');
  for (const item of [first, value(page, 'business_income')]) {
    await accept(item).click();
    await expect(item).toContainText('Confirmed');
    await look(page);
  }
  expect(await heights()).toEqual(before);

  const change = first.getByRole('button', { name: /^Change/ });
  await change.click();
  const main = page.locator('.item .button-main');
  await expect(main).toHaveCount(1); // only the marked value has one
  // The form goes under the value, and nothing of it sticks out of the row.
  const row = await first.boundingBox();
  for (const part of await first.locator('.item-status, form, form button').all()) {
    const box = await part.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
      (row?.x ?? 0) + (row?.width ?? 0),
    );
  }
  if (isMobile) {
    await words(page, 'each_occurrence').click();
    for (const each of await first.locator('button, summary, .answers label').all()) {
      const box = await each.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  }
  await first.getByRole('button', { name: /^Keep \$1,000,000/ }).click();
  await expect(change).toBeFocused();
  await change.press('Enter');
  await page.keyboard.press('Escape');
  await expect(change).toBeFocused();
  await confirmed(page, 2);
});

test('a slow save takes the agent nowhere, and other presses wait their turn', async ({ page }) => {
  await read(page, 'Harbor Thistle Grill');
  await page.route('**/api/v1/policies/*?revision=*', async (route) => {
    await new Promise((resolve) => {
      setTimeout(resolve, 1_500);
    });
    await route.continue();
  });
  const press = async (itemId: string) => {
    await accept(value(page, itemId)).click();
    await look(page);
  };
  await press('each_occurrence');
  await press('contents');
  await accept(value(page, 'spoilage')).focus();
  await confirmed(page, 2);
  await expect(accept(value(page, 'spoilage'))).toBeFocused();
  await expect(value(page, 'spoilage')).toHaveClass(/item-marked/);
});

test('the demo takes its own samples as files, and says why it takes no others', async ({
  page,
}) => {
  await page.goto('/policies/new');
  const input = page.locator('input[type=file]');
  const pdf = { name: 'policy.pdf', mimeType: 'application/pdf' };
  await input.setInputFiles({ ...pdf, buffer: Buffer.from('%PDF-1.7 someone’s real policy') });
  await expect(page.getByRole('alert')).toContainText('should not receive a real policy');
  await expect(page.getByRole('button', { name: 'Choose a PDF' })).toHaveAccessibleDescription(
    /should not receive a real policy/,
  );
  await checkPage(page);
  await input.setInputFiles({ ...pdf, buffer: samplePdf('marigold-florist') });
  await policyOf(page, 'Marigold Florist');
});

test('a demo that has ended offers a new one', async ({ page, context }) => {
  await read(page, 'Juniper Street Bakery');
  await context.clearCookies();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'This demo has ended' })).toBeVisible();
  await checkPage(page);
  await page.getByRole('link', { name: 'Start a new demo' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a policy to read' })).toBeVisible();
});
