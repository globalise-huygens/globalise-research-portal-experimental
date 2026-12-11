import { IconArrowLeftAlt } from '@globalise/design';
import { BOTTOM_BAR_BUTTON } from './buttonClasses.ts';
import { TooltipIconButton } from './TooltipIconButton.tsx';

export type ManifestBackButtonProps = {
  // Where it leads, in a word or two: shown next to the arrow where there is room
  label: string;
  // What it does, in full: its tooltip, and its name for a screen reader
  description: string;
  onPress: () => void;
};

/**
 * A way back to where the reader came from, for the start of the bottom bar (`bottomStart` of
 * the viewer): an arrow with a label, and a divider between it and the scan navigation. On a
 * phone the arrow alone, with the divider.
 */
export function ManifestBackButton({ label, description, onPress }: ManifestBackButtonProps) {
  return (
    <>
      <TooltipIconButton
        aria-label={description}
        tooltip={description}
        tooltipPlacement="top"
        className={`${BOTTOM_BAR_BUTTON} back-button`}
        icon={<IconArrowLeftAlt className="h-s16 w-s16" />}
        onPress={onPress}
      >
        {label}
      </TooltipIconButton>
      <span aria-hidden="true" className="top-bar-divider vertical back-button-divider" />
    </>
  );
}
