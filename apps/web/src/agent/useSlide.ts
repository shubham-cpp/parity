import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** As `--move` and `--ease` say, which are defined once, in the CSS. */
function slide(): KeyframeAnimationOptions {
  const css = getComputedStyle(document.documentElement);
  return {
    duration: Number.parseFloat(css.getPropertyValue('--move')),
    easing: css.getPropertyValue('--ease'),
  };
}

/**
 * When a question comes or goes, what is below it slides to its new place and the new one fades in.
 * Everything stands at its final place at once, so a click or a screen reader never has to wait.
 *
 * @param place Changes when the box shows something else altogether. Then nothing moves.
 * @param shown Changes when the parts of the box change.
 */
export function useSlide(
  box: RefObject<HTMLElement | null>,
  selector: string,
  place: string,
  shown: string,
) {
  const before = useRef<{ place: string; shown: string; tops: Map<Element, number> }>(null);

  // After every render, because an answer can also change the height of a question.
  useLayoutEffect(() => {
    const parts = [...(box.current?.querySelectorAll<HTMLElement>(selector) ?? [])];
    const last = before.current;
    const tops = new Map<Element, number>(parts.map((part) => [part, part.offsetTop]));
    before.current = { place, shown, tops };
    if (!last || last.place !== place || last.shown === shown) return;
    if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;

    const changed = parts.filter((part) => last.tops.get(part) !== part.offsetTop);
    // The browser itself holds the page still when the change is above the screen.
    if (!changed[0] || changed[0].getBoundingClientRect().top < 0) return;
    const options = slide();
    for (const part of changed) {
      const top = last.tops.get(part);
      if (top === undefined) {
        part.animate({ opacity: [0, 0, 1] }, { ...options, duration: 420 });
      } else {
        part.animate({ transform: [`translateY(${top - part.offsetTop}px)`, 'none'] }, options);
      }
    }
  });
}
