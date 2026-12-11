import type { InstancePart } from 'gtfs-zone-web-common/ui/instance-list';

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
};

const NAME_OPEN = '<code class="gtfs-name">';
const NAME_CLOSE = '</code>';

/**
 * HTML built by `tHtml`, `gtfsName` and `escapeHtml` as plain text: tags
 * dropped, the five escaped characters restored.
 */
export function htmlText(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(
      /&(amp|lt|gt|quot|#39);/g,
      (_, entity: string) => ENTITIES[entity]
    );
}

/**
 * HTML built by `tHtml` as instance-list text parts: each `.gtfs-name` span a
 * `{ name }` part, the rest plain strings.
 */
export function htmlParts(html: string): InstancePart[] {
  const parts: InstancePart[] = [];
  for (const [i, piece] of html.split(NAME_OPEN).entries()) {
    if (i === 0) {
      if (piece) {
        parts.push(htmlText(piece));
      }
      continue;
    }
    const end = piece.indexOf(NAME_CLOSE);
    if (end < 0) {
      throw new Error(`[htmlParts] unclosed name in: ${html}`);
    }
    parts.push({ name: htmlText(piece.slice(0, end)) });
    const rest = piece.slice(end + NAME_CLOSE.length);
    if (rest) {
      parts.push(htmlText(rest));
    }
  }
  return parts;
}

/**
 * `tHtml` output with `{name}` placeholders it was given no value for filled
 * with `values`, which are already HTML (ids in `<code>`, nested messages).
 */
export function fillHtml(html: string, values: Record<string, string>): string {
  return html.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? values[name] : match
  );
}
