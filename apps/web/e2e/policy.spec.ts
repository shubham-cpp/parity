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
  const mark = page.locator('mark');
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
  const amount = page.getByRole('textbox', { name: 'Amount in dollars' });
  await amount.fill('none');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(amount).toHaveAccessibleDescription(/Enter an amount in dollars/);
  await checkPage(page);
  await amount.fill('45,000');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(row(page, /^Spoilage \$45,000 Corrected/)).toBeVisible();

  // The others follow together, and the correction stays.
  await page.getByRole('button', { name: /^Confirm these \d+$/ }).click();
  await expect(page.getByText('18 of 18 values confirmed')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeFocused();
  await expect(row(page, /^Spoilage \$45,000 Corrected/)).toBeVisible();
  await checkPage(page);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeVisible();
});

test('items without a source are decided one at a time, with the keyboard', async ({ page }) => {
  await read(page, 'Fernhollow Books');
  const single = page.getByRole('region', { name: 'Check one by one' });
  const open = await single.getByRole('listitem').count();
  expect(open).toBeGreaterThan(0);
  await page.getByRole('button', { name: /^Confirm these \d+$/ }).click();
  await expect(page.getByText(`${18 - open} of 18 values confirmed`)).toBeVisible();

  // Confirming moves the focus to the next item, so this needs no mouse and no searching.
  for (let left = open; left > 0; left--) {
    const current = page.locator('.item-row:focus');
    await expect(current).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space'); // selects the first answer
    await page.keyboard.press('ArrowUp'); // and wraps to the last: "I cannot tell"
    await expect(page.getByRole('radio', { name: 'I cannot tell from this policy' })).toBeChecked();
    if (left === open) await checkPage(page);
    await page.keyboard.press('Enter');
    await expect(page.getByText(`${18 - left + 1} of 18 values confirmed`)).toBeVisible();
  }
  await expect(single.getByText('Left unknown')).toHaveCount(open);
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeFocused();
});

test('a value that needs a look is filled in, with every other line about the item', async ({
  page,
}) => {
  await read(page, 'Harbor Thistle Grill');
  await row(page, /^Spoilage \$/).click();
  await expect(page.getByRole('textbox', { name: 'Amount in dollars' })).not.toHaveValue('');
  const others = page.getByRole('region', { name: 'Other lines that may be about this' });
  const line = others.getByRole('figure').last();
  await line.getByRole('button', { name: 'Show in the text' }).click();
  await expect(page.locator('mark')).toBeInViewport();
  const quoted = (await line.locator('blockquote').textContent()) ?? 'missing';
  await expect(page.locator('mark')).toHaveText(quoted);
  await checkPage(page);
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByText('1 of 18 values confirmed')).toBeVisible();
});

test('the demo takes its own samples as files, and says why it takes no others', async ({
  page,
}) => {
  await page.goto('/policies/new');
  const input = page.locator('input[type=file]');
  const pdf = { name: 'policy.pdf', mimeType: 'application/pdf' };
  await input.setInputFiles({ ...pdf, buffer: Buffer.from('%PDF-1.7 someone’s real policy') });
  await expect(page.getByRole('alert')).toContainText('Google may use');
  await expect(page.getByRole('button', { name: 'Choose a PDF' })).toHaveAccessibleDescription(
    /Google may use/,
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
