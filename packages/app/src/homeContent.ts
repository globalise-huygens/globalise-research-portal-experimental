import type { ContentPage } from '@globalise/content';
import type { ElementContent, Root, RootContent } from 'hast';

type HomeTile = {
  title: string;
  href: string;
  description: Root;
};

type MoreLink = {
  title: string;
  href: string;
};

export function getHomeContent(page: ContentPage) {
  const nodes = page.tree.children;
  const title = nodes.find((node) => isElement(node, 'h1'));
  const heroIndex = nodes.findIndex((node) => isElement(node, 'p'));
  const sectionIndex = nodes.findIndex((node) => isElement(node, 'h2'));
  const introEnd = sectionIndex < 0 ? nodes.length : sectionIndex;
  const intro = nodes.slice(heroIndex + 1, introEnd);
  const video = getHomeVideo(intro);
  const sectionNodes = nodes.slice(introEnd + 1);
  const tiles: HomeTile[] = [];
  const notes: RootContent[] = [];
  for (const node of sectionNodes) {
    const tile = getHomeTile(node);
    if (tile) {
      tiles.push(tile);
    } else {
      notes.push(node);
    }
  }
  return {
    title: title ? getText(title) : page.meta.title,
    hero: toTree(heroIndex < 0 ? [] : [nodes[heroIndex]]),
    body: toTree(
      intro.filter(
        (node) => !isContentWarning(node) && !video?.nodes.includes(node),
      ),
    ),
    video: video && { video: toTree([video.video]), more: video.more },
    warning: getHomeWarning(intro.find(isContentWarning)),
    sectionsTitle: sectionIndex < 0 ? '' : getText(nodes[sectionIndex]),
    tiles,
    sectionNotes: toTree(notes),
  };
}

function getHomeWarning(node?: RootContent) {
  if (node?.type !== 'element') {
    return;
  }
  const [label, ...body] = node.children;
  const more = getMoreLink(body.at(-1));
  const paragraph = {
    ...node,
    children: more ? body.slice(0, -1) : body,
  };
  return {
    title: getText(label).replace(/\.$/, ''),
    body: toTree([paragraph]),
    more,
  };
}

/**
 * The video of the home page, with the paragraph right after it if that is only a link.
 * Markdown puts a `<video>` on a line of its own in a paragraph.
 */
function getHomeVideo(intro: RootContent[]) {
  const index = intro.findIndex((node) => isElement(getOnlyChild(node), 'video'));
  const video = getOnlyChild(intro[index]);
  if (!video) {
    return;
  }
  const next = intro.slice(index + 1).find((node) => node.type === 'element');
  const more = getMoreLink(getOnlyChild(next));
  return {
    video,
    nodes: more && next ? [intro[index], next] : [intro[index]],
    more,
  };
}

function getOnlyChild(node?: RootContent): ElementContent | undefined {
  if (node?.type !== 'element' || node.tagName !== 'p') {
    return;
  }
  const children = node.children.filter(
    (child) => child.type !== 'text' || child.value.trim(),
  );
  return children.length === 1 ? children[0] : undefined;
}

function getMoreLink(node?: RootContent): MoreLink | undefined {
  if (
    node?.type !== 'element' ||
    node.tagName !== 'a' ||
    typeof node.properties.href !== 'string'
  ) {
    return;
  }
  return { title: getText(node), href: node.properties.href };
}

function getHomeTile(node: RootContent): HomeTile | undefined {
  if (node.type !== 'element' || node.tagName !== 'p') {
    return;
  }
  const [heading, ...description] = node.children;
  if (heading?.type !== 'element' || heading.tagName !== 'strong') {
    return;
  }
  const [link] = heading.children;
  if (
    link?.type !== 'element' ||
    link.tagName !== 'a' ||
    typeof link.properties.href !== 'string'
  ) {
    return;
  }
  return {
    title: getText(link),
    href: link.properties.href,
    description: toTree(description),
  };
}

function isElement(node: RootContent | undefined, tagName: string): boolean {
  return node?.type === 'element' && node.tagName === tagName;
}

function isContentWarning(node: RootContent): boolean {
  if (node.type !== 'element' || node.tagName !== 'p') {
    return false;
  }
  const [label] = node.children;
  return (
    label?.type === 'element' &&
    label.tagName === 'strong' &&
    /^Content warning\.?$/.test(getText(label))
  );
}

function getText(node: RootContent): string {
  if (node.type === 'text') {
    return node.value;
  }
  if (node.type === 'element') {
    return node.children.map(getText).join('');
  }
  return '';
}

function toTree(children: RootContent[]): Root {
  return { type: 'root', children };
}
