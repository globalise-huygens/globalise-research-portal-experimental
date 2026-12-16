import type { AggregationsStringTermsBucket } from '@elastic/elasticsearch/lib/api/types';
import type { FacetItem } from './facetItems';
import { pathSeparator } from '../fields/facets';

// A value is a path, `a|b|c`: each of its steps becomes a level of the tree, under the step before it.
// The items are found by their path in a map, not among their siblings: a level can have thousands
export function toHierarchyFacetTree(
  buckets: AggregationsStringTermsBucket[],
  getLabel: (path: string) => string,
): FacetItem[] {
  const itemsByPath = new Map<string, FacetItem>();
  const tree = buckets.reduce<FacetItem[]>((tree, bucket) => {
    (bucket.key as string).split(pathSeparator).reduce((children, _id, idx, parts) => {
      const path = parts.slice(0, idx + 1).join(pathSeparator);
      let item = itemsByPath.get(path);
      if (!item) {
        item = {
          id: path,
          label: getLabel(path),
          count: 0,
          children: [],
        };
        children.push(item);
        itemsByPath.set(path, item);
      }

      if (idx === parts.length - 1) {
        item.count = bucket.doc_count;
      }

      return item.children ?? [];
    }, tree);

    return tree;
  }, []);

  countMissing(tree);
  return tree;
}

// A level that no document has as its own value has the number of the levels below it
function countMissing(items: FacetItem[]) {
  for (const item of items) {
    if (item.children && item.children.length > 0) {
      countMissing(item.children);
      if (item.count === 0) {
        item.count = item.children.reduce((sum, child) => sum + child.count, 0);
      }
    }
  }
}
