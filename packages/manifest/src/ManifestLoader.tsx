import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  useLoadManifest,
  useManifest,
} from '@knaw-huc/osd-iiif-viewer';
import { PageLoading } from '@globalise/design';
import { manifestQueryOptions } from './manifestQueryOptions';


type ManifestLoaderProps = {
  children: React.ReactNode,
  url: string,
  canvasId: string | null,
};

export function ManifestLoader(
  { children, url, canvasId }: ManifestLoaderProps,
) {
  const loadManifest = useLoadManifest();

  const manifest = useManifest();

  const { data: patched } = useQuery(manifestQueryOptions(url));

  useEffect(() => {
    if (patched && manifest.url !== url) {
      void loadManifest(url, { manifest: patched, canvasId: canvasId ?? undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadManifest, patched, url]);

  if (manifest.error) {
    return <>Error: {manifest.error}</>;
  }
  // Until the viewer has its inventory: in the middle of the page, as other pages wait
  if (manifest.isLoading || !manifest.isReady) {
    return <PageLoading label="Loading inventory…"/>;
  }

  return <>{children}</>;
}
