import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    cspViolations: string[];
  }
}

/** Call before the first page opens. */
export async function watchCsp(page: Page) {
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.cspViolations.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
}

/** What must hold on every page, in every state: accessible, nothing cut off, CSP respected. */
export async function checkPage(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  // A phone zooms into a field with smaller text, and the steps have little room beside the logo.
  const faults = await page.evaluate(() => {
    const small = matchMedia('(pointer: coarse)').matches
      ? [
          ...document.querySelectorAll('input:not([type=radio], [type=checkbox]), textarea'),
        ].flatMap((field) =>
          Number.parseFloat(getComputedStyle(field).fontSize) < 16
            ? [`small text in ${field.outerHTML}`]
            : [],
        )
      : [];
    const logo = document.querySelector('.mark')?.getBoundingClientRect().right ?? 0;
    const steps = document.querySelector('.steps')?.getBoundingClientRect().left ?? Infinity;
    return steps < logo ? [...small, 'the steps run under the logo'] : small;
  });
  expect(faults).toEqual([]);
  // Text that is still fading in has too little contrast for a moment. Endless animations are skipped.
  await page.evaluate(async () => {
    const ending = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.allSettled(ending.map((animation) => animation.finished));
  });
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
  expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
}
