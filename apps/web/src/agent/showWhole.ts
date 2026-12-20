/** Scrolls only when a part is outside the screen, so that nothing moves under a hand without need. */
export function showWhole(element: HTMLElement) {
  const { top, bottom } = element.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) element.scrollIntoView({ block: 'start' });
}
