/**
 * The storage-full error message, raised in the worker and matched on the
 * main thread. Worker errors cross as messages, so the message is the marker.
 */
export const QUOTA_MESSAGE =
  'The browser has no room left to store this feed. Delete feeds you no longer need, free up disk space or remove site data, then try again.';

/**
 * The out-of-memory marker for a reference that did not fit. A RangeError
 * thrown in the worker reaches the main thread as a plain message, its name
 * lost, so the worker rewrites it to this.
 */
export const MEMORY_MESSAGE =
  'The browser ran out of memory while loading the reference feed.';
