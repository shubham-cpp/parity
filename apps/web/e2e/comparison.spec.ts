import type { PolicyView } from '@parity/contracts';
import { expect, test } from '@playwright/test';

import {
  button,
  card,
  confirmedPolicy,
  currentValue,
  fits,
  openChapter,
  turned,
  value,
} from './agent-steps.ts';
import { checkPage, watchCsp } from './page-checks.ts';

test.beforeEach(({ page }) => watchCsp(page));

test('an agent takes the bakery from a confirmed policy to a review that is ready', async ({
  page,
}) => {
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(policy);
  const next = page.getByRole('link', { name: 'Answer the questions' });
  await next.hover();
  await checkPage(page);
  await next.click();
  // A carrier now lies under the pointer. Resting there, it would open that carrier's list.
  await page.mouse.move(0, 0);
  await expect(
    page.getByRole('heading', { level: 1, name: 'One form for 3 carriers' }),
  ).toBeFocused();
  await fits(page);

  // A follow-up comes and goes, and the typed text stays.
  await page.getByRole('radio', { name: 'Bakery' }).check();
  const food = page.getByRole('button', { name: /^Food and kitchen/ });
  await expect(food).toHaveText('Food and kitchen 0 of 4, 1 new');
  await openChapter(page, 'Food and kitchen');
  await expect(page.getByText('Because the business sells food')).toBeVisible();
  const inventory = page.getByRole('textbox', { name: /refrigerated and frozen/ });
  await inventory.fill('8');
  const frying = page.getByRole('radiogroup', { name: 'Is food deep-fried on site?' });
  const followUp = page.getByText('automatic fire suppression system over the fryers?', {
    exact: false,
  });
  await frying.getByText('Yes').click();
  await expect(followUp.last()).toBeVisible();
  await fits(page);
  await frying.getByText('No').click();
  await expect(page.getByRole('radiogroup', { name: /fire suppression/ })).toHaveCount(0);
  await expect(inventory).toHaveValue('8');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.reload();
  // Back where the first answer is missing.
  await expect(page.getByRole('heading', { level: 2, name: 'The business' })).toBeVisible();
  await openChapter(page, 'Food and kitchen');
  await expect(inventory).toHaveValue('8');

  await button(page, 'See the quotes').click();
  await expect(page.getByText(/questions without an answer/)).toBeVisible();
  await checkPage(page);

  await button(page, 'Use example answers').click();
  await expect(button(page, 'Replace my answers')).toBeFocused();
  await checkPage(page);
  await button(page, 'Replace my answers').click();
  await expect(page.getByText('17 of 17 questions answered')).toBeVisible();
  await expect(page.getByText('17 questions instead of 33')).toBeVisible();
  await button(page, 'See the quotes').click();

  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByText('The client pays $3,476 a year today.')).toBeVisible();
  await expect(card(page, 'Brindlemoor')).toContainText('$3,714 a year$238 more than today');
  await expect(card(page, 'Ferrowick')).toContainText('$3,083 a year$393 less than today');
  await expect(card(page, 'Northgale')).toContainText('$2,576 a year$900 less than today');
  await expect(card(page, 'Northgale')).toContainText(/Spoilage.*\$50,000.*\$10,000/);
  await expect(card(page, 'Northgale')).toContainText('Restore for $185 a year.');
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
  await button(page, 'Ask the client to accept this: Water backup').click();
  const reason = page.getByRole('textbox', { name: 'Why is this acceptable for the client?' });
  await expect(reason).toBeFocused();
  await reason.fill('Your inventory stands well above the floor, so a backup would damage little.');
  await checkPage(page);
  await page.getByRole('button', { name: 'Ask the client to accept', exact: true }).click();
  const deductible = page.getByRole('heading', { name: 'Property deductible' });
  await expect(deductible).toBeFocused();
  await expect(deductible).toBeInViewport();
  await button(page, 'Add: Property deductible lowered to $1,000').click();
  const ready = page.getByRole('region', { name: 'Ready for the client to review and sign' });
  await expect(ready).toBeFocused();
  await expect(ready).toBeInViewport();
  await expect(page.getByText('$2,901').first()).toBeVisible();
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

test('the open part of the form is in sight, and a step loses its tick with an answer', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^Skip ahead/ }).click();
  const steps = page.getByRole('navigation', { name: 'Steps' });
  const tick = steps.getByRole('listitem').filter({ hasText: 'Questions' }).locator('svg');
  await expect(tick).toBeVisible();
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Northgale’s quote' })).toBeVisible();
  await expect(tick).toBeVisible();

  await steps.getByRole('link', { name: 'Questions' }).click();
  const parts = page.getByRole('navigation', { name: 'Parts of the form' });
  for (const next of ['Property', 'Food and kitchen', 'People and driving']) {
    await button(page, `Next: ${next}`).click();
    await turned(page);
    await expect(parts.locator('[aria-current]')).toContainText(next);
    await expect(parts.locator('[aria-current]')).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole('textbox', { name: /^How many people work/ }).fill('');
  await expect(page.getByText('16 of 17 questions answered')).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  // What was known before is wrong now, also when the new answer never comes.
  await page.route('**/quotes', (route) => route.abort());
  await steps.getByRole('link', { name: 'Policy' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check each value' })).toBeVisible();
  await expect(tick).toBeHidden();
});

test('declines and missing answers stay with their own carrier', async ({ page }) => {
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(`${policy}/questions`);
  await button(page, 'Use example answers').click();
  await openChapter(page, 'Food and kitchen');
  await page
    .getByRole('radiogroup', { name: 'Is alcohol sold or served?' })
    .getByText('Yes')
    .click();
  const checks = page.getByRole('textbox', { name: 'How many insurance claims' });
  await openChapter(page, 'The business');
  await checks.fill('');
  await button(page, 'See the quotes').click();
  await expect(checks).toBeFocused();
  await expect(page.locator('.form-missing')).toContainText(
    'Ferrowick has all answers. Northgale and Brindlemoor still need answers',
  );
  await turned(page);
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

test('each carrier says what it still needs, for a mouse, a keyboard and a finger', async ({
  page,
  isMobile,
}) => {
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(`${policy}/questions#contents_value`);
  await expect(page.getByRole('textbox', { name: 'What would it cost' })).toBeFocused();
  await button(page, 'Same as the policy: $180,000').click();
  await expect(page.getByRole('textbox', { name: 'What would it cost' })).toHaveValue('180,000');

  const ferrowick = button(page, /^Ferrowick/);
  const list = page.locator('.carrier-list');
  const marked = page.locator('.question-marked');
  const employees = page.getByRole('textbox', { name: 'How many people work for the business?' });
  if (isMobile) {
    await page.setViewportSize({ width: 360, height: 740 });
    // In the middle of the screen, where the list fits neither above nor below.
    await ferrowick.evaluate((each) => {
      each.scrollIntoView({ block: 'center' });
    });
    await ferrowick.tap();
  } else {
    await ferrowick.hover();
    await expect(list).toContainText('It is a fictional carrier');
    await expect(marked).toHaveCount(3);
    await page.mouse.move(0, 0);
    await expect(list).toHaveCount(0);
    await expect(marked).toHaveCount(0);

    // Tabbing past it does not lead through every question. A press does.
    await button(page, /^Brindlemoor/).focus();
    await page.keyboard.press('Tab');
    await expect(ferrowick).toBeFocused();
    await expect(list).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(ferrowick).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(list.getByRole('button').first()).toBeFocused();

    // The list that is in use stays when the mouse passes another carrier.
    await button(page, /^Northgale/).hover();
    await page.waitForTimeout(500);
    await expect(list).toContainText('What Ferrowick asks.');
  }
  await expect(list).toContainText('Answered');
  await expect(list).toContainText('$180,000');
  // It is smaller while it fades in.
  await expect(page.locator('.carrier-popover')).toHaveCSS('opacity', '1');
  await expect(list).toBeInViewport({ ratio: 0.99 });
  await checkPage(page);
  await list.getByRole('button', { name: 'How many people work' }).click();
  await expect(employees).toBeFocused();
  await expect(employees).toBeInViewport({ ratio: 1 });
  await expect(list).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(list).toHaveCount(0);
});

test('a double click turns the form once, and a link works each time', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(`${policy}/questions`);
  await expect(page.getByRole('radiogroup').first()).toBeInViewport({ ratio: 1 });
  await button(page, 'Next: Property').dblclick();
  await expect(page.getByRole('heading', { level: 2, name: 'Property' })).toBeFocused();
  await turned(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Property' })).toBeVisible();
  await expect(page.locator('.form-main :checked')).toHaveCount(0);

  // As an address that is typed in, because the browser itself moves the focus after one.
  const follow = async (id: string) => {
    await page.goto(`${policy}/questions#${id}`);
    await page.waitForTimeout(300);
  };
  const employees = page.getByRole('textbox', { name: 'How many people work' });
  await follow('employees');
  await expect(employees).toBeFocused();
  await follow('staff_trips_per_week'); // in the same part
  await expect(page.getByRole('textbox', { name: 'How many trips a week' })).toBeFocused();
  await follow('contents_value');
  await expect(page.getByRole('textbox', { name: 'What would it cost' })).toBeFocused();
  await follow('employees');
  await expect(employees).toBeFocused();
});

test('a corrected policy value opens an accepted loss again, also for an old window', async ({
  page,
  context,
}) => {
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(`${policy}/questions`);
  await button(page, 'Use example answers').click();
  await button(page, 'See the quotes').click();
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();
  await button(page, 'Ask the client to accept this: Spoilage').click();
  await page.getByRole('textbox').fill('The client sells out every day.');
  await page.getByRole('button', { name: 'Ask the client to accept', exact: true }).click();
  await expect(button(page, 'Withdraw: Spoilage')).toBeVisible();
  const old = await context.newPage();
  await old.goto(`${policy}/quotes/northgale`);
  await button(old, 'Ask the client to accept this: Water backup').click();
  await old
    .getByRole('textbox')
    .fill('Your inventory stands well above the floor, so a backup would damage little.');

  await page.goto(`${policy}#spoilage`);
  const spoilage = value(page, 'spoilage');
  await spoilage.getByRole('button', { name: /^Change/ }).click();
  await page.getByRole('textbox', { name: 'Amount in dollars' }).fill('75,000');
  await spoilage.getByRole('button', { name: /^Confirm/ }).click();
  await expect(page.getByRole('heading', { name: 'Policy confirmed' })).toBeFocused();
  await page.getByRole('link', { name: 'Quotes' }).click();
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();
  await expect(button(page, 'Ask the client to accept this: Spoilage')).toBeVisible();
  await expect(button(page, 'Withdraw: Spoilage')).toHaveCount(0);

  // The old window still shows the accepted loss. Its decision is refused, and it catches up.
  await old.getByRole('button', { name: 'Ask the client to accept', exact: true }).click();
  await expect(old.getByText(/^Not saved, because something about this client/)).toBeVisible();
  await expect(old.getByRole('textbox')).toHaveValue(
    'Your inventory stands well above the floor, so a backup would damage little.',
  );
  await expect(button(old, 'Withdraw: Spoilage')).toHaveCount(0);
  await expect(card(old, 'Spoilage').first()).toContainText('$75,000');
});

test('a policy that is silent about a value can still become ready', async ({ page }) => {
  const policy = await confirmedPolicy(page, 'fernhollow-books');
  await page.goto(`${policy}/questions`);
  const choose = (question: string | RegExp, answer: string) =>
    page
      .getByRole('radiogroup', { name: question })
      .getByRole('radio', { name: answer, exact: true })
      .check();
  const fill = (question: string | RegExp, answer: string) =>
    page.getByRole('textbox', { name: question }).fill(answer);
  await choose('What kind of business is it?', 'Retail store');
  await expect(page.getByRole('radiogroup', { name: 'Is food deep-fried on site?' })).toHaveCount(
    0,
  );
  await fill('How many full years has the client been in business?', '6');
  await fill('What were total sales in the last 12 months?', '410,000');
  await fill('How many insurance claims', '1');
  await choose('Does the business rent all of its premises?', 'Yes');
  await choose(/card payments/, 'No');
  await button(page, 'Next: Property').click();
  await turned(page);
  await fill('What would it cost to replace all equipment', '90,000');
  await choose(/below ground/, 'No');
  await choose(/markets/, 'No');
  await button(page, 'Next: Food and kitchen').click();
  await turned(page);
  await choose(/alcohol/, 'No');
  await choose(/Would work stop/, 'No');
  await fill(/refrigerated and frozen/, '0');
  await button(page, 'Next: People and driving').click();
  await turned(page);
  await fill('How many trips a week', '0');
  await fill('How many people work for the business?', '4');
  await expect(button(page, /✓ All answered$/)).toHaveCount(3);
  await button(page, 'See the quotes').click();
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();

  const silent = card(page, 'Business income waiting period');
  await expect(silent).toContainText('Unclear');
  await expect(silent).toContainText('The current policy does not say');
  await checkPage(page);
  await button(page, 'Add: Property deductible lowered to $1,000').click();
  // Nobody has to invent a value: the client accepts in writing what the policy leaves open.
  for (const item of [
    'Business income waiting period',
    'Water backup',
    'Cyber incident',
    'Hired and non-owned auto',
  ]) {
    await expect(page.getByRole('heading', { name: item, exact: true })).toBeFocused();
    await button(page, `Ask the client to accept this: ${item}`).click();
    await page.getByRole('textbox').fill('The old policy is silent. The client knows this quote.');
    await page.getByRole('button', { name: 'Ask the client to accept', exact: true }).click();
  }
  await expect(page.getByText('Ready for the client to review and sign')).toBeVisible();
  await expect(page.getByText('The client has to accept 4 changes in writing:')).toBeVisible();
  await expect(silent).toContainText('Unclear');
  await checkPage(page);
});

test('what has the focus is never out of sight', async ({ page, isMobile }) => {
  test.skip(isMobile);
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(`${policy}/questions`);
  await button(page, 'Use example answers').click();
  await button(page, 'See the quotes').click();
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();
  // On a narrow page the bar at the bottom must not lie over it.
  await page.setViewportSize({ width: 768, height: 700 });
  await page.getByRole('heading', { level: 1 }).click();
  const bar = page.getByRole('link', { name: 'Next one' });
  let reached = 0;
  while (reached < 50 && !(await bar.evaluate((link) => link === document.activeElement))) {
    await page.keyboard.press('Tab');
    const isCovered = await page.evaluate(() => {
      const focused = document.activeElement;
      const cover = document.querySelector('.review-bar');
      if (!focused || !cover || cover.contains(focused)) return false;
      return focused.getBoundingClientRect().bottom > cover.getBoundingClientRect().top;
    });
    expect(isCovered, await page.locator(':focus').innerText()).toBe(false);
    reached++;
  }
  expect(reached).toBeGreaterThan(8);

  await page.setViewportSize({ width: 1280, height: 900 });
  for (const [item, next] of [
    ['Spoilage', 'Water backup'],
    ['Water backup', 'Property deductible'],
  ] as const) {
    await button(page, `Ask the client to accept this: ${item}`).click();
    await page.getByRole('textbox').fill('The client agreed to this by phone.');
    await page.getByRole('button', { name: 'Ask the client to accept', exact: true }).click();
    const heading = page.getByRole('heading', { name: next, exact: true });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport({ ratio: 1 });
  }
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
  const item = currentValue(page);
  let forms = 0;
  for (let count = 0; count < 18; count++) {
    await expect(page.getByText(`${count} of 18 values confirmed`)).toBeVisible();
    await page.waitForTimeout(450); // an item takes no press in the moment after it appears
    const unknown = item.getByRole('radio', { name: 'I cannot tell from this policy' });
    if (await unknown.count()) {
      forms++;
      await expect(item.locator('.item-label')).toBeInViewport({ ratio: 0.99 });
      await expect(item.locator('[type=submit]')).toBeInViewport({ ratio: 0.99 });
      await unknown.check();
    }
    await item.getByRole('button', { name: /^Confirm/ }).click();
  }
  expect(forms).toBeGreaterThan(1);
});
