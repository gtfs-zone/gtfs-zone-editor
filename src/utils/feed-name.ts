import type { EditorFeed } from '../feed/editor-feed';

/** The open feed's first agency name, else its publisher name, else undefined. */
export function feedDisplayName(feed: EditorFeed): string | undefined {
  const agencyName = feed.table('agency')[0]?.agency_name;
  if (agencyName?.trim()) {
    return agencyName;
  }
  const publisher = feed.table('feed_info')[0]?.feed_publisher_name;
  return publisher?.trim() ? publisher : undefined;
}
