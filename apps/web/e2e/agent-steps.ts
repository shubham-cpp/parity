import type { ReadPolicy } from '@parity/contracts';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { checkPage } from './page-checks.ts';

/** A policy with every value confirmed as it was read. The pages for that have their own tests. */
// Each confirmation names the revision that the one before it returned.
export async function confirmedPolicy(page: Page, sampleId: string) {
  await page.request.post('/api/v1/demo');
  const reply = await page.request.post('/api/v1/policies', { data: { sampleId } });
  const { id, items, ...read } = (await reply.json()) as ReadPolicy;
  let { revision } = read;
  for (const [itemId, { value }] of Object.entries(items)) {
    const data = { itemId, read: value, value };
    const saved = await page.request.patch(`/api/v1/policies/${id}?revision=${revision}`, { data });
    expect(saved.ok()).toBe(true);
    ({ revision } = (await saved.json()) as ReadPolicy);
  }
  return `/policies/${id}`;
}
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
/** One value on the policy's page, by its id in the catalogue. */
export const value = (page: Page, itemId: string) => page.locator(`#${itemId}`);
/** The value whose line is marked: the one with the focus or the mouse on it. */
export const currentValue = (page: Page) => page.locator('.item-marked');
/** Confirms what was read. A form with a choice has another button: "Confirm for Spoilage". */
export const accept = (item: Locator) => item.getByRole('button', { name: /^Confirm (?!for )/ });
/** Waits until the form takes a press again after it turned to another part. */
export const turned = (page: Page) => page.waitForTimeout(450);
/** Opens one part of the form with the questions. */
export async function openChapter(page: Page, title: string) {
  await page
    .getByRole('navigation', { name: 'Parts of the form' })
    .getByRole('button', { name: new RegExp(`^${title}`) })
    .click();
  await turned(page);
}
export const card = (page: Page, name: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
/** The phone run checks the narrow width and the desktop run the others. */
export const fits = async (page: Page) => {
  const before = page.viewportSize();
  for (const width of before && before.width < 768 ? [360] : [768, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await checkPage(page);
  }
  if (before) await page.setViewportSize(before);
};

/** The page of a policy, with the business that it is about. */
export async function policyOf(page: Page, name: string) {
  await expect(page.getByRole('heading', { level: 1, name: 'Check each value' })).toBeVisible();
  await expect(page.locator('.case-name')).toContainText(name);
}
