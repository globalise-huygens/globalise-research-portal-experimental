import { useEffect, useRef, useState } from 'react';

// How long after a click the list can still change: no search takes longer
const holdFor = 10_000;

// How long the list has to be at rest, with nothing on its way, before it is let go
const atRestAfter = 600;

/**
 * Keeps what was clicked in a list that scrolls where it is on the screen. A click on a value or
 * on the globe filters the results, the other filters then get other values and other heights,
 * and without this the list moves under the pointer: the globe, which is the last of the filters,
 * went up or down by as much as the filters above it changed, and out of view in a browser that
 * does not keep a scrolled list in place itself (Safari).
 *
 * From a click, or Enter or the space bar, the list scrolls by as much as what was clicked has
 * moved, each time one of its parts changes height. Where that part is drawn anew, it is what was
 * around it. It lets go when the list is scrolled by hand or another key is pressed, when the
 * list has come to rest and nothing is on its way (`isBusy`), and after ten seconds at most. At
 * either end of the list there is nothing to scroll by: there it moves with the list.
 *
 * Returns the ref of the list. The list has `overflow-anchor: none`: the browser would keep the
 * first filter in view in place, against this.
 */
export function useHeldInPlace(isBusy: () => boolean): (element: HTMLElement | null) => void {
  const [list, setList] = useState<HTMLElement | null>(null);
  // The function of the last render, for the listeners that are set once
  const isBusyRef = useRef(isBusy);
  useEffect(() => {
    isBusyRef.current = isBusy;
  });

  useEffect(() => {
    if (!list) {
      return undefined;
    }
    // What was clicked and what is around it, from near to far, each with where it was in the view
    let held: { part: Element; top: number }[] = [];
    let heldAt = 0;
    let changedAt = 0;
    let timer = 0;
    const letGo = () => {
      held = [];
      observer.disconnect();
      window.clearInterval(timer);
    };
    const observer = new ResizeObserver(() => {
      const kept = held.find(({ part }) => part.isConnected);
      if (kept) {
        const moved = kept.part.getBoundingClientRect().top - kept.top;
        if (Math.abs(moved) >= 1) {
          list.scrollTop += moved;
        }
        changedAt = performance.now();
        // A filter that was drawn anew is a new part
        [...list.children].forEach((child) => observer.observe(child));
      }
    });
    const letGoAtRest = () => {
      const now = performance.now();
      if (now - heldAt > holdFor || (now - changedAt > atRestAfter && !isBusyRef.current())) {
        letGo();
      }
    };
    const hold = (target: EventTarget | null) => {
      letGo();
      for (let part = target as Element | null; part && part !== list; part = part.parentElement) {
        held.push({ part, top: part.getBoundingClientRect().top });
      }
      // On the list itself the pointer is on its scrollbar: nothing to hold
      if (held.length > 0) {
        heldAt = changedAt = performance.now();
        [...list.children].forEach((child) => observer.observe(child));
        timer = window.setInterval(letGoAtRest, atRestAfter / 2);
      }
    };
    const onPointerDown = (event: PointerEvent) => hold(event.target);
    const onKeyDown = (event: KeyboardEvent) => (event.key === 'Enter' || event.key === ' ' ? hold(event.target) : letGo());

    list.addEventListener('pointerdown', onPointerDown, true);
    list.addEventListener('keydown', onKeyDown, true);
    list.addEventListener('wheel', letGo, { passive: true });
    list.addEventListener('touchmove', letGo, { passive: true });
    return () => {
      letGo();
      list.removeEventListener('pointerdown', onPointerDown, true);
      list.removeEventListener('keydown', onKeyDown, true);
      list.removeEventListener('wheel', letGo);
      list.removeEventListener('touchmove', letGo);
    };
  }, [list]);

  return setList;
}
