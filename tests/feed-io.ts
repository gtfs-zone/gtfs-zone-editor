/**
 * Import and export a GTFS zip in Node: parse it into a `FeedStore` the way
 * the store worker does, normalise networks as `commitImport` does, and run
 * `FeedExporter` to the finished zip.
 */

import { strToU8, unzipSync, zipSync } from 'fflate';
import Papa from 'papaparse';
import { streamGtfsZip } from 'gtfs-zone-web-common/gtfs/store/csv-stream';
import { FeedStore } from 'gtfs-zone-web-common/gtfs/store/feed-store';
import { FeedExporter } from '../src/feed/feed-export';
import type { NetworksMode } from '../src/feed/feed-log';
import { normalizeNetworks } from '../src/feed/feed-networks';

/** Table name to CSV text. */
export type Csvs = Record<string, string>;

/** Zip CSV texts as `<table>.txt` entries, and `others` by their path. */
export function zipCsvs(
  csvs: Csvs,
  others: Record<string, string | Uint8Array> = {}
): Uint8Array {
  return zipSync(
    Object.fromEntries([
      ...Object.entries(csvs).map(([t, text]) => [`${t}.txt`, strToU8(text)]),
      ...Object.entries(others).map(([name, data]) => [
        name,
        typeof data === 'string' ? strToU8(data) : data,
      ]),
    ])
  );
}

/** Parse a zip into a finished store, then normalise networks. */
export async function importZip(
  bytes: Uint8Array
): Promise<{ store: FeedStore; mode: NetworksMode }> {
  const store = new FeedStore({ stopTimes: 'full' });
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream();
  await streamGtfsZip(stream, store.sinkFor, {
    trim: true,
    onOtherFile: store.addFile,
  });
  store.finish();
  const { mode } = normalizeNetworks(store);
  return { store, mode };
}

/** Run an export to the end and return the zip's bytes. */
export async function exportZip(
  store: FeedStore,
  mode: NetworksMode
): Promise<Uint8Array> {
  const exporter = new FeedExporter();
  for (;;) {
    const step = exporter.step(store, 0, mode);
    if (step.done) {
      return new Uint8Array(await step.zip.arrayBuffer());
    }
  }
}

/** Each `.txt` entry of a zip as header and rows, by table name. */
export function readZip(
  bytes: Uint8Array
): Record<string, { header: string[]; rows: Record<string, string>[] }> {
  const out: Record<
    string,
    { header: string[]; rows: Record<string, string>[] }
  > = {};
  for (const [name, data] of Object.entries(unzipSync(bytes))) {
    if (!name.endsWith('.txt')) {
      continue;
    }
    const parsed = Papa.parse<Record<string, string>>(
      new TextDecoder().decode(data),
      { header: true, skipEmptyLines: 'greedy' }
    );
    out[name.slice(0, -4)] = {
      header: parsed.meta.fields ?? [],
      rows: parsed.data,
    };
  }
  return out;
}
