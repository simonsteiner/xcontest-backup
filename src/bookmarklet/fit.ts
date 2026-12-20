/**
 * The panel's size on a page zoomed out to fit a phone. XContest has no
 * mobile layout, so a phone shows its 980 px page at about 0.4 and the panel
 * would shrink with it: 14 px text read at 6 px, 44 px buttons at 18 px.
 * This undoes that with CSS zoom and places the panel in the part of the page
 * on screen.
 */

/** The fields of window.visualViewport this reads. */
export interface Viewport {
  width: number;
  height: number;
  scale: number;
  offsetLeft: number;
  offsetTop: number;
}

/** Margin from the screen's edges, and the panel's widest, in px as seen on screen. */
const MARGIN = 12;
const WIDEST = 400;

/**
 * CSS custom properties for the panel, or none when the page isn't zoomed
 * out (a desktop, or a page with a mobile layout): the stylesheet's own
 * values then apply. Zoom multiplies the panel's own left, top and width, so
 * those are given before zooming, which is also how they look on screen.
 */
export function fit(viewport: Viewport | null | undefined): Record<string, string> | undefined {
  if (!viewport || !(viewport.scale > 0) || viewport.scale >= 0.95) return undefined;
  const { width, height, scale, offsetLeft, offsetTop } = viewport;
  const screenWidth = width * scale;
  const panelWidth = Math.min(WIDEST, screenWidth - 2 * MARGIN);
  // On the page, before zooming: the right edge MARGIN screen px inside the visible area.
  const left = (offsetLeft + width) * scale - panelWidth - MARGIN;
  const px = (n: number): string => `${Math.max(0, Math.round(n))}px`;
  return {
    '--fit-zoom': String(1 / scale),
    '--fit-left': px(left),
    '--fit-top': px(offsetTop * scale + MARGIN),
    '--fit-right': 'auto',
    '--fit-width': px(panelWidth),
    '--fit-max-height': px(height * scale - 2 * MARGIN),
  };
}
