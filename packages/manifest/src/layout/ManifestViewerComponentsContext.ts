import { createContext, type ReactNode } from 'react';
import type { ShareLink } from './ManifestShareButton';

export type ManifestViewerComponents = {
  topLeft?: ReactNode;
  share?: ShareLink;
  // What the bottom bar starts with, before the scan navigation: a way back to where the reader
  // came from (`ManifestBackButton`)
  bottomStart?: ReactNode;
};

export const ManifestViewerComponentsContext = createContext<ManifestViewerComponents>({});
