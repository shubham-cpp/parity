import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { button, card, confirmedPolicy } from './agent-steps.ts';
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
  await accept(page, 'Water backup', 'Nothing is kept below ground.');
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

  const client = await phone(browser);
  const asked: string[] = [];
  client.on('request', (request) => asked.push(`${request.url()} ${request.headers().referer}`));
  await client.goto(link);
  await expect(title(client)).toHaveText('You would pay $575 less a year and give up 1 thing');
  await expect(client.getByText('$2,901 a year').first()).toBeVisible();
  const water = card(client, 'Water backup');
  await expect(water).toContainText('Today$25,000New policyNot covered');
  await expect(water).toContainText('Your agent’s reasonNothing is kept below ground.');
  await widths(client);
  // The agent hears of it without doing anything.
  await expect(title(page)).toHaveText('The client opened the offer', { timeout: 10_000 });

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
  await expect(page.getByRole('textbox', { name: /How many people work/ })).toBeDisabled();
  await checkPage(page);
  await page.goto(`${policy}#spoilage`);
  await expect(button(page, 'Change')).toBeDisabled();
  await expect(button(page, 'Show in the text')).toBeEnabled();
  await checkPage(page);

  await page.getByRole('link', { name: 'Client' }).click();
  await button(page, 'Pay and bind (demo)').click();
  await expect(title(page)).toHaveText('The policy is bound');
  await expect(title(page)).toBeFocused();
  const record = page.getByRole('article', { name: 'Policy confirmation' });
  await expect(record).toContainText(/DEMO-\d{8}/);
  await expect(record).toContainText('$2,901 a year');
  await expect(record).toContainText('$25,000 before, not covered now');
  await expect(record).toContainText('Maria Lopez');
  await expect(button(page, 'Take the offer back')).toHaveCount(0);
  await widths(page);

  await button(client, 'Check if it is complete').click();
  await expect(title(client)).toHaveText('Your policy with Northgale is in place');
  const number = await record.getByText(/DEMO-\d{8}/).textContent();
  await expect(client.getByText(number ?? '')).toBeVisible();
  await widths(client);

  // On paper there is the confirmation, and nothing around it.
  await client.emulateMedia({ media: 'print' });
  await expect(client.getByRole('article')).toBeVisible();
  await expect(title(client)).toBeHidden();
  await expect(client.getByRole('button')).toHaveCount(0);

  // The secret went nowhere but into a header, and nothing came from another host.
  const secret = link.split('#')[1] ?? '';
  expect(asked.length).toBeGreaterThan(5);
  expect(asked.filter((url) => url.includes(secret))).toEqual([]);
  expect(asked.filter((url) => !url.startsWith(new URL(link).origin))).toEqual([]);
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

  // Northgale cannot cover this, so the agent offers the quote that does.
  await page.getByRole('link', { name: 'All quotes' }).click();
  await page.getByRole('link', { name: 'Open Brindlemoor’s quote' }).click();
  const link = await send(page);
  expect(link).not.toBe(old);
  await client.goto(link);
  await expect(title(client)).toHaveText('You would pay $238 more a year');
  await expect(client.getByRole('radio')).toHaveCount(0);
  await client.getByRole('textbox', { name: 'Your full name' }).fill('Maria Lopez');
  await client.getByRole('checkbox').check();
  await client.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(title(client)).toHaveText('You signed');
  await expect(title(page)).toHaveText('The client signed', { timeout: 10_000 });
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
