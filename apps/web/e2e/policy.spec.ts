import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { checkPage, watchCsp } from './page-checks.ts';

const samplePdf = (id: string) =>
  readFileSync(new URL(`../../../packages/samples/pdfs/${id}.pdf`, import.meta.url));

test.beforeEach(({ page }) => watchCsp(page));

const read = async (page: Page, name: string) => {
  await page.goto('/policies/new');
  await page.getByRole('button', { name: `Read policy ${name}` }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
};
const row = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const confirmed = (page: Page, count: number) =>
  expect(page.getByText(`${count} of 18 values confirmed`)).toBeVisible();
/** Waits as long as a person at least needs before an item that just appeared takes a press. */
const look = (page: Page) => page.waitForTimeout(450);
const openItem = (page: Page) => page.locator('.item-open');

/** Agrees with the AI. A suggested "Not covered" needs a choice first, because a wrong one hides a loss. */
async function agree(page: Page) {
  const confirm = openItem(page).getByRole('button', { name: /^Confirm/ });
  if ((await confirm.textContent()) === 'Confirm') {
    await confirm.press('Enter');
    await expect(page.getByText('Choose an answer.')).toBeVisible();
    await openItem(page)
      .getByRole('radio', { name: /^(Not covered|Does not apply)$/ })
      .check();
  }
  await confirm.press('Enter');
}

test('an agent reads the bakery policy, corrects it and confirms it', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Try the demo' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a policy to read' })).toBeFocused();
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(14);
  await checkPage(page);

  await page.getByRole('button', { name: 'Read policy Juniper Street Bakery' }).click();
  await expect(page.getByRole('heading', { name: 'Juniper Street Bakery' })).toBeFocused();
  await expect(page.getByText('Recorded result')).toBeVisible();
  await checkPage(page);

  // Choosing a value marks its source in the text.
  await row(page, /^Spoilage \$/).click();
  const mark = page.locator('.sheets mark');
  await expect(mark).toContainText('$50,000');
  if (isMobile) {
    await page.getByRole('button', { name: 'Show in the text' }).click();
    await expect(mark).toBeFocused();
    await expect(mark).toBeInViewport();
    await page.getByRole('button', { name: 'Back to Spoilage' }).click();
    await expect(row(page, /^Spoilage \$/)).toBeFocused();
  } else {
    await expect(mark).toBeInViewport();
  }

  // A correction needs a valid amount, and the error belongs to the field.
  await page.getByRole('button', { name: 'Correct' }).click();
  const amount = page.getByRole('textbox', { name: 'Amount in dollars' });
  await amount.fill('none');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(amount).toHaveAccessibleDescription(/Enter an amount in dollars/);
  await checkPage(page);
  await amount.fill('45,000');
  // The button moves up while the message folds away, and a press in that moment can miss it.
  await expect(page.getByText('Enter an amount in dollars', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(row(page, /^Spoilage \$45,000 Corrected/)).toBeVisible();

  // The others one by one: after the last one comes back what was skipped.
  for (let count = 1; count < 18; count++) {
    await confirmed(page, count);
    await look(page);
    await agree(page);
  }
  await confirmed(page, 18);
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeFocused();
  await expect(row(page, /^Spoilage \$45,000 Corrected/)).toBeVisible();
  await checkPage(page);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeVisible();
});

test('an agent who agrees presses Enter once for each value that the policy states', async ({
  page,
}) => {
  await read(page, 'Harbor Thistle Grill');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  for (let count = 0; count < 18; count++) {
    await confirmed(page, count);
    // All that the agent needs is on the screen: the value, its source, the notes and the button.
    const confirm = openItem(page).getByRole('button', { name: /^Confirm / });
    const firstAnswer = openItem(page).getByRole('radio').first();
    await expect(confirm.or(firstAnswer)).toBeFocused();
    for (const part of ['.item-row', '.excerpt', '.notes', '.ant-btn-primary']) {
      const found = openItem(page).locator(part);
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
  const confirm = openItem(page).getByRole('button', { name: /^Confirm / });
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
    const confirm = openItem(page).getByRole('button', { name: /^Confirm \S/ });
    if (await confirm.count()) {
      await confirm.press('Enter');
      continue;
    }
    // The focus is on the first answer, so this needs no mouse and no searching.
    if (count > 0) await expect(openItem(page).getByRole('radio').first()).toBeFocused();
    else await openItem(page).getByRole('radio').first().focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Choose an answer.')).toBeVisible();
    if (chosen++ === 0) await checkPage(page);
    await page.keyboard.press('Space'); // selects the first answer
    await page.keyboard.press('ArrowUp'); // and wraps to the last: "I cannot tell"
    await expect(page.getByRole('radio', { name: 'I cannot tell from this policy' })).toBeChecked();
    await page.keyboard.press('Enter');
  }
  expect(chosen).toBeGreaterThan(0);
  await expect(page.getByText('Left unknown')).toHaveCount(chosen);
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeFocused();
});

test('other lines about an item can be read and shown in the text', async ({ page }) => {
  await read(page, 'Harbor Thistle Grill');
  await row(page, /^Spoilage \$/).click();
  await expect(openItem(page).getByText(/^May change this, page \d/)).toBeVisible();
  const others = openItem(page).locator('details');
  await others.locator('summary').click();
  const line = others.getByRole('listitem').last();
  await line.getByRole('button', { name: /^Show on page/ }).click();
  const mark = page.locator('.sheets mark');
  await expect(mark).toBeInViewport();
  await expect(mark).toHaveText((await line.locator('q').textContent()) ?? 'missing');
  await checkPage(page);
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
  await expect(page.getByRole('heading', { level: 1, name: 'Marigold Florist' })).toBeVisible();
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
