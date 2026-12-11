import type { KeyboardEvent } from 'react-aria-components';

/**
 * What a link is given to say that it is followed: on the press of a pointer, and on Enter when
 * the key goes down. The browser follows a link on that keydown, and the press of the library
 * ends when the key comes up: on a link that is gone by then, so that a press alone misses every
 * Enter that is held for a moment, as a hand holds it.
 */
export function whenOpened(onOpen: (() => void) | undefined) {
  return {
    onPress: onOpen,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter') {
        onOpen?.();
      }
      // The key is the link's to act on, and the page's after it
      event.continuePropagation();
    },
  };
}
