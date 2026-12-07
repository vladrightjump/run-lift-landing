import { Fragment, type ReactNode } from 'react';
import { isEditorialBlock, type PageBlock, type SystemPageBlock } from '../content/sitePages';
import { EditorialPageBlock } from './EditorialPageBlock';

export function PublishedPageBlocks({ blocks, renderSystem }: {
  blocks: readonly PageBlock[];
  renderSystem: (block: SystemPageBlock) => ReactNode;
}) {
  return blocks.map(block => {
    if (!block.visible) return null;
    if (isEditorialBlock(block)) return <EditorialPageBlock key={block.id} block={block} />;
    return <Fragment key={block.id}>{renderSystem(block)}</Fragment>;
  });
}
