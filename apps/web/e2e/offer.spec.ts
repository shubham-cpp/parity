import { devices, expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';

import { button, card, confirmedPolicy, openChapter, value } from './agent-steps.ts';
import { checkPage, watchCsp } from './page-checks.ts';

test.beforeEach(({ page, isMobile }) => {
  // These tests open their own phone for the client, beside the agent's computer.
  test.skip(isMobile);
  return watchCsp(page);
});

/** Northgale's quote for the bakery, with two things restored and one for the client to accept. */
async function readyReview(page: Page) {
  const policy = await confirmedPolicy(page, 'juniper-street-bakery');
  await page.goto(`${policy}/questions`);
  await button(page, 'Use example answers').click();
  await button(page, 'See the quotes').click();
  await page.getByRole('link', { name: 'Open Northgale’s quote' }).click();
  await button(page, 'Add: Spoilage increased to $50,000').click();
  await accept(
    page,
    'Water backup',
    'Your inventory stands well above the floor, so a backup would damage little.',
  );
  await button(page, 'Add: Property deductible lowered to $1,000').click();
  return policy;
}

async function accept(page: Page, item: string, reason: string) {
  await button(page, `Ask the client to accept this: ${item}`).click();
  await page.getByRole('textbox').fill(reason);
  await page.getByRole('button', { name: 'Ask the client to accept', exact: true }).click();
}

/** Sends it, and returns what the client would get. */
async function send(page: Page) {
  await button(page, 'Send to the client').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sent to the client');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  return page.getByRole('textbox', { name: 'Link for the client' }).inputValue();
}

/** The client has a device of their own, so nothing of the agent's is on it. */
async function phone(browser: Browser) {
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    viewport: { width: 360, height: 740 },
  });
  const page = await context.newPage();
  await watchCsp(page);
  return page;
}

const widths = async (page: Page) => {
  const before = page.viewportSize();
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await checkPage(page);
  }
  if (before) await page.setViewportSize(before);
};
const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** On paper there is the confirmation, and nothing around it. */
async function checkPrint(page: Page) {
  await page.emulateMedia({ media: 'print' });
  const around = await page.evaluate(() =>
    [...document.querySelectorAll('body *')].flatMap((each) =>
      !each.closest('.record') &&
      !each.querySelector('.record') &&
      each.checkVisibility({ visibilityProperty: true })
        ? [each.outerHTML.slice(0, 80)]
        : [],
    ),
  );
  expect(around).toEqual([]);
  await expect(page.getByRole('article')).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(0);
  await page.emulateMedia({ media: null });
}
const progress = (page: Page) => page.getByRole('region', { name: 'Progress' });

test('the bakery goes from a ready review to a bound policy, on two devices', async ({
  page,
  browser,
}) => {
  const policy = await readyReview(page);
  const link = await send(page);
  expect(link).toMatch(/\/offer#[\w-]{43}$/);
  await expect(page.getByRole('figure', { name: /QR code/ }).locator('svg')).toBeVisible();
  await expect(page.getByText('The client has not signed yet.')).toBeVisible();
  await expect(button(page, /bind/i)).toHaveCount(0);
  await widths(page);
  const day = await page.getByText(/starting on/).textContent();
  const starts = /starting on (\w+ \d+, \d{4})/.exec(day ?? '')?.[1] ?? 'missing';

  const client = await phone(browser);
  const asked: string[] = [];
  client.on('request', (request) => asked.push(`${request.url()} ${request.headers().referer}`));
  await client.goto(link);
  await expect(title(client)).toHaveText('You would pay $575 less a year and give up 1 thing');
  await expect(client.getByText('$2,901 a year').first()).toBeVisible();
  await expect(client.getByText(`It starts on ${starts}`)).toBeVisible();
  const water = card(client, 'Water backup');
  await expect(water).toContainText('Today$25,000New policyNot covered');
  await expect(water).toContainText(
    'Your agent’s reasonYour inventory stands well above the floor, so a backup would damage little.',
  );
  await widths(client);
  // The agent hears of it without doing anything.
  await expect(title(page)).toHaveText('The link was opened', { timeout: 10_000 });

  // Each thing that is missing gets the focus, and nothing is sent.
  const sign = client.getByRole('button', { name: 'Sign', exact: true });
  await sign.click();
  const yes = client.getByRole('radio', { name: 'I accept this' });
  await expect(yes).toBeFocused();
  await expect(client.getByText('Choose one for Water backup.')).toBeVisible();
  await checkPage(client);
  await yes.check();
  await sign.click();
  const name = client.getByRole('textbox', { name: 'Your full name' });
  await expect(name).toBeFocused();
  await expect(name).toHaveCSS('border-top-color', 'rgb(162, 55, 23)');
  await name.fill('Maria Lopez');
  await sign.click();
  const agree = client.getByRole('checkbox', { name: /^I have read what changes/ });
  await expect(agree).toBeFocused();
  await agree.check();
  await checkPage(client);
  await sign.click();
  await expect(title(client)).toHaveText('You signed');
  await expect(title(client)).toBeFocused();
  await widths(client);

  // Everything about this client is locked meanwhile.
  await expect(title(page)).toHaveText('The client signed', { timeout: 10_000 });
  await expect(progress(page)).toContainText('Signed as Maria Lopez');
  await widths(page);
  await page.getByRole('link', { name: 'See the review you sent' }).click();
  await expect(page.getByText(/The client signed an offer, so nothing/)).toBeVisible();
  await expect(button(page, 'Withdraw: Water backup')).toBeDisabled();
  await expect(button(page, 'Remove: Spoilage increased to $50,000')).toBeDisabled();
  await checkPage(page);
  await page.getByRole('link', { name: 'Questions' }).click();
  await openChapter(page, 'People and driving');
  await expect(page.getByRole('textbox', { name: /How many people work/ })).toBeDisabled();
  await checkPage(page);
  await page.goto(`${policy}#spoilage`);
  const spoilage = value(page, 'spoilage');
  await expect(spoilage.getByRole('button', { name: /^Change/ })).toBeDisabled();
  await page.locator('#spoilage-words').click();
  await expect(button(page, 'Show in the text')).toBeEnabled();
  await checkPage(page);

  await page.getByRole('link', { name: 'Client' }).click();
  await button(page, 'Pay and bind (demo)').click();
  await expect(title(page)).toHaveText('The policy is bound');
  await expect(title(page)).toBeFocused();
  const record = page.getByRole('article', { name: 'Policy confirmation' });
  await expect(record).toContainText(/DEMO-\d{8}/);
  await expect(record).toContainText('$2,901 a year');
  await expect(record).toContainText('Before: $25,000. Now: Not covered.');
  await expect(record).toContainText('Spoilage increased to $50,000');
  await expect(record).toContainText('Maria Lopez');
  await expect(record).toContainText(`Starts${starts}`);
  await expect(button(page, 'Take the offer back')).toHaveCount(0);
  await widths(page);
  await checkPrint(page);

  await button(client, 'Check if it is complete').click();
  await expect(title(client)).toHaveText('Your new policy with Northgale is set up');
  const number = await record.getByText(/DEMO-\d{8}/).textContent();
  await expect(client.getByText(number ?? '')).toBeVisible();
  await widths(client);

  await checkPrint(client);

  // The secret went nowhere but into a header, and nothing came from another host.
  const secret = link.split('#')[1] ?? '';
  expect(asked.length).toBeGreaterThan(5);
  expect(asked.filter((url) => url.includes(secret))).toEqual([]);
  expect(asked.filter((url) => !url.startsWith(new URL(link).origin))).toEqual([]);

  // The same bakery can be run again at once, and the client keeps what they signed.
  await button(page, 'Start a fresh demo').click();
  await widths(page);
  await button(page, 'Start fresh').click();
  await button(page, 'Read policy Juniper Street Bakery').click();
  await expect(page.getByText('0 of 18 values confirmed')).toBeVisible();
  await client.goto('about:blank');
  await client.goto(link);
  await expect(client.getByText(number ?? '')).toBeVisible();
});

test('the agent chooses the first day, and is asked before they leave an offer behind', async ({
  page,
  browser,
}) => {
  const policy = await readyReview(page);
  const field = page.getByLabel('New policy starts');
  const [first, last] = [await field.getAttribute('min'), await field.getAttribute('max')];
  await field.fill('2020-01-01');
  await button(page, 'Send to the client').click();
  await expect(page.getByText(/^Choose a day from/)).toBeVisible();
  await expect(field).toBeFocused();
  await widths(page);
  expect(Date.parse(last ?? '') - Date.parse(first ?? '')).toBe(90 * 24 * 60 * 60 * 1000);
  await field.fill(last ?? '');
  const link = await send(page);

  await page.goto(`${policy}/quotes`);
  await button(page, 'Start a fresh demo').click();
  await expect(page.getByRole('group', { name: /An offer is still out/ })).toBeFocused();
  await widths(page);
  await button(page, 'Keep this demo').click();
  await expect(button(page, 'Start a fresh demo')).toBeFocused();
  await button(page, 'Start a fresh demo').click();
  await button(page, 'Leave the offer and start fresh').click();
  await expect(title(page)).toHaveText('Choose a policy to read');

  // The link still works, and the offer can be signed.
  const client = await phone(browser);
  await client.goto(link);
  await client.getByRole('radio', { name: 'I accept this' }).check();
  await client.getByRole('textbox', { name: 'Your full name' }).fill('Maria Lopez');
  await client.getByRole('checkbox').check();
  await client.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(title(client)).toHaveText('You signed');
});

test('the client sends it back, the agent changes it, and only the new link can be signed', async ({
  page,
  browser,
}) => {
  await readyReview(page);
  const old = await send(page);
  const client = await phone(browser);
  await client.goto(old);
  await client.getByRole('radio', { name: 'I don’t accept this' }).check();
  await expect(client.getByRole('heading', { name: 'Send it back to your agent' })).toBeVisible();
  await client.getByRole('textbox').fill('We had a flood from the drain in 2023.');
  await widths(client);
  await client.getByRole('button', { name: 'Send it back' }).click();
  await expect(title(client)).toHaveText('You sent it back');
  await expect(title(client)).toBeFocused();
  await widths(client);

  await expect(title(page)).toHaveText('The client sent it back', { timeout: 10_000 });
  await expect(page.getByText('We had a flood from the drain in 2023.')).toBeVisible();
  await widths(page);
  await button(page, 'Take the offer back').click();
  await expect(button(page, 'Take it back')).toBeFocused();
  await checkPage(page);
  await button(page, 'Leave it').click();
  await expect(button(page, 'Take the offer back')).toBeFocused();
  await button(page, 'Take the offer back').click();
  await button(page, 'Take it back').click();
  await expect(title(page)).toHaveText('Northgale’s quote');
  await expect(title(page)).toBeFocused();
  const returned = page.getByRole('region', { name: 'The client sent this quote back' });
  await expect(returned).toContainText('Water backup');
  await expect(returned).toContainText('We had a flood from the drain in 2023.');
  await widths(page);

  await client.reload();
  await expect(title(client)).toHaveText('This link does not work');
  await widths(client);

  // The panel has the most in it now. Nothing in it may need a scroll bar of its own.
  expect(
    await page
      .locator('.review-aside')
      .evaluate((aside) => aside.scrollHeight - aside.clientHeight),
  ).toBe(0);

  // The same offer does not go out again just like that.
  await button(page, 'Send to the client').click();
  await expect(page.getByRole('alert')).toContainText('The client sent back exactly this offer');
  await checkPage(page);

  // Northgale cannot cover this, so the agent offers the quote that does.
  await page.getByRole('link', { name: 'All quotes' }).click();
  await page.getByRole('link', { name: 'Open Brindlemoor’s quote' }).click();
  const link = await send(page);
  expect(link).not.toBe(old);
  await client.goto(link);
  await expect(title(client)).toHaveText('You would pay $238 more a year');
  const last = client.getByRole('region', { name: 'You sent an offer back' });
  await expect(last).toContainText('We had a flood from the drain in 2023.');
  await expect(last).toContainText('Then: Not coveredNow: $25,000, the same as today');
  await expect(client.getByRole('radio')).toHaveCount(0);
  // The answers are one tap away from the box that confirms them.
  await button(client, /^Check the \d+ answers$/).click();
  await expect(client.getByText('How many people work', { exact: false })).toBeVisible();
  await widths(client);
  await client.getByRole('textbox', { name: 'Your full name' }).fill('Maria Lopez');
  await client.getByRole('checkbox').check();
  await client.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(title(client)).toHaveText('You signed');
  await expect(title(page)).toHaveText('The client signed', { timeout: 10_000 });
});

test('the client’s page fits a narrow screen, large text and a long address in a reason', async ({
  page,
  browser,
}) => {
  const policy = await readyReview(page);
  const address = `https://example.com/${'a-very-long-address'.repeat(5)}`;
  await page.goto(`${policy}/quotes/northgale`);
  await button(page, 'Withdraw: Water backup').click();
  await accept(page, 'Water backup', `See ${address}`);
  await button(page, 'Withdraw: Water backup').waitFor();
  const client = await phone(browser);
  await client.goto(await send(page));
  const everywhere = async () => {
    await client.evaluate(() => {
      for (const details of document.querySelectorAll('details')) details.open = true;
    });
    for (const [width, size] of [
      [360, '200%'],
      [180, '100%'],
    ] as const) {
      await client.setViewportSize({ width, height: 740 });
      await client.evaluate((fontSize) => {
        document.documentElement.style.fontSize = fontSize;
      }, size);
      await checkPage(client);
    }
    await client.setViewportSize({ width: 360, height: 740 });
  };
  await expect(client.getByText(address)).toBeVisible();
  await everywhere();
  await client.getByRole('radio', { name: 'I don’t accept this' }).check();
  await client.getByRole('textbox').fill(address);
  await everywhere();
  await client.getByRole('radio', { name: 'I accept this' }).check();
  await client.getByRole('textbox', { name: 'Your full name' }).fill('Maria Lopez');
  await client.getByRole('checkbox').check();
  await client.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(title(client)).toHaveText('You signed');
  await everywhere();
});

test('the secret leaves the address, and a reload loses nothing', async ({ page, browser }) => {
  await readyReview(page);
  const first = await send(page);
  const client = await phone(browser);
  await client.goto(first);
  await expect(title(client)).toContainText('You would pay');
  expect(new URL(client.url()).hash).toBe('');
  await client.getByRole('radio', { name: 'I accept this' }).check();
  await client.getByRole('textbox', { name: 'Your full name' }).fill('Maria Lopez');
  await client.reload();
  await expect(client.getByRole('radio', { name: 'I accept this' })).toBeChecked();
  await expect(client.getByRole('textbox')).toHaveValue('Maria Lopez');

  // Another link in the same tab, while the first one no longer works.
  await button(page, 'Take the offer back').click();
  await button(page, 'Take it back').click();
  await expect(title(page)).toHaveText('Northgale’s quote');
  const second = await send(page);
  await client.reload();
  await expect(title(client)).toHaveText('This link does not work');
  await client.goto(second);
  await expect(title(client)).toContainText('You would pay');
  expect(new URL(client.url()).hash).toBe('');
  await client.reload();
  await expect(title(client)).toContainText('You would pay');
});

test('the client’s page says so when its script does not load', async ({ page }) => {
  await page.route(/\/assets\/.*\.js/, (route) => route.abort());
  await page.goto('/offer#anything');
  await expect(page.getByText('Loading your offer…')).toBeVisible();
  const text = page.getByText(/did not load/);
  await expect(text).toBeHidden();
  await expect(text).toBeVisible({ timeout: 15_000 });
  await checkPage(page);
});

test('lost replies lose nothing: not the ticks, the name, the signature or the policy', async ({
  page,
  browser,
}) => {
  await readyReview(page);
  const link = await send(page);
  const client = await phone(browser);
  await client.goto(link);
  await client.getByRole('radio', { name: 'I accept this' }).check();
  await client.getByRole('textbox', { name: 'Your full name' }).fill('Maria Lopez');
  await client.getByRole('checkbox').check();

  // Nothing reaches the server.
  const sign = client.getByRole('button', { name: 'Sign', exact: true });
  await client.context().setOffline(true);
  await sign.click();
  await expect(client.getByRole('alert')).toContainText('your answer may not have arrived');
  await expect(client.getByRole('radio', { name: 'I accept this' })).toBeChecked();
  await expect(client.getByRole('checkbox')).toBeChecked();
  await expect(client.getByRole('textbox')).toHaveValue('Maria Lopez');
  await checkPage(client);
  await client.context().setOffline(false);

  // The server signs, and its reply gets lost.
  const loseReply = async (on: Page, url: string) =>
    on.route(url, async (route) => {
      await route.fetch();
      await route.abort();
    });
  await loseReply(client, '**/client-offer/signature');
  await sign.click();
  await expect(title(client)).toHaveText('You signed');

  await expect(title(page)).toHaveText('The client signed', { timeout: 10_000 });
  await loseReply(page, '**/offer/binding?*');
  await button(page, 'Pay and bind (demo)').click();
  await expect(title(page)).toHaveText('The policy is bound');
  await expect(page.getByText('but the policy was bound')).toBeVisible();
  await expect(title(page)).toBeFocused();

  // A window without the link, such as one opened later, still has the state.
  const other = await page.context().newPage();
  await other.goto(page.url());
  await expect(title(other)).toHaveText('The policy is bound');
});
