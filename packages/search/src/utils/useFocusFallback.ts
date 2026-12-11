import { useEffect } from 'react';

/** Marks the place where the focus goes when what had it is gone: right before the results */
export const focusFallbackAttribute = 'data-focus-fallback';

/**
 * Keeps the keyboard on the page when what had the focus is taken off it: the chip of a filter
 * that is removed, "Show fewer", "Try again", a row of a tree that is drawn anew. The focus then
 * falls to the body, and the next Tab would start at the top of the site. Before that Tab, the
 * focus goes to the status right before the results (`focusFallbackAttribute`), which is always
 * on the page, so that Tab goes on into the results.
 */
export function useFocusFallback() {
  useEffect(() => {
    let last: Element | null = null;
    const remember = (event: FocusEvent) => {
      last = event.target as Element;
    };
    const restore = (event: KeyboardEvent) => {
      const isLost = event.key === 'Tab' && document.activeElement === document.body && last !== null && !last.isConnected;
      if (isLost) {
        document.querySelector<HTMLElement>(`[${focusFallbackAttribute}]`)?.focus({ preventScroll: true });
        last = null;
      }
    };
    document.addEventListener('focusin', remember);
    document.addEventListener('keydown', restore, true);
    return () => {
      document.removeEventListener('focusin', remember);
      document.removeEventListener('keydown', restore, true);
    };
  }, []);
}
