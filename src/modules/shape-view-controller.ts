/**
 * Browse page for one shape: the shapes.txt points sharing a shape_id.
 */

import { GTFS_TABLES } from '../types/gtfs';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import type { EditorFeed } from '../feed/editor-feed';
import { rowTitleIssueMarker } from './feed-issues';
import { t } from '../i18n/messages';

export interface ShapeViewDependencies {
  feed: EditorFeed;
}

export class ShapeViewController {
  private dependencies: ShapeViewDependencies;

  constructor(dependencies: ShapeViewDependencies) {
    this.dependencies = dependencies;
  }

  async renderShapeView(shape_id: string): Promise<string> {
    console.log('[ShapeViewController] Rendering shape view for:', shape_id);

    const point = await this.dependencies.feed.findOne(
      'shapes',
      'shape_id',
      shape_id
    );
    if (!point) {
      return `
        <div class="alert alert-error m-4">
          <span>${t('view.shapeNotFound')}</span>
        </div>
      `;
    }

    return `
      <div class="p-4 space-y-4">
        <div>
          <div class="flex items-center gap-1">
            <h2 class="text-lg font-semibold">${escapeHtml(shape_id)}</h2>
            ${rowTitleIssueMarker(GTFS_TABLES.SHAPES, shape_id).marker}
          </div>
          <div class="badge badge-sm badge-outline mt-1">${t('view.shape')}</div>
        </div>
      </div>
    `;
  }
}
