import { useEffect } from 'react';

/** Marks the place where the focus goes when nothing around what had it is left: right before the results */
export const focusFallbackAttribute = 'data-focus-fallback';

/**
 * Keeps the keyboard where it was when what had the focus is taken off the page: the chip of a
 * filter that is removed, "Show fewer", "Try again", a row of a tree that is drawn anew. The
 * focus then falls to the body, and the next Tab would start at the top of the site. Before that
 * Tab, the focus goes to the nearest part of the page around what had it that is still there (the
 * row of the chips, the line under the snippets), so that Tab goes on from there. Where nothing
 * of it is left, it goes to the status right before the results (`focusFallbackAttribute`).
 * While that part has nothing to go on to (the results are on their way), the focus waits there.
 *
 * A click on the page gives the keyboard a new place to go on from: the old one is forgotten.
 */
export function useFocusFallback() {
  useEffect(() => {
    // What is around the element that had the focus last, from near to far
    let around: HTMLElement[] = [];
    const remember = (event: FocusEvent) => {
      around = [];
      for (let above = (event.target as Element).parentElement; above && above !== document.body; above = above.parentElement) {
        around.push(above);
      }
    };
    const forget = () => {
      around = [];
    };
    const restore = (event: KeyboardEvent) => {
      const isLost = event.key === 'Tab' && document.activeElement === document.body
        && around.length > 0 && !around[0].isConnected;
      if (isLost) {
        const left = around.find((part) => part.isConnected)
          ?? document.querySelector<HTMLElement>(`[${focusFallbackAttribute}]`);
        forget();
        if (left) {
          focusForNow(left);
          // Tab would pass by a part with nothing in it yet, on to the footer of the site
          if (!event.shiftKey && !left.querySelector(takesTab)) {
            event.preventDefault();
          }
        }
      }
    };
    document.addEventListener('focusin', remember);
    document.addEventListener('pointerdown', forget, true);
    document.addEventListener('keydown', restore, true);
    return () => {
      document.removeEventListener('focusin', remember);
      document.removeEventListener('pointerdown', forget, true);
      document.removeEventListener('keydown', restore, true);
    };
  }, []);
}

// What Tab stops at
const takesTab = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Gives the focus to a part of the page that is no control, without a ring, until the focus goes on */
function focusForNow(part: HTMLElement) {
  if (!part.hasAttribute('tabindex')) {
    part.setAttribute('tabindex', '-1');
    part.style.outline = 'none';
    part.addEventListener('blur', () => {
      part.removeAttribute('tabindex');
      part.style.removeProperty('outline');
    }, { once: true });
  }
  part.focus({ preventScroll: true });
}
