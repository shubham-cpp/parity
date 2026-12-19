import type { PolicyView, ReadPolicy } from '@parity/contracts';
import { expect, test, type Page } from '@playwright/test';
import { checkPage, watchCsp } from './page-checks.ts';

test.beforeEach(({ page }) => watchCsp(page));

/** A policy with every value confirmed as it was read. The pages for that have their own tests. */
async function confirmedPolicy(page: Page, sampleId: string) {
  await page.request.post('/api/v1/demo');
  const reply = await page.request.post('/api/v1/policies', { data: { sampleId } });
  const { id, items } = (await reply.json()) as ReadPolicy;
  for (const [itemId, { value }] of Object.entries(items)) {
    const data = { itemId, read: value, value };
    expect((await page.request.patch(`/api/v1/policies/${id}`, { data })).ok()).toBe(true);
  }
  return `/policies/${id}`;
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const card = (page: Page, name: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
/** The phone run checks the narrow width and the desktop run the others. */
const fits = async (page: Page) => {
  const before = page.viewportSize();
  for (const width of before && before.width < 768 ? [360] : [768, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await checkPage(page);
  }
  if (before) await page.setViewportSize(before);
};

test('an agent takes the bakery from a confirmed policy to a review that is ready', async ({
  page,
}) => {
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(policy);
  const next = page.getByRole('link', { name: 'Answer the questions' });
  await next.hover();
  await checkPage(page);
  await next.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'One form for 3 carriers' }),
  ).toBeFocused();
  await fits(page);

  // A follow-up comes and goes, and the typed text stays.
  const employees = page.getByRole('textbox', { name: 'How many people work for the business?' });
  await employees.fill('8');
  await page.getByRole('radio', { name: 'Bakery' }).check();
  const frying = page.getByRole('radiogroup', { name: 'Is food deep-fried on site?' });
  const followUp = page.getByText('automatic fire suppression system over the fryers?', {
    exact: false,
  });
  await frying.getByText('Yes').click();
  await expect(followUp.last()).toBeVisible();
  await frying.getByText('No').click();
  await expect(page.getByRole('radiogroup', { name: /fire suppression/ })).toHaveCount(0);
  await expect(employees).toHaveValue('8');
  await page.reload();
  await expect(employees).toHaveValue('8');

  await button(page, 'See the quotes').click();
  await expect(page.getByText(/questions without an answer/)).toBeVisible();
  await checkPage(page);

  await button(page, 'Use example answers').click();
  await expect(page.getByText('17 of 17 questions answered')).toBeVisible();
  await expect(page.getByText('17 questions instead of 33')).toBeVisible();
  await button(page, 'See the quotes').click();

  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByText('The client pays $3,476 a year today.')).toBeVisible();
  await expect(card(page, 'Brindlemoor')).toContainText('$3,714 a year$238 more than today');
  await expect(card(page, 'Ferrowick')).toContainText('$3,083 a year$393 less than today');
  await expect(card(page, 'Northgale')).toContainText('$2,576 a year$900 less than today');
  await expect(card(page, 'Northgale')).toContainText('$50,000 today, $10,000 in this quote');
  await fits(page);

  // The waiting period is better at Brindlemoor, and nothing is open there.
  await page.getByRole('link', { name: 'Open Brindlemoor’s quote' }).click();
  const waiting = card(page, 'Business income waiting period');
  await expect(waiting).toContainText('72 hours');
  await expect(waiting).toContainText('24 hours');
  await expect(page.getByText('Ready for the client to review and sign')).toBeVisible();
  await page.getByRole('link', { name: 'All quotes' }).click();

  // Northgale: restore one, restore another, ask the client to accept the third.
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Northgale’s quote' })).toBeFocused();
  await fits(page);
  await expect(card(page, 'Spoilage').first()).toContainText('$185 more a year, so $2,761 in all');
  await button(page, 'Add: Spoilage increased to $50,000').click();
  await expect(page.getByRole('status').first()).toContainText('The price is now $2,761 a year');
  await expect(page.getByRole('heading', { name: 'Water backup' })).toBeFocused();
  await button(page, 'Add: Property deductible lowered to $1,000').click();
  await expect(page.getByRole('heading', { name: 'Water backup' })).toBeFocused();
  await button(page, 'Ask the client to accept this: Water backup').click();
  const reason = page.getByRole('textbox', { name: 'Why is this acceptable for the client?' });
  await expect(reason).toBeFocused();
  await reason.fill('Nothing is kept below ground.');
  await checkPage(page);
  await page.getByRole('button', { name: 'Ask the client to accept', exact: true }).click();
  const ready = page.getByRole('region', { name: 'Ready for the client to review and sign' });
  await expect(ready).toBeFocused();
  await expect(ready).toBeInViewport();
  await fits(page);

  await button(page, 'Withdraw: Water backup').click();
  await expect(page.getByRole('heading', { name: 'Water backup' })).toBeFocused();
  await expect(ready).toHaveCount(0);
  await button(page, 'Remove: Spoilage increased to $50,000').click();
  await expect(page.getByRole('heading', { name: 'Spoilage', exact: true })).toBeFocused();
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: /^2 things to resolve/ })).toBeVisible();
  await page.getByRole('link', { name: 'All quotes' }).click();

  // Ferrowick leaves one value out, and the agent supplies it.
  await page.getByRole('link', { name: 'Open Ferrowick’s quote' }).click();
  const auto = card(page, 'Hired and non-owned auto');
  await auto.getByRole('radio', { name: 'It states an amount' }).check();
  await auto.getByRole('textbox', { name: 'Amount in dollars' }).fill('1,000,000');
  await button(page, 'Save this value').click();
  await expect(ready).toBeFocused();
  await expect(auto).toContainText('Supplied by you');
  await checkPage(page);
});

test('declines and missing answers stay with their own carrier', async ({ page }) => {
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(`${policy}/questions`);
  await button(page, 'Use example answers').click();
  await page
    .getByRole('radiogroup', { name: 'Is alcohol sold or served?' })
    .getByText('Yes')
    .click();
  const checks = page.getByRole('textbox', { name: 'How many insurance claims' });
  await checks.fill('');
  await button(page, 'See the quotes').click();
  await expect(checks).toBeFocused();
  await button(page, 'See the quotes without them').click();
  await expect(card(page, 'Ferrowick')).toContainText('$3,083');
  await expect(card(page, 'Brindlemoor')).toContainText('Needs 1 more answer');
  await fits(page);

  await card(page, 'Brindlemoor').getByRole('link').click();
  await expect(checks).toBeFocused();
  await checks.fill('0');
  // Leaving at once must not lose the last answer.
  await page.getByRole('link', { name: 'Quotes' }).click();
  await expect(card(page, 'Brindlemoor')).toContainText('$3,714');
  await expect(card(page, 'Northgale')).toContainText('that sell or serve alcohol');
});

test('a corrected policy value opens an accepted loss again', async ({ page }) => {
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(`${policy}/questions`);
  await button(page, 'Use example answers').click();
  await button(page, 'See the quotes').click();
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();
  await button(page, 'Ask the client to accept this: Spoilage').click();
  await page.getByRole('textbox').fill('The client sells out every day.');
  await page.getByRole('button', { name: 'Ask the client to accept', exact: true }).click();
  await expect(button(page, 'Withdraw: Spoilage')).toBeVisible();

  await page.goto(`${policy}#spoilage`);
  await button(page, 'Change').click();
  await page.getByRole('textbox', { name: 'Amount in dollars' }).fill('75,000');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeFocused();
  await page.getByRole('link', { name: 'Quotes' }).click();
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();
  await expect(page.getByText(/Open again: a value changed/)).toBeVisible();
  await expect(button(page, 'Withdraw: Spoilage')).toHaveCount(0);
});

test('the pages say what is wrong when there is nothing to compare', async ({ page }) => {
  await page.goto(`/policies/${'0'.repeat(24)}/quotes`);
  await expect(page.getByRole('heading', { name: 'This demo has ended' })).toBeVisible();
  await page.request.post('/api/v1/demo');
  const data = { sampleId: 'wren-and-alder-studio' };
  const reply = await page.request.post('/api/v1/policies', { data });
  const { id } = (await reply.json()) as PolicyView;
  await page.goto(`/policies/${id}/questions`);
  await expect(page.getByRole('heading', { name: 'Confirm the policy first' })).toBeVisible();
  await checkPage(page);
});

test('forms for refused values fit a small phone', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/policies/new');
  await button(page, /^Read policy Wren/).click();
  const item = page.locator('.item-open');
  let forms = 0;
  for (let count = 0; count < 18; count++) {
    await expect(page.getByText(`${count} of 18 values confirmed`)).toBeVisible();
    await page.waitForTimeout(450); // an item takes no press in the moment after it appears
    const unknown = item.getByRole('radio', { name: 'I cannot tell from this policy' });
    if (await unknown.count()) {
      forms++;
      await expect(item.locator('.item-row')).toBeInViewport({ ratio: 0.99 });
      await expect(item.locator('.ant-btn-primary')).toBeInViewport({ ratio: 0.99 });
      await unknown.check();
    }
    await item.locator('.ant-btn-primary').click();
  }
  expect(forms).toBeGreaterThan(1);
});
